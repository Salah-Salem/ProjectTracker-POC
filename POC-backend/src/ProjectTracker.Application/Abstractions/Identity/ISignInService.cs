using System.Security.Claims;

namespace ProjectTracker.Application.Abstractions.Identity;

public sealed record SignInOutcome(bool Succeeded, bool IsLockedOut, bool IsNotAllowed);

/// <summary>Bearer-token sign-in (research R4), implemented with ASP.NET Core Identity in Infrastructure.</summary>
public interface ISignInService
{
    /// <summary>Password sign-in with lockout. On success the bearer token response is written to the caller.</summary>
    Task<SignInOutcome> PasswordSignInAsync(AppUser user, string password);

    /// <summary>Validates a refresh token (expiry, security stamp, active) and returns a fresh principal.</summary>
    Task<Result<ClaimsPrincipal>> RefreshAsync(string refreshToken);
}
