using System.Text.RegularExpressions;

namespace ProjectTracker.Application.Features.Tasks;

/// <summary>
/// Mentions in comment content use the markup <c>@[Display Name](userId)</c>: the client inserts it from the
/// member picker and renders it as a chip; the server reads the user ids from it to notify the people mentioned.
/// </summary>
public static partial class CommentMentions
{
    [GeneratedRegex(@"@\[(?<name>[^\[\]\r\n]{1,200})\]\((?<id>[^()\s]{1,64})\)")]
    private static partial Regex Markup();

    /// <summary>Distinct user ids mentioned in <paramref name="content"/>, in order of first appearance.</summary>
    public static IReadOnlyList<string> UserIds(string content) =>
        Markup().Matches(content).Select(m => m.Groups["id"].Value).Distinct(StringComparer.Ordinal).ToList();

    /// <summary>The content with each mention shown as <c>@Display Name</c>, for notification text.</summary>
    public static string ToPlainText(string content) => Markup().Replace(content, m => "@" + m.Groups["name"].Value);
}
