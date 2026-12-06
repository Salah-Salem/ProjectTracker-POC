using ProjectTracker.Infrastructure.Realtime;

namespace ProjectTracker.Api.Extensions;

public static class EndpointRouteBuilderExtensions
{
    /// <summary>Maps every feature's endpoints, the health check and the OpenAPI document.</summary>
    public static IEndpointRouteBuilder MapTrackerEndpoints(this IEndpointRouteBuilder app)
    {
        app.MapOpenApi().AllowAnonymous();
        app.MapHealthChecks("/health").AllowAnonymous();

        app.MapAuthEndpoints();
        app.MapPageEndpoints();
        app.MapUserEndpoints();
        app.MapProjectEndpoints();
        app.MapTeamEndpoints();
        app.MapTaskEndpoints();
        app.MapCommentEndpoints();
        app.MapTimeLogEndpoints();
        app.MapNotificationEndpoints();
        app.MapAdminEndpoints();
        app.MapDashboardEndpoints();

        // Real-time notifications over a WebSocket proxied by the web BFF (/bff/hubs/notifications).
        // Closing at token expiry makes the browser reconnect with a fresh token, so a deactivated
        // user or ended session loses the stream within one access-token lifetime.
        app.MapHub<NotificationHub>(NotificationHub.Path, o => o.CloseOnAuthenticationExpiration = true)
            .RequireAuthorization();
        return app;
    }
}
