using Microsoft.AspNetCore.Identity;

namespace ProjectTracker.Api.Endpoints.Auth;

public static partial class AuthEndpoints
{
    public const string RateLimitPolicy = "auth";

    public static IEndpointRouteBuilder MapAuthEndpoints(this IEndpointRouteBuilder app)
    {
        var group = app.MapGroup("/api/auth").WithTags("Auth");

        group.MapPost("/login", async (LoginRequest request, AuthService auth) =>
            {
                var result = await auth.LoginAsync(request);
                // On success the bearer sign-in has already written the token response.
                return result.IsSuccess ? Results.Empty : result.Error!.ToProblem();
            })
            .AllowAnonymous().RequireRateLimiting(RateLimitPolicy)
            .WithName("Login").WithSummary("Sign in and receive bearer tokens")
            .Produces<Microsoft.AspNetCore.Authentication.BearerToken.AccessTokenResponse>()
            .ProducesProblem(StatusCodes.Status401Unauthorized);

        group.MapPost("/refresh", async (RefreshRequest request, AuthService auth) =>
            {
                var result = await auth.RefreshAsync(request.RefreshToken!);
                return result.IsSuccess
                    ? Results.SignIn(result.Value!, authenticationScheme: IdentityConstants.BearerScheme)
                    : result.Error!.ToProblem();
            })
            .AllowAnonymous()
            .WithName("RefreshToken").WithSummary("Exchange a refresh token for new tokens")
            .Produces<Microsoft.AspNetCore.Authentication.BearerToken.AccessTokenResponse>()
            .ProducesProblem(StatusCodes.Status401Unauthorized);

        group.MapPost("/logout", async (AuthService auth, ICurrentUser me) =>
            {
                await auth.LogoutAsync(me.Id);
                return TypedResults.NoContent();
            })
            .WithName("Logout").WithSummary("Invalidate the caller's refresh tokens");

        group.MapGet("/me", async (UserService usersService, ICurrentUser me) =>
                (await usersService.GetSelfAsync(me.Id)).ToHttp())
            .WithName("GetMe").WithSummary("The signed-in user")
            .Produces<UserResponse>();

        MapAccountRecovery(group);
        return app;
    }

    /// <summary>Invitation acceptance and password recovery endpoints (US1/US7).</summary>
    static partial void MapAccountRecovery(RouteGroupBuilder group);
}
