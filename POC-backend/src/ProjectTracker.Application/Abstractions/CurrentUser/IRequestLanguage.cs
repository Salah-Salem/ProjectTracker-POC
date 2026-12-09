namespace ProjectTracker.Application.Abstractions.CurrentUser;

/// <summary>
/// The language the site is shown in for the current request (the web app sends it as <c>Accept-Language</c>).
/// Null outside a request (background jobs) or when the request names no supported language.
/// </summary>
public interface IRequestLanguage
{
    string? Current { get; }

    /// <summary>The caller's user id, or null for anonymous requests and background jobs.</summary>
    string? CallerId { get; }
}
