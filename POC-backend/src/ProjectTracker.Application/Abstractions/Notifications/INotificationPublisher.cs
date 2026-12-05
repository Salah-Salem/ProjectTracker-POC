namespace ProjectTracker.Application.Abstractions.Notifications;

/// <summary>Creates in-app notifications in the current unit of work so they commit with the business change.</summary>
public interface INotificationPublisher
{
    /// <summary>Adds one notification per distinct recipient, never to the actor (FR-030).</summary>
    void Notify(IEnumerable<string?> recipientIds, string? actorId, NotificationType type,
        string title, string message, string relatedEntityType, int relatedEntityId);

    void Notify(string? recipientId, string? actorId, NotificationType type,
        string title, string message, string relatedEntityType, int relatedEntityId) =>
        Notify([recipientId], actorId, type, title, message, relatedEntityType, relatedEntityId);
}

/// <summary>Values of <see cref="Notification.RelatedEntityType"/>.</summary>
public static class NotificationEntities
{
    public const string Project = "Project";
    public const string Task = "Task";
}
