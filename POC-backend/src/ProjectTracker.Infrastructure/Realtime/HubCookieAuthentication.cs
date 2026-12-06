using Microsoft.AspNetCore.Authentication.BearerToken;

namespace ProjectTracker.Infrastructure.Realtime;

/// <summary>
/// Lets a browser open the notification WebSocket without ever holding a token.
/// The web BFF proxies <c>/bff/hubs/*</c> to <c>/hubs/*</c> (a Next.js rewrite, which supports the
/// WebSocket upgrade), so the handshake carries the BFF's httpOnly access-token cookie. For hub
/// paths only, and only when the request has no Authorization header, that cookie is accepted as
/// the bearer token — provided the Origin is the web app's (blocks cross-site WebSocket hijacking).
/// </summary>
public static class HubCookieAuthentication
{
    public const string HubPathPrefix = "/hubs";
    public const string DefaultCookieName = "pt_at";

    public static Func<MessageReceivedContext, Task> Create(IConfiguration config)
    {
        var cookieName = config["Realtime:AccessTokenCookie"] ?? DefaultCookieName;
        var allowed = AllowedOrigins(config);
        return ctx =>
        {
            var request = ctx.Request;
            if (!request.Path.StartsWithSegments(HubPathPrefix) || request.Headers.Authorization.Count > 0)
                return Task.CompletedTask;
            var token = request.Cookies[cookieName];
            if (!string.IsNullOrEmpty(token) && allowed.Contains(request.Headers.Origin.ToString()))
                ctx.Token = token;
            return Task.CompletedTask;
        };
    }

    /// <summary><c>Realtime:AllowedOrigins</c>, else the web app's origin from <c>Email:AppBaseUrl</c>.</summary>
    private static HashSet<string> AllowedOrigins(IConfiguration config)
    {
        var configured = config.GetSection("Realtime:AllowedOrigins").Get<string[]>();
        if (configured is { Length: > 0 })
            return configured.Select(o => o.TrimEnd('/')).ToHashSet(StringComparer.OrdinalIgnoreCase);
        return Uri.TryCreate(config["Email:AppBaseUrl"], UriKind.Absolute, out var app)
            ? new HashSet<string>(StringComparer.OrdinalIgnoreCase) { app.GetLeftPart(UriPartial.Authority) }
            : [];
    }
}
