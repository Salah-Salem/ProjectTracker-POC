using Microsoft.AspNetCore.Identity;

namespace ProjectTracker.Application.Features.Authentication;

public sealed partial class AuthService
{
    private static Error InvalidLink() =>
        Errors.Validation("token", "The link is invalid or has expired.");

    /// <summary>Sets the first password and confirms the email (FR-004). Single use.</summary>
    public async Task<Result> AcceptInvitationAsync(TokenPasswordRequest request)
    {
        var user = await users.FindByEmailAsync(request.Email!);
        if (user is null || user.EmailConfirmed || !user.IsActive) return InvalidLink();
        if (!await users.VerifyUserTokenAsync(user, TokenProviders.Invitation, UserService.InvitationPurpose, request.Token!))
            return InvalidLink();

        var result = await users.AddPasswordAsync(user, request.NewPassword!); // rotates the security stamp
        if (!result.Succeeded) return PasswordErrors(result);

        user.EmailConfirmed = true;
        await users.UpdateAsync(user);
        logger.LogInformation("User {UserId} accepted their invitation", user.Id);
        return Result.Ok();
    }

    private static Error PasswordErrors(IdentityResult result) =>
        Errors.Validation("newPassword", string.Join(" ", result.Errors.Select(e => e.Description)));
}
