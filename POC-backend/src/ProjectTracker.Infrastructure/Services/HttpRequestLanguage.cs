using System.Security.Claims;

namespace ProjectTracker.Infrastructure.Services;

/// <summary>Reads the site language from the request's <c>Accept-Language</c> header.</summary>
public sealed class HttpRequestLanguage(IHttpContextAccessor accessor) : IRequestLanguage
{
    public string? Current => accessor.HttpContext is { } http
        ? AppLanguages.FromAcceptLanguage(http.Request.Headers.AcceptLanguage.ToString())
        : null;

    public string? CallerId => accessor.HttpContext?.User.FindFirstValue(ClaimTypes.NameIdentifier);
}
