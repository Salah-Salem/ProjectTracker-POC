
namespace ProjectTracker.Api.Endpoints.Auth;

public static partial class AuthEndpoints
{
    static partial void MapAccountRecovery(RouteGroupBuilder group)
    {
        group.MapPost("/register", async (RegisterRequest request, AuthService auth, CancellationToken ct) =>
            {
                await auth.RegisterAsync(request, ct);
                return TypedResults.Accepted((string?)null);
            })
            .AllowAnonymous().RequireRateLimiting(RateLimitPolicy)
            .WithName("Register").WithSummary("Sign up and receive an activation email (same response for every address)");

        group.MapPost("/activate", async (TokenPasswordRequest request, AuthService auth) =>
                (await auth.AcceptInvitationAsync(request)).ToHttp())
            .AllowAnonymous().RequireRateLimiting(RateLimitPolicy)
            .WithName("Activate").WithSummary("Set the first password from an activation link and activate the account");

        group.MapPost("/accept-invitation", async (TokenPasswordRequest request, AuthService auth) =>
                (await auth.AcceptInvitationAsync(request)).ToHttp())
            .AllowAnonymous().RequireRateLimiting(RateLimitPolicy)
            .WithName("AcceptInvitation").WithSummary("Set the first password from an invitation link");

        MapPasswordRecovery(group);
    }

    /// <summary>Forgot/reset/change password and email confirmation (US7).</summary>
    static partial void MapPasswordRecovery(RouteGroupBuilder group);
}
