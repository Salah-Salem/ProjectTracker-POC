namespace ProjectTracker.Application.Abstractions.Email;

/// <summary>
/// Queues emails in the current unit of work; they commit with the business change and are
/// delivered later by a background dispatcher (research R9).
/// </summary>
/// <remarks>
/// Each email is written in one of <see cref="AppLanguages"/>: the language the site is shown in when the
/// recipient triggers it themselves (or anonymously, e.g. a password reset), otherwise the language the recipient
/// last used the site in (<see cref="AppUser.PreferredLanguage"/>). Data values may carry a per-language
/// variant under <c>key.ar</c> (e.g. <c>actor.ar</c>), used instead of <c>key</c> in Arabic emails when set.
/// </remarks>
public interface IEmailOutbox
{
    /// <summary>Absolute link into the front end, e.g. <c>tasks/42</c>.</summary>
    string AppLink(string route);

    /// <summary>Queues an email to a user, honouring disabled categories and the user's preferences.</summary>
    Task EnqueueAsync(EmailCategory category, AppUser recipient, string templateKey,
        Dictionary<string, string> data, CancellationToken ct = default);

    /// <summary>
    /// Queues an email to a raw address (used for email-change confirmation), in <paramref name="language"/>
    /// or, when null, the language of the current request.
    /// </summary>
    void Enqueue(EmailCategory category, string recipientEmail, string templateKey, Dictionary<string, string> data, string? language = null);
}

/// <summary>Helpers for email and notification data values that differ by language.</summary>
public static class LocalizedValues
{
    /// <summary>The key holding the variant of <paramref name="key"/> for <paramref name="language"/>, e.g. <c>actor.ar</c>.</summary>
    public static string Key(string key, string language) => $"{key}.{language}";

    /// <summary>Adds <paramref name="key"/> (English/display name) and, when the user has one, <c>key.ar</c> (Arabic name).</summary>
    public static Dictionary<string, string> WithName(this Dictionary<string, string> data, string key, AppUser? user, string fallback = "")
    {
        data[key] = user?.DisplayName ?? fallback;
        if (user?.ArabicName is { } arabic) data[Key(key, AppLanguages.Arabic)] = arabic;
        return data;
    }

    /// <summary>The value of <paramref name="key"/> for <paramref name="language"/>: its variant when set, else the plain value.</summary>
    public static string? Get(IReadOnlyDictionary<string, string> data, string key, string language) =>
        data.TryGetValue(Key(key, language), out var localized) && !string.IsNullOrEmpty(localized) ? localized
        : data.TryGetValue(key, out var plain) ? plain : null;
}
