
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

        group.MapPost("/change-password/code", async (PasswordChangeCodeRequest request, AuthService auth, ICurrentUser me, CancellationToken ct) =>
                (await auth.RequestPasswordChangeCodeAsync(me.Id, request, ct)).ToHttp(r => TypedResults.Accepted((string?)null, r)))
            .RequireRateLimiting(RateLimitPolicy)
            .WithName("RequestPasswordChangeCode")
            .WithSummary("Step 1 of a password change: check the current password and email a 6-digit security code (valid 5 minutes)");

        group.MapPost("/change-password", async (ChangePasswordRequest request, AuthService auth, ICurrentUser me, CancellationToken ct) =>
                (await auth.ChangePasswordAsync(me.Id, request, ct)).ToHttp())
            .RequireRateLimiting(RateLimitPolicy)
            .WithName("ChangePassword")
            .WithSummary("Step 2 of a password change: current password, new password and the emailed security code");

        group.MapPost("/confirm-email", async (ConfirmEmailRequest request, AuthService auth) =>
                (await auth.ConfirmEmailAsync(request)).ToHttp())
            .AllowAnonymous().RequireRateLimiting(RateLimitPolicy)
            .WithName("ConfirmEmail").WithSummary("Confirm a pending email change");
    }
}
