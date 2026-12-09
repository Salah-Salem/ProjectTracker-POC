using System.Collections.Concurrent;
using System.Globalization;
using System.Net;
using System.Text;
using System.Text.RegularExpressions;

namespace ProjectTracker.Infrastructure.Email.Templates;

/// <summary>
/// Renders an email from the embedded templates (research R10):
/// <list type="bullet">
///   <item><c>Templates/{language}/{key}.html</c> holds the content, headed by <c>&lt;!-- subject: … --&gt;</c> and optionally
///   <c>&lt;!-- preheader: … --&gt;</c> (inbox preview) and <c>&lt;!-- action: … --&gt;</c> (button label, linking to <c>{{link}}</c>).</item>
///   <item><c>Templates/_layout.html</c> is the shared branded frame, laid out right-to-left for Arabic.</item>
/// </list>
/// Every <c>{{key}}</c> is replaced by the HTML-encoded value. Values are localized first: a <c>key.ar</c> variant
/// wins in Arabic; <c>priority</c>, <c>role</c> and <c>dueState</c> are translated; <c>dueDate</c> (ISO) is formatted.
/// </summary>
public static partial class EmailTemplateRenderer
{
    private const string LayoutKey = "_layout";
    private static readonly ConcurrentDictionary<string, string> Cache = new();

    public static EmailMessage Render(string templateKey, string? language, string to, IReadOnlyDictionary<string, string> data)
    {
        var lang = AppLanguages.Normalize(language) ?? AppLanguages.Default;
        var raw = Cache.GetOrAdd($"{lang}.{templateKey}", Load);
        var text = EmailTexts.For(lang);
        var values = Localize(data, lang, text);

        var subject = Fill(Header(raw, "subject") ?? throw new InvalidOperationException($"Template '{lang}/{templateKey}' has no subject line."), values, encode: false);
        var preheader = Fill(Header(raw, "preheader") ?? "", values, encode: true);
        var action = Header(raw, "action");
        var content = Style(Fill(HeaderRegex().Replace(raw, "").Trim(), values, encode: true), text.Align);

        var link = values.GetValueOrDefault("link");
        var hasButton = action is not null && !string.IsNullOrEmpty(link);
        var layout = new Dictionary<string, string>
        {
            ["lang"] = lang,
            ["dir"] = text.Dir,
            ["align"] = text.Align,
            ["font"] = text.Font,
            ["brand"] = WebUtility.HtmlEncode(text.Brand),
            ["subject"] = WebUtility.HtmlEncode(subject),
            ["preheader"] = preheader,
            ["content"] = content,
            ["button"] = hasButton ? Button(Fill(action!, values, encode: true), WebUtility.HtmlEncode(link!), text) : "",
            ["fallback"] = hasButton ? Fallback(WebUtility.HtmlEncode(link!), text) : "",
            ["signoff"] = text.Signoff,
            ["footer"] = WebUtility.HtmlEncode(text.Footer),
            ["year"] = DateTime.UtcNow.Year.ToString(CultureInfo.InvariantCulture),
        };
        var body = Fill(Cache.GetOrAdd(LayoutKey, Load), layout, encode: false);
        return new EmailMessage(to, subject, body);
    }

    /// <summary>Picks each value's variant for the language and translates/format the known raw values.</summary>
    private static Dictionary<string, string> Localize(IReadOnlyDictionary<string, string> data, string lang, EmailTexts text)
    {
        var values = new Dictionary<string, string>();
        foreach (var key in data.Keys.Where(k => !k.Contains('.')))
            values[key] = LocalizedValues.Get(data, key, lang) ?? "";

        Translate(values, "priority", text.Priorities);
        Translate(values, "role", text.Roles);
        Translate(values, "dueState", text.DueStates);
        if (values.TryGetValue("dueDate", out var due))
            values["dueDate"] = DateOnly.TryParseExact(due, "yyyy-MM-dd", CultureInfo.InvariantCulture, DateTimeStyles.None, out var date)
                ? date.ToString(text.DateFormat, text.Culture)
                : string.IsNullOrWhiteSpace(due) ? text.NotSet : due;
        return values;
    }

    private static void Translate(Dictionary<string, string> values, string key, IReadOnlyDictionary<string, string> names)
    {
        if (values.TryGetValue(key, out var raw) && names.TryGetValue(raw, out var translated)) values[key] = translated;
    }

    private static string? Header(string raw, string name)
    {
        var match = HeaderRegex().Matches(raw).FirstOrDefault(m => m.Groups[1].Value == name);
        return match?.Groups[2].Value.Trim();
    }

    private static string Fill(string text, IReadOnlyDictionary<string, string> data, bool encode) =>
        PlaceholderRegex().Replace(text, m =>
        {
            var value = data.TryGetValue(m.Groups[1].Value, out var v) ? v : "";
            return encode ? WebUtility.HtmlEncode(value) : value;
        });

    /// <summary>Inlines the styles of the few elements content templates use (email clients ignore stylesheets).</summary>
    private static string Style(string html, string align)
    {
        var start = align;
        var sb = new StringBuilder(html)
            .Replace("<h1>", "<h1 style=\"margin:0 0 20px 0;font-size:22px;line-height:1.35;font-weight:700;color:#1B254B;\">")
            .Replace("<p class=\"note\">", "<p style=\"margin:0 0 16px 0;font-size:13px;line-height:1.6;color:#707EAE;\">")
            .Replace("<p class=\"warning\">", $"<p style=\"margin:0 0 16px 0;padding:12px 16px;font-size:13px;line-height:1.6;color:#8A5300;background-color:#FFF6E5;border-radius:10px;border-{start}:4px solid #FFB547;\">")
            .Replace("<p>", "<p style=\"margin:0 0 16px 0;\">")
            .Replace("<strong>", "<strong style=\"font-weight:700;color:#1B254B;\">")
            .Replace("<div class=\"code\">", "<div style=\"margin:8px 0 24px 0;padding:18px 12px;text-align:center;direction:ltr;font-family:Consolas,'Courier New',monospace;font-size:32px;font-weight:700;letter-spacing:10px;color:#4318FF;background-color:#F4F7FE;border:1px dashed #A3AED0;border-radius:12px;\">")
            .Replace("<table class=\"details\">", "<table role=\"presentation\" width=\"100%\" cellpadding=\"0\" cellspacing=\"0\" border=\"0\" style=\"margin:8px 0 24px 0;background-color:#F4F7FE;border-radius:12px;\">")
            .Replace("<th>", $"<th align=\"{start}\" valign=\"top\" style=\"padding:12px 16px;width:34%;font-size:13px;font-weight:600;color:#707EAE;text-align:{start};border-bottom:1px solid #E9EDF7;\">")
            .Replace("<td>", $"<td align=\"{start}\" valign=\"top\" style=\"padding:12px 16px;font-size:14px;color:#1B254B;text-align:{start};border-bottom:1px solid #E9EDF7;\">");
        return sb.ToString();
    }

    /// <summary>A "bulletproof" button: a padded table cell, so it renders in Outlook too.</summary>
    private static string Button(string label, string link, EmailTexts text) => $"""
        <tr>
          <td class="pt-pad pt-button" align="{text.Align}" dir="{text.Dir}" style="padding:4px 40px 28px 40px;">
            <table role="presentation" cellpadding="0" cellspacing="0" border="0">
              <tr>
                <td align="center" bgcolor="#4318FF" style="border-radius:12px;background-color:#4318FF;">
                  <a href="{link}" target="_blank" style="display:inline-block;padding:14px 28px;font-family:{text.Font};font-size:15px;font-weight:700;line-height:1;color:#ffffff;text-decoration:none;border-radius:12px;">{label}</a>
                </td>
              </tr>
            </table>
          </td>
        </tr>
        """;

    private static string Fallback(string link, EmailTexts text) => $"""
        <tr>
          <td dir="{text.Dir}" align="{text.Align}" style="padding:20px 24px 0 24px;font-family:{text.Font};font-size:12px;line-height:1.6;color:#A3AED0;text-align:{text.Align};">
            {WebUtility.HtmlEncode(text.ButtonFallback)}<br>
            <a href="{link}" style="color:#4318FF;word-break:break-all;direction:ltr;unicode-bidi:embed;">{link}</a>
          </td>
        </tr>
        """;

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

    [GeneratedRegex(@"^\s*<!--\s*(subject|preheader|action):(.*?)-->\s*", RegexOptions.Multiline)]
    private static partial Regex HeaderRegex();

    [GeneratedRegex(@"\{\{(\w+)\}\}")]
    private static partial Regex PlaceholderRegex();
}
