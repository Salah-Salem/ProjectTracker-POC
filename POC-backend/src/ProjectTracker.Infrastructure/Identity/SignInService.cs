using System.Security.Claims;
using Microsoft.AspNetCore.Authentication.BearerToken;
using Microsoft.AspNetCore.Identity;
using Microsoft.Extensions.Options;

namespace ProjectTracker.Infrastructure.Identity;

/// <summary>Identity bearer-token sign-in and refresh (research R4).</summary>
public sealed class SignInService(
    SignInManager<AppUser> signIn,
    IOptionsMonitor<BearerTokenOptions> bearerOptions,
    TimeProvider clock) : ISignInService
{
    public async Task<SignInOutcome> PasswordSignInAsync(AppUser user, string password)
    {
        signIn.AuthenticationScheme = IdentityConstants.BearerScheme;
        var result = await signIn.PasswordSignInAsync(user, password, isPersistent: false, lockoutOnFailure: true);
        return new SignInOutcome(result.Succeeded, result.IsLockedOut, result.IsNotAllowed);
    }

    public async Task<Result<ClaimsPrincipal>> RefreshAsync(string refreshToken)
    {
        var protector = bearerOptions.Get(IdentityConstants.BearerScheme).RefreshTokenProtector;
        var ticket = protector.Unprotect(refreshToken);
        if (ticket?.Properties.ExpiresUtc is not { } expires || clock.GetUtcNow() >= expires)
            return Errors.Unauthorized("The refresh token is invalid or expired.");

        if (await signIn.ValidateSecurityStampAsync(ticket.Principal) is not { IsActive: true } user)
            return Errors.Unauthorized("The refresh token is invalid or expired.");

        return await signIn.CreateUserPrincipalAsync(user);
    }
}
