
namespace ProjectTracker.Api.Endpoints.Auth;

public static partial class AuthEndpoints
{
    static partial void MapPasswordRecovery(RouteGroupBuilder group)
    {
        group.MapPost("/forgot-password", async (EmailRequest request, AuthService auth, CancellationToken ct) =>
            {
                await auth.ForgotPasswordAsync(request, ct);
                return TypedResults.Accepted((string?)null);
            })
            .AllowAnonymous().RequireRateLimiting(RateLimitPolicy)
            .WithName("ForgotPassword").WithSummary("Request a password-reset email (same response for every address)");

        group.MapPost("/reset-password", async (TokenPasswordRequest request, AuthService auth) =>
                (await auth.ResetPasswordAsync(request)).ToHttp())
            .AllowAnonymous().RequireRateLimiting(RateLimitPolicy)
            .WithName("ResetPassword").WithSummary("Set a new password from a reset link (60 minutes, single use)");

        group.MapPost("/change-password", async (ChangePasswordRequest request, AuthService auth, ICurrentUser me) =>
                (await auth.ChangePasswordAsync(me.Id, request)).ToHttp())
            .WithName("ChangePassword").WithSummary("Change your password (current password required)");

        group.MapPost("/confirm-email", async (ConfirmEmailRequest request, AuthService auth) =>
                (await auth.ConfirmEmailAsync(request)).ToHttp())
            .AllowAnonymous().RequireRateLimiting(RateLimitPolicy)
            .WithName("ConfirmEmail").WithSummary("Confirm a pending email change");
    }
}
