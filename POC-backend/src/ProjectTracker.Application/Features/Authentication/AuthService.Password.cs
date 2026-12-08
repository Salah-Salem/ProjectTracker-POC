using System.Globalization;
using System.Security.Cryptography;
using Microsoft.AspNetCore.Identity;
using Microsoft.EntityFrameworkCore;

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

    /// <summary>
    /// Step 1 of a password change (two-step verification): checks the current password, then emails a 6-digit security
    /// code valid for 5 minutes. A new request replaces any earlier code. The code itself is never stored or logged.
    /// </summary>
    public async Task<Result<PasswordChangeCodeResponse>> RequestPasswordChangeCodeAsync(
        string userId, PasswordChangeCodeRequest request, CancellationToken ct)
    {
        var user = await users.FindByIdAsync(userId);
        if (user is null) return Errors.Unauthorized();
        if (!await users.CheckPasswordAsync(user, request.CurrentPassword!)) return WrongCurrentPassword();

        await db.PasswordChangeCodes.Where(c => c.UserId == user.Id).ExecuteDeleteAsync(ct);

        var code = RandomNumberGenerator.GetInt32(0, 1_000_000).ToString("D" + PasswordChangeCode.CodeLength, CultureInfo.InvariantCulture);
        var now = db.UtcNow;
        var entry = new PasswordChangeCode
        {
            UserId = user.Id,
            CodeHash = users.PasswordHasher.HashPassword(user, code),
            CreatedAt = now,
            ExpiresAt = now + PasswordChangeCode.Lifespan,
        };
        db.PasswordChangeCodes.Add(entry);
        await outbox.EnqueueAsync(EmailCategory.PasswordChangeCode, user, EmailTemplateKeys.PasswordChangeCode, new()
        {
            ["code"] = code,
            ["minutes"] = ((int)PasswordChangeCode.Lifespan.TotalMinutes).ToString(CultureInfo.InvariantCulture),
        }, ct);
        await db.SaveChangesAsync(ct);

        logger.LogInformation("Password-change security code emailed to {UserId}", user.Id);
        return new PasswordChangeCodeResponse(entry.ExpiresAt);
    }

    /// <summary>
    /// Step 2: changes the password when the current password and the emailed security code are both right. The code is
    /// single use; a wrong code counts towards <see cref="PasswordChangeCode.MaxAttempts"/>, after which a new one is needed.
    /// </summary>
    public async Task<Result> ChangePasswordAsync(string userId, ChangePasswordRequest request, CancellationToken ct = default)
    {
        var user = await users.FindByIdAsync(userId);
        if (user is null) return Errors.Unauthorized();
        if (!await users.CheckPasswordAsync(user, request.CurrentPassword!)) return WrongCurrentPassword();

        var now = db.UtcNow;
        var entry = await db.PasswordChangeCodes
            .Where(c => c.UserId == user.Id && c.UsedAt == null && c.ExpiresAt > now && c.FailedAttempts < PasswordChangeCode.MaxAttempts)
            .OrderByDescending(c => c.Id)
            .FirstOrDefaultAsync(ct);
        if (entry is null) return InvalidCode();

        var code = request.Code!.Trim();
        if (users.PasswordHasher.VerifyHashedPassword(user, entry.CodeHash, code) == PasswordVerificationResult.Failed)
        {
            entry.FailedAttempts++;
            await db.SaveChangesAsync(ct);
            logger.LogInformation("Wrong password-change security code for {UserId} (attempt {Attempt})", user.Id, entry.FailedAttempts);
            return InvalidCode();
        }

        var result = await users.ChangePasswordAsync(user, request.CurrentPassword!, request.NewPassword!); // rotates the security stamp
        if (!result.Succeeded)
            return result.Errors.Any(e => e.Code == nameof(IdentityErrorDescriber.PasswordMismatch))
                ? WrongCurrentPassword()
                : PasswordErrors(result); // the code stays valid so the user can pick a stronger password

        entry.UsedAt = db.UtcNow;
        await db.SaveChangesAsync(ct);
        cache.Remove(UserCacheKeys.ActiveUser(user.Id));
        logger.LogInformation("User {UserId} changed their password", user.Id);
        return Result.Ok();
    }

    private static Error WrongCurrentPassword() =>
        Errors.Validation("currentPassword", "The current password is incorrect.");

    private static Error InvalidCode() =>
        Errors.Validation("code", "The security code is incorrect or has expired. Request a new code.");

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
