using System.Security.Claims;
using Microsoft.AspNetCore.Identity;
using Microsoft.Extensions.Caching.Memory;

namespace ProjectTracker.Application.Features.Authentication;

/// <summary>Sign-in and token lifecycle (research R4). Account recovery is added by US1/US7.</summary>
public sealed partial class AuthService(
    UserManager<AppUser> users,
    ISignInService signIn,
    IMemoryCache cache,
    IAppDbContext db,
    IEmailOutbox outbox,
    IRequestLanguage language,
    ILogger<AuthService> logger)
{
    /// <summary>
    /// Password sign-in with lockout. On success the bearer handler writes the token response.
    /// Every failure returns the same generic error (FR-005).
    /// </summary>
    public async Task<Result> LoginAsync(LoginRequest request)
    {
        var user = await users.FindByEmailAsync(request.Email!);
        if (user is null || !user.IsActive)
        {
            logger.LogInformation("Sign-in refused (unknown or inactive account)");
            return Errors.Unauthorized();
        }

        var result = await signIn.PasswordSignInAsync(user, request.Password!);
        if (!result.Succeeded)
        {
            logger.LogInformation("Sign-in refused for {UserId} (locked: {Locked}, notAllowed: {NotAllowed})",
                user.Id, result.IsLockedOut, result.IsNotAllowed);
            return Errors.Unauthorized();
        }

        // The language the site is shown in at sign-in is the one to write to this user in while they are away.
        if (language.Current is { } current && user.PreferredLanguage != current)
        {
            user.PreferredLanguage = current;
            await users.UpdateAsync(user);
        }
        return Result.Ok();
    }

    /// <summary>Validates a refresh token (expiry, security stamp, active) and returns a fresh principal.</summary>
    public Task<Result<ClaimsPrincipal>> RefreshAsync(string refreshToken) => signIn.RefreshAsync(refreshToken);

    /// <summary>Invalidates refresh tokens by rotating the security stamp.</summary>
    public async Task LogoutAsync(string userId)
    {
        var user = await users.FindByIdAsync(userId);
        if (user is null) return;
        await users.UpdateSecurityStampAsync(user);
        cache.Remove(UserCacheKeys.ActiveUser(userId));
    }
}
