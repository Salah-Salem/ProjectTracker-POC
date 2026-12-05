using System.Collections.Concurrent;
using System.Net;
using System.Text.RegularExpressions;

namespace ProjectTracker.Infrastructure.Email.Templates;

/// <summary>
/// Renders the embedded Email/Templates/{key}.html files. First line holds <c>&lt;!-- subject: ... --&gt;</c>; every
/// <c>{{key}}</c> is replaced by the HTML-encoded value (research R10).
/// </summary>
public static partial class EmailTemplateRenderer
{
    private static readonly ConcurrentDictionary<string, string> Cache = new();

    public static EmailMessage Render(string templateKey, string to, IReadOnlyDictionary<string, string> data)
    {
        var raw = Cache.GetOrAdd(templateKey, Load);
        var match = SubjectRegex().Match(raw);
        if (!match.Success) throw new InvalidOperationException($"Template '{templateKey}' has no subject line.");

        var subject = Fill(match.Groups[1].Value.Trim(), data, encode: false);
        var body = Fill(raw[match.Length..], data, encode: true);
        return new EmailMessage(to, subject, body);
    }

    private static string Fill(string text, IReadOnlyDictionary<string, string> data, bool encode) =>
        PlaceholderRegex().Replace(text, m =>
        {
            var value = data.TryGetValue(m.Groups[1].Value, out var v) ? v : "";
            return encode ? WebUtility.HtmlEncode(value) : value;
        });

    private static string Load(string key)
    {
        var assembly = typeof(EmailTemplateRenderer).Assembly;
        var name = assembly.GetManifestResourceNames()
            .SingleOrDefault(n => n.EndsWith($".Templates.{key}.html", StringComparison.Ordinal))
            ?? throw new InvalidOperationException($"Email template '{key}' not found.");
        using var stream = assembly.GetManifestResourceStream(name)!;
        using var reader = new StreamReader(stream);
        return reader.ReadToEnd();
    }

    [GeneratedRegex(@"^\s*<!--\s*subject:(.*?)-->", RegexOptions.Singleline)]
    private static partial Regex SubjectRegex();

    [GeneratedRegex(@"\{\{(\w+)\}\}")]
    private static partial Regex PlaceholderRegex();
}
