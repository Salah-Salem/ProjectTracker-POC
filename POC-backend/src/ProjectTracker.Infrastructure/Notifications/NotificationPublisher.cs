using System.Text.Json;

namespace ProjectTracker.Infrastructure.Notifications;

/// <summary>Stores in-app notifications in the current DbContext so they commit with the business change.</summary>
public sealed class NotificationPublisher(AppDbContext db) : INotificationPublisher
{
    public void Notify(IEnumerable<string?> recipientIds, string? actorId, NotificationType type,
        string title, string message, string relatedEntityType, int relatedEntityId, Dictionary<string, string>? data = null)
    {
        var json = SerializeData(data);
        foreach (var recipient in recipientIds.Where(r => r is not null && r != actorId).Distinct())
        {
            db.Notifications.Add(new Notification
            {
                RecipientId = recipient!,
                Type = type,
                Title = Truncate(title, Notification.TitleMaxLength),
                Message = Truncate(message, Notification.MessageMaxLength),
                RelatedEntityType = relatedEntityType,
                RelatedEntityId = relatedEntityId,
                Data = json,
                CreatedAt = db.UtcNow,
            });
        }
    }

    /// <summary>Serializes the data, shortening the longest free-text values (titles, snippets) until it fits.</summary>
    private static string? SerializeData(Dictionary<string, string>? data)
    {
        if (data is null || data.Count == 0) return null;
        var values = new Dictionary<string, string>(data);
        var json = JsonSerializer.Serialize(values);
        while (json.Length > Notification.DataMaxLength)
        {
            var longest = values.MaxBy(kv => kv.Value.Length);
            if (longest.Value.Length <= 20) return null;
            values[longest.Key] = longest.Value[..(longest.Value.Length * 2 / 3)] + "…";
            json = JsonSerializer.Serialize(values);
        }
        return json;
    }

    private static string Truncate(string s, int max) => s.Length <= max ? s : s[..max];
}
