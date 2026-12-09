
namespace ProjectTracker.Application.Features.Authentication;

/// <summary>Public self-registration (FR-004, spec US7 scenario 9).</summary>
public sealed partial class AuthService
{
    /// <summary>
    /// Creates a Member account without a password and emails an activation link. The caller always
    /// gets the same response: an activated or deactivated account is left alone, and an account
    /// that was never activated gets a fresh link, so the endpoint never reveals who is registered.
    /// </summary>
    public async Task RegisterAsync(RegisterRequest request, CancellationToken ct)
    {
        var email = request.Email!.Trim();
        var existing = await users.FindByEmailAsync(email);
        if (existing is not null)
        {
            if (existing.EmailConfirmed || !existing.IsActive)
            {
                logger.LogInformation("Registration ignored for existing account {UserId}", existing.Id);
                return;
            }
            await EnqueueActivationAsync(existing, ct);
            logger.LogInformation("Activation link re-sent to unactivated account {UserId}", existing.Id);
            return;
        }

        var firstName = request.FirstName!.Trim();
        var lastName = request.LastName!.Trim();
        var user = new AppUser
        {
            UserName = email,
            Email = email,
            FirstName = firstName,
            LastName = lastName,
            DisplayName = string.IsNullOrWhiteSpace(request.DisplayName) ? $"{firstName} {lastName}" : request.DisplayName.Trim(),
            JobTitle = string.IsNullOrWhiteSpace(request.JobTitle) ? null : request.JobTitle.Trim(),
            PreferredLanguage = language.Current,
            Role = SystemRole.Member,
            IsActive = true,
        };
        var created = await users.CreateAsync(user);
        if (!created.Succeeded)
        {
            // A concurrent registration of the same address wins; the response stays the same.
            logger.LogWarning("Registration could not create an account: {Codes}", string.Join(",", created.Errors.Select(e => e.Code)));
            return;
        }
        await users.AddToRoleAsync(user, user.Role.ToString());
        await EnqueueActivationAsync(user, ct);
        logger.LogInformation("User {UserId} registered", user.Id);
    }

    private async Task EnqueueActivationAsync(AppUser user, CancellationToken ct)
    {
        var link = await UserService.ActivationLinkAsync(users, outbox, user);
        await outbox.EnqueueAsync(EmailCategory.Invitation, user, EmailTemplateKeys.Activation, new() { ["link"] = link }, ct);
        await db.SaveChangesAsync(ct);
    }
}
