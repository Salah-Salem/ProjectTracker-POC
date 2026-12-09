using System.Text.Json;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Options;

namespace ProjectTracker.Infrastructure.Email.Services;

/// <summary>
/// Queues emails as outbox rows in the current DbContext; they commit with the business change and are
/// delivered later by <see cref="OutboxDispatcher"/> (research R9). Picks each email's language (see
/// <see cref="IEmailOutbox"/>).
/// </summary>
public sealed class EmailOutbox(AppDbContext db, IOptions<EmailOptions> options, IRequestLanguage request) : IEmailOutbox
{
    public string AppLink(string route) => options.Value.AppBaseUrl.TrimEnd('/') + "/" + route.TrimStart('/');

    /// <summary>Queues an email to a user, honouring disabled categories and the user's preferences.</summary>
    public async Task EnqueueAsync(EmailCategory category, AppUser recipient, string templateKey,
        Dictionary<string, string> data, CancellationToken ct = default)
    {
        if (string.IsNullOrEmpty(recipient.Email)) return;
        if (!EmailCategories.IsEssential(category))
        {
            if (recipient.NotificationPreferences.TryGetValue(category.ToString(), out var enabled) && !enabled) return;
            if (await IsDisabledAsync(category, ct)) return;
        }

        if (!data.ContainsKey("name")) data.WithName("name", recipient);
        Enqueue(category, recipient.Email, templateKey, data, LanguageFor(recipient));
    }

    /// <summary>Queues an email to a raw address (used for email-change confirmation).</summary>
    public void Enqueue(EmailCategory category, string recipientEmail, string templateKey, Dictionary<string, string> data, string? language = null)
    {
        db.EmailOutbox.Add(new EmailOutboxMessage
        {
            Category = category,
            Recipient = recipientEmail,
            TemplateKey = templateKey,
            Payload = JsonSerializer.Serialize(data),
            Language = AppLanguages.Normalize(language) ?? request.Current ?? AppLanguages.Default,
            NextAttemptAt = db.UtcNow,
            CreatedAt = db.UtcNow,
        });
    }

    /// <summary>
    /// The site's current language when the recipient is the one acting (or the request is anonymous, e.g.
    /// "forgot password"); otherwise the language the recipient last used the site in. A recipient who never
    /// used the site (a new invitee) gets the sender's language.
    /// </summary>
    private string LanguageFor(AppUser recipient)
    {
        var current = request.Current;
        var preferred = AppLanguages.Normalize(recipient.PreferredLanguage);
        var recipientIsActing = request.CallerId is null || request.CallerId == recipient.Id;
        return (recipientIsActing ? current ?? preferred : preferred ?? current) ?? AppLanguages.Default;
    }

    private async Task<bool> IsDisabledAsync(EmailCategory category, CancellationToken ct)
    {
        var settings = await db.EmailSettings.AsNoTracking().FirstOrDefaultAsync(ct);
        return settings?.DisabledCategories.Contains(category) == true;
    }
}
