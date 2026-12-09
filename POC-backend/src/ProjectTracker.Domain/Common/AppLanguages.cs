namespace ProjectTracker.Domain.Common;

/// <summary>The site's languages. Emails and notification text are produced in one of these.</summary>
public static class AppLanguages
{
    public const string English = "en";
    public const string Arabic = "ar";
    public const string Default = English;

    public static readonly IReadOnlyList<string> Supported = [English, Arabic];

    public static bool IsSupported(string? language) => language is English or Arabic;

    /// <summary>A supported language from a value such as <c>ar</c>, <c>ar-EG</c> or <c>EN</c>; null otherwise.</summary>
    public static string? Normalize(string? value)
    {
        if (string.IsNullOrWhiteSpace(value)) return null;
        var primary = value.Trim().Split('-', '_')[0].ToLowerInvariant();
        return IsSupported(primary) ? primary : null;
    }

    /// <summary>The best supported language of an <c>Accept-Language</c> header (by quality, then order); null when none.</summary>
    public static string? FromAcceptLanguage(string? header)
    {
        if (string.IsNullOrWhiteSpace(header)) return null;
        return header.Split(',')
            .Select((part, index) =>
            {
                var pieces = part.Split(';');
                var q = pieces.Skip(1).Select(p => p.Trim())
                    .FirstOrDefault(p => p.StartsWith("q=", StringComparison.OrdinalIgnoreCase));
                var quality = q is not null && double.TryParse(q[2..], System.Globalization.NumberStyles.Float,
                    System.Globalization.CultureInfo.InvariantCulture, out var v) ? v : 1.0;
                return (Lang: Normalize(pieces[0]), Quality: quality, Index: index);
            })
            .Where(e => e.Lang is not null && e.Quality > 0)
            .OrderByDescending(e => e.Quality).ThenBy(e => e.Index)
            .Select(e => e.Lang)
            .FirstOrDefault();
    }
}
