using Microsoft.AspNetCore.Identity;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Caching.Memory;

namespace ProjectTracker.Application.Features.Users;

/// <summary>User administration (US1, FR-001–FR-005).</summary>
public sealed partial class UserService(
    IAppDbContext db,
    UserManager<AppUser> users,
    IEmailOutbox outbox,
    AuditService audit,
    AccessService access,
    IMemoryCache cache,
    ILogger<UserService> logger)
{
    public const string InvitationPurpose = "Invitation";

    public async Task<Result<UserResponse>> GetSelfAsync(string userId)
    {
        var user = await db.Users.AsNoTracking().FirstOrDefaultAsync(u => u.Id == userId);
        return user is null ? Errors.NotFound("User") : UserResponse.From(user);
    }

    public async Task<PagedResult<UserResponse>> ListAsync(UserListQuery query, CancellationToken ct)
    {
        var q = db.Users.AsNoTracking();
        if (query.Role is { } role) q = q.Where(u => u.Role == role);
        if (query.IsActive is { } active) q = q.Where(u => u.IsActive == active);
        if (!string.IsNullOrWhiteSpace(query.Search))
        {
            var term = query.Search.Trim().ToLower();
            q = q.Where(u => u.DisplayName.ToLower().Contains(term) || u.FirstName.ToLower().Contains(term)
                || u.LastName.ToLower().Contains(term) || u.Email!.ToLower().Contains(term));
        }
        var page = await q.OrderBy(u => u.DisplayName).ThenBy(u => u.Id).ToPageAsync(query, ct);
        return page.Map(UserResponse.From);
    }

    /// <summary>
    /// Active non-Admin users an Admin or Project Manager can pick when assigning a task or adding a team member;
    /// picking someone outside the project adds them to it.
    /// </summary>
    public async Task<Result<IReadOnlyList<AssignableUserResponse>>> ListAssignableAsync(CancellationToken ct)
    {
        if (!access.IsAdmin && access.CallerRole != SystemRole.ProjectManager)
            return Errors.Forbidden("Only Admins and Project Managers can list assignable users.");

        var users = await db.Users.AsNoTracking()
            .Where(u => u.IsActive && u.Role != SystemRole.Admin)
            .OrderBy(u => u.DisplayName).ThenBy(u => u.Id)
            .Select(u => new AssignableUserResponse(new UserSummary(u.Id, u.DisplayName, u.Email!, u.FirstName, u.LastName, u.PhotoFileName != null), u.Role))
            .ToListAsync(ct);
        return users;
    }

    /// <summary>Admin, the user themself, or someone sharing an active project; otherwise 404.</summary>
    public async Task<Result<UserResponse>> GetAsync(string id, CancellationToken ct)
    {
        var user = await db.Users.AsNoTracking().FirstOrDefaultAsync(u => u.Id == id, ct);
        if (user is null || !await CanViewAsync(id, ct)) return Errors.NotFound("User");
        return UserResponse.From(user);
    }

    public async Task<bool> CanViewAsync(string userId, CancellationToken ct) =>
        access.IsAdmin || userId == access.CallerId || await access.SharesProjectWithAsync(userId, ct);

    public async Task<Result<UserResponse>> CreateAsync(CreateUserRequest request, CancellationToken ct)
    {
        if (await users.FindByEmailAsync(request.Email!) is not null)
            return Errors.Conflict("A user with this email already exists.");

        var user = new AppUser
        {
            UserName = request.Email,
            Email = request.Email,
            FirstName = request.FirstName!.Trim(),
            LastName = request.LastName!.Trim(),
            DisplayName = string.IsNullOrWhiteSpace(request.DisplayName)
                ? $"{request.FirstName!.Trim()} {request.LastName!.Trim()}" : request.DisplayName.Trim(),
            JobTitle = request.JobTitle,
            Role = request.Role!.Value,
            IsActive = true,
        };
        var created = await users.CreateAsync(user);
        if (!created.Succeeded) return IdentityErrors(created, "email");
        await users.AddToRoleAsync(user, user.Role.ToString());

        await EnqueueInvitationAsync(user, ct);
        audit.Record(access.CallerId, "user.created", "User", user.Id, newValues: new { user.Email, Role = user.Role.ToString() });
        await db.SaveChangesAsync(ct);
        logger.LogInformation("User {UserId} created by {ActorId}", user.Id, access.CallerId);
        return UserResponse.From(user);
    }

    public async Task<Result<UserResponse>> UpdateAsync(string id, AdminUpdateUserRequest request, CancellationToken ct)
    {
        var user = await users.FindByIdAsync(id);
        if (user is null) return Errors.NotFound("User");

        var newRole = request.Role!.Value;
        if (user.Role == SystemRole.Admin && newRole != SystemRole.Admin && user.IsActive && await IsLastActiveAdminAsync(user.Id, ct))
            return Errors.Conflict("The last active Admin cannot be demoted.");

        var oldRole = user.Role;
        user.FirstName = request.FirstName!.Trim();
        user.LastName = request.LastName!.Trim();
        user.DisplayName = request.DisplayName!.Trim();
        user.JobTitle = request.JobTitle;
        user.Role = newRole;
        var updated = await users.UpdateAsync(user);
        if (!updated.Succeeded) return IdentityErrors(updated, "role");

        if (oldRole != newRole)
        {
            await users.RemoveFromRoleAsync(user, oldRole.ToString());
            await users.AddToRoleAsync(user, newRole.ToString());
            await users.UpdateSecurityStampAsync(user);
            cache.Remove(UserCacheKeys.ActiveUser(user.Id));
            audit.Record(access.CallerId, "user.role_changed", "User", user.Id,
                new { Role = oldRole.ToString() }, new { Role = newRole.ToString() });
        }
        audit.Record(access.CallerId, "user.updated", "User", user.Id, newValues: new { user.DisplayName, user.JobTitle });
        await db.SaveChangesAsync(ct);
        return UserResponse.From(user);
    }

    public async Task<Result> SetStatusAsync(string id, bool isActive, CancellationToken ct)
    {
        var user = await users.FindByIdAsync(id);
        if (user is null) return Errors.NotFound("User");
        if (!isActive && user.Role == SystemRole.Admin && user.IsActive && await IsLastActiveAdminAsync(user.Id, ct))
            return Errors.Conflict("The last active Admin cannot be deactivated.");
        if (user.IsActive == isActive) return Result.Ok();

        user.IsActive = isActive;
        await users.UpdateAsync(user);
        await users.UpdateSecurityStampAsync(user); // invalidates refresh tokens
        cache.Remove(UserCacheKeys.ActiveUser(user.Id));
        audit.Record(access.CallerId, isActive ? "user.reactivated" : "user.deactivated", "User", user.Id);
        await db.SaveChangesAsync(ct);
        logger.LogInformation("User {UserId} {State} by {ActorId}", user.Id, isActive ? "reactivated" : "deactivated", access.CallerId);
        return Result.Ok();
    }

    public async Task<Result> ResendInvitationAsync(string id, CancellationToken ct)
    {
        var user = await users.FindByIdAsync(id);
        if (user is null) return Errors.NotFound("User");
        if (user.EmailConfirmed) return Errors.Conflict("The invitation was already accepted.");

        await EnqueueInvitationAsync(user, ct);
        audit.Record(access.CallerId, "user.invitation_resent", "User", user.Id);
        await db.SaveChangesAsync(ct);
        return Result.Ok();
    }

    private async Task EnqueueInvitationAsync(AppUser user, CancellationToken ct)
    {
        var link = await ActivationLinkAsync(users, outbox, user);
        await outbox.EnqueueAsync(EmailCategory.Invitation, user, EmailTemplateKeys.Invitation,
            new() { ["role"] = user.Role.ToString(), ["link"] = link }, ct);
    }

    /// <summary>
    /// Single-use, 72-hour link to the activation page where the user sets their first password.
    /// Used by Admin invitations and by public registration.
    /// </summary>
    public static async Task<string> ActivationLinkAsync(UserManager<AppUser> users, IEmailOutbox outbox, AppUser user)
    {
        var token = await users.GenerateUserTokenAsync(user, TokenProviders.Invitation, InvitationPurpose);
        return outbox.AppLink($"activate?email={Uri.EscapeDataString(user.Email!)}&token={Uri.EscapeDataString(token)}");
    }

    private async Task<bool> IsLastActiveAdminAsync(string userId, CancellationToken ct) =>
        !await db.Users.AnyAsync(u => u.Id != userId && u.Role == SystemRole.Admin && u.IsActive, ct);

    private static Error IdentityErrors(IdentityResult result, string field) =>
        result.Errors.Any(e => e.Code is "DuplicateEmail" or "DuplicateUserName")
            ? Errors.Conflict("A user with this email already exists.")
            : Errors.Validation(field, string.Join(" ", result.Errors.Select(e => e.Description)));
}
