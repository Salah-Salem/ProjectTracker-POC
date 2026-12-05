namespace ProjectTracker.Api.Endpoints.Auth;

/// <summary>
/// Minimal account pages served by the API: register, activate (link target of activation and
/// invitation emails) and sign-in. Plain HTML that calls the public auth endpoints; a real front end
/// can replace them by pointing Email:AppBaseUrl at its own /activate and /login routes.
/// </summary>
public static class PageEndpoints
{
    private static readonly string[] Pages = ["register", "activate", "login"];

    public static IEndpointRouteBuilder MapPageEndpoints(this IEndpointRouteBuilder app)
    {
        foreach (var page in Pages)
        {
            app.MapGet($"/{page}", (IWebHostEnvironment env) =>
                    TypedResults.PhysicalFile(Path.Combine(env.WebRootPath, $"{page}.html"), "text/html"))
                .AllowAnonymous()
                .ExcludeFromDescription();
        }
        return app;
    }
}
