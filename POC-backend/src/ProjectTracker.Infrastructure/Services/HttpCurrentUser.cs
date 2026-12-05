using System.Security.Claims;

namespace ProjectTracker.Infrastructure.Services;

/// <summary>The caller read from the HTTP request. Role reflects the database (refreshed by the API's ActiveUserMiddleware).</summary>
public sealed class HttpCurrentUser(IHttpContextAccessor accessor) : ICurrentUser
{
    private ClaimsPrincipal Principal =>
        accessor.HttpContext?.User ?? throw new InvalidOperationException("No HTTP context.");

    public string Id => Principal.FindFirstValue(ClaimTypes.NameIdentifier)
        ?? throw new InvalidOperationException("Caller is not authenticated.");

    public SystemRole Role => Enum.TryParse<SystemRole>(Principal.FindFirstValue(ClaimTypes.Role), out var r)
        ? r : SystemRole.Member;

    public bool IsAdmin => Role == SystemRole.Admin;
}
