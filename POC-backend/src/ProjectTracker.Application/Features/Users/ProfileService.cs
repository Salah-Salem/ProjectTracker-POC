using Microsoft.AspNetCore.Identity;
using Microsoft.EntityFrameworkCore;

namespace ProjectTracker.Application.Features.Users;

/// <summary>The caller's own profile, email change and photo (US7, FR-007).</summary>
public sealed class ProfileService(
    IAppDbContext db,
    UserManager<AppUser> users,
    ICurrentUser caller,
    UserService userService,
    IEmailOutbox outbox,
    IPhotoStorage photos,
    ILogger<ProfileService> logger)
{
    public Task<Result<UserResponse>> GetAsync() => userService.GetSelfAsync(caller.Id);

    public async Task<Result<UserResponse>> UpdateAsync(UpdateProfileRequest request, CancellationToken ct)
    {
        var errors = new Dictionary<string, string[]>();
        var allowed = EmailCategories.NonEssential.Select(c => c.ToString()).ToHashSet();
        var unknown = request.NotificationPreferences?.Keys.Where(k => !allowed.Contains(k)).ToList() ?? [];
        if (unknown.Count > 0)
            errors["notificationPreferences"] = [$"Only these email categories can be configured: {string.Join(", ", allowed)}."];
        if (!string.IsNullOrWhiteSpace(request.PreferredLanguage) && AppLanguages.Normalize(request.PreferredLanguage) is null)
            errors["preferredLanguage"] = [$"The language must be one of: {string.Join(", ", AppLanguages.Supported)}."];
        if (errors.Count > 0) return Errors.Validation(errors);

        var user = await db.Users.FirstAsync(u => u.Id == caller.Id, ct);
        user.FirstName = request.FirstName!.Trim();
        user.LastName = request.LastName!.Trim();
        user.FirstNameAr = OrNull(request.FirstNameAr);
        user.LastNameAr = OrNull(request.LastNameAr);
        user.DisplayName = request.DisplayName!.Trim();
        user.PhoneNumber = OrNull(request.PhoneNumber);
        user.JobTitle = OrNull(request.JobTitle);
        user.PreferredLanguage = AppLanguages.Normalize(request.PreferredLanguage);
        if (request.NotificationPreferences is { } prefs)
            user.NotificationPreferences = new Dictionary<string, bool>(prefs);

        await db.SaveChangesAsync(ct);
        return UserResponse.From(user);
    }

    /// <summary>
    /// Remembers the language the caller is using the site in (sent when they switch language), so emails
    /// and other messages sent to them while they are away use it.
    /// </summary>
    public async Task<Result> SetLanguageAsync(LanguageRequest request, CancellationToken ct)
    {
        var language = AppLanguages.Normalize(request.Language);
        if (language is null) return Errors.Validation("language", $"The language must be one of: {string.Join(", ", AppLanguages.Supported)}.");
        var user = await db.Users.FirstAsync(u => u.Id == caller.Id, ct);
        if (user.PreferredLanguage != language)
        {
            user.PreferredLanguage = language;
            await db.SaveChangesAsync(ct);
        }
        return Result.Ok();
    }

    private static string? OrNull(string? value) => string.IsNullOrWhiteSpace(value) ? null : value.Trim();

    /// <summary>Starts an email change: the address is stored as pending and a confirmation link goes to it (Story 7 #6).</summary>
    public async Task<Result> RequestEmailChangeAsync(ChangeEmailRequest request, CancellationToken ct)
    {
        var newEmail = request.NewEmail!.Trim();
        var user = await users.FindByIdAsync(caller.Id);
        if (user is null) return Errors.Unauthorized();
        if (await users.FindByEmailAsync(newEmail) is not null)
            return Errors.Conflict("This email address is already in use.");

        var token = await users.GenerateChangeEmailTokenAsync(user, newEmail);
        user.PendingEmail = newEmail;
        var link = outbox.AppLink(
            $"confirm-email?userId={Uri.EscapeDataString(user.Id)}&email={Uri.EscapeDataString(newEmail)}&token={Uri.EscapeDataString(token)}");
        outbox.Enqueue(EmailCategory.EmailChange, newEmail, EmailTemplateKeys.EmailChange, new Dictionary<string, string> { ["link"] = link }.WithName("name", user));
        await db.SaveChangesAsync(ct);
        logger.LogInformation("User {UserId} requested an email change", user.Id);
        return Result.Ok();
    }

    /// <summary>Validates the photo against <see cref="PhotoRules"/> (extension first: it costs nothing), then stores it.</summary>
    public async Task<Result> SavePhotoAsync(Stream? content, long length, string? clientFileName, CancellationToken ct)
    {
        if (content is null) return Errors.Validation("file", "A photo file is required.");
        if (PhotoRules.DeclaredType(clientFileName) is not { } declaredType) return Errors.Validation("file", PhotoRules.ExtensionError);
        var (fileName, error) = await photos.SaveAsync(caller.Id, content, length, declaredType, ct);
        if (error is not null) return Errors.Validation("file", error);

        var user = await db.Users.FirstAsync(u => u.Id == caller.Id, ct);
        user.PhotoFileName = fileName;
        await db.SaveChangesAsync(ct);
        logger.LogInformation("User {UserId} updated their photo", user.Id);
        return Result.Ok();
    }

    public async Task<Result> DeletePhotoAsync(CancellationToken ct)
    {
        var user = await db.Users.FirstAsync(u => u.Id == caller.Id, ct);
        photos.DeleteAll(user.Id);
        user.PhotoFileName = null;
        await db.SaveChangesAsync(ct);
        return Result.Ok();
    }

    /// <summary>A user's photo with the same visibility as GET /api/users/{id}.</summary>
    public async Task<(string Path, string ContentType)?> GetPhotoAsync(string userId, CancellationToken ct)
    {
        if (!await userService.CanViewAsync(userId, ct)) return null;
        var fileName = await db.Users.Where(u => u.Id == userId).Select(u => u.PhotoFileName).FirstOrDefaultAsync(ct);
        return photos.Open(fileName);
    }
}
