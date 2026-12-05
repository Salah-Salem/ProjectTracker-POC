using Microsoft.AspNetCore.Identity;

namespace ProjectTracker.Application.Features.Authentication;

/// <summary>Forgot/reset/change password and email-change confirmation (US7, FR-006, FR-007). Tokens are never logged.</summary>
public sealed partial class AuthService
{
    /// <summary>Always succeeds so callers cannot learn which addresses have accounts (Story 7 #1).</summary>
    public async Task ForgotPasswordAsync(EmailRequest request, CancellationToken ct)
    {
        var user = await users.FindByEmailAsync(request.Email!);
        if (user is null || !user.IsActive || !user.EmailConfirmed)
        {
            logger.LogInformation("Password reset requested for an ineligible or unknown address");
            return;
        }

        var token = await users.GeneratePasswordResetTokenAsync(user);
        var link = outbox.AppLink($"reset-password?email={Uri.EscapeDataString(user.Email!)}&token={Uri.EscapeDataString(token)}");
        await outbox.EnqueueAsync(EmailCategory.PasswordReset, user, EmailTemplateKeys.PasswordReset, new() { ["link"] = link }, ct);
        await db.SaveChangesAsync(ct);
        logger.LogInformation("Password reset email queued for {UserId}", user.Id);
    }

    /// <summary>Sets a new password from a reset link; single use (the security stamp rotates) and valid 60 minutes.</summary>
    public async Task<Result> ResetPasswordAsync(TokenPasswordRequest request)
    {
        var user = await users.FindByEmailAsync(request.Email!);
        if (user is null || !user.IsActive) return InvalidLink();

        var result = await users.ResetPasswordAsync(user, request.Token!, request.NewPassword!);
        if (!result.Succeeded)
            return result.Errors.Any(e => e.Code == nameof(IdentityErrorDescriber.InvalidToken)) ? InvalidLink() : PasswordErrors(result);

        await users.SetLockoutEndDateAsync(user, null);
        await users.ResetAccessFailedCountAsync(user);
        cache.Remove(UserCacheKeys.ActiveUser(user.Id));
        logger.LogInformation("User {UserId} reset their password", user.Id);
        return Result.Ok();
    }

    public async Task<Result> ChangePasswordAsync(string userId, ChangePasswordRequest request)
    {
        var user = await users.FindByIdAsync(userId);
        if (user is null) return Errors.Unauthorized();

        var result = await users.ChangePasswordAsync(user, request.CurrentPassword!, request.NewPassword!); // rotates the security stamp
        if (!result.Succeeded)
            return result.Errors.Any(e => e.Code == nameof(IdentityErrorDescriber.PasswordMismatch))
                ? Errors.Validation("currentPassword", "The current password is incorrect.")
                : PasswordErrors(result);

        logger.LogInformation("User {UserId} changed their password", user.Id);
        return Result.Ok();
    }

    /// <summary>Applies a pending email change: the confirmed address becomes the email and sign-in name (Story 7 #6).</summary>
    public async Task<Result> ConfirmEmailAsync(ConfirmEmailRequest request)
    {
        var user = await users.FindByIdAsync(request.UserId!);
        if (user is null || !user.IsActive || !string.Equals(user.PendingEmail, request.Email, StringComparison.OrdinalIgnoreCase))
            return InvalidLink();
        if (await users.FindByEmailAsync(request.Email!) is { } owner && owner.Id != user.Id)
            return Errors.Conflict("This email address is already in use.");

        var result = await users.ChangeEmailAsync(user, user.PendingEmail!, request.Token!);
        if (!result.Succeeded) return InvalidLink();

        await users.SetUserNameAsync(user, user.Email);
        user.PendingEmail = null;
        await users.UpdateAsync(user);
        cache.Remove(UserCacheKeys.ActiveUser(user.Id));
        logger.LogInformation("User {UserId} confirmed a new email address", user.Id);
        return Result.Ok();
    }
}
