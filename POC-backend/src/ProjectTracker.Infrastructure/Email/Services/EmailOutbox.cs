using System.Text.Json;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Options;

namespace ProjectTracker.Infrastructure.Email.Services;

/// <summary>
/// Queues emails as outbox rows in the current DbContext; they commit with the business change and
/// are delivered later by <see cref="OutboxDispatcher"/> (research R9).
/// </summary>
public sealed class EmailOutbox(AppDbContext db, IOptions<EmailOptions> options) : IEmailOutbox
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

        data.TryAdd("name", recipient.DisplayName);
        Enqueue(category, recipient.Email, templateKey, data);
    }

    /// <summary>Queues an email to a raw address (used for email-change confirmation).</summary>
    public void Enqueue(EmailCategory category, string recipientEmail, string templateKey, Dictionary<string, string> data)
    {
        db.EmailOutbox.Add(new EmailOutboxMessage
        {
            Category = category,
            Recipient = recipientEmail,
            TemplateKey = templateKey,
            Payload = JsonSerializer.Serialize(data),
            NextAttemptAt = db.UtcNow,
            CreatedAt = db.UtcNow,
        });
    }

    private async Task<bool> IsDisabledAsync(EmailCategory category, CancellationToken ct)
    {
        var settings = await db.EmailSettings.AsNoTracking().FirstOrDefaultAsync(ct);
        return settings?.DisabledCategories.Contains(category) == true;
    }
}
