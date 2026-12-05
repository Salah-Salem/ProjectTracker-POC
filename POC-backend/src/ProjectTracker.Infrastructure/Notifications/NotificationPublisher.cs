namespace ProjectTracker.Infrastructure.Notifications;

/// <summary>Stores in-app notifications in the current DbContext so they commit with the business change.</summary>
public sealed class NotificationPublisher(AppDbContext db) : INotificationPublisher
{
    public void Notify(IEnumerable<string?> recipientIds, string? actorId, NotificationType type,
        string title, string message, string relatedEntityType, int relatedEntityId)
    {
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
                CreatedAt = db.UtcNow,
            });
        }
    }

    private static string Truncate(string s, int max) => s.Length <= max ? s : s[..max];
}
