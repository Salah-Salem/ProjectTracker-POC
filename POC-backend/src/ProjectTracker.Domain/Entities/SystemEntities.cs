namespace ProjectTracker.Domain.Entities;

/// <summary>In-app notification (data-model.md Notification).</summary>
public class Notification
{
    public const int TitleMaxLength = 200;
    public const int MessageMaxLength = 1000;
    public const int DataMaxLength = 2000;

    public long Id { get; set; }
    public required string RecipientId { get; set; }
    public NotificationType Type { get; set; }
    public required string Title { get; set; }
    public required string Message { get; set; }
    public required string RelatedEntityType { get; set; }
    public int RelatedEntityId { get; set; }

    /// <summary>
    /// JSON object of the values the web app needs to show this notification in the reader's language
    /// (task key, actor name, statuses...). <see cref="Title"/> and <see cref="Message"/> keep an English copy.
    /// </summary>
    public string? Data { get; set; }
    public DateTime CreatedAt { get; set; }
    public DateTime? ReadAt { get; set; }
}

/// <summary>Email waiting to be delivered by the outbox dispatcher (data-model.md EmailOutboxMessage).</summary>
public class EmailOutboxMessage
{
    public const int LastErrorMaxLength = 2000;
    public const int MaxAttempts = 5;

    public long Id { get; set; }
    public EmailCategory Category { get; set; }
    public required string Recipient { get; set; }
    public required string TemplateKey { get; set; }
    public required string Payload { get; set; }

    /// <summary>Language the email is written in (<see cref="AppLanguages"/>).</summary>
    public string Language { get; set; } = AppLanguages.Default;
    public EmailStatus Status { get; set; } = EmailStatus.Pending;
    public int RetryCount { get; set; }
    public DateTime NextAttemptAt { get; set; }
    public string? LastError { get; set; }
    public DateTime CreatedAt { get; set; }
    public DateTime? ProcessedAt { get; set; }
}

/// <summary>Single-row system email settings (data-model.md EmailSettings).</summary>
public class EmailSettings
{
    public const int SingletonId = 1;

    public int Id { get; set; } = SingletonId;
    public List<EmailCategory> DisabledCategories { get; set; } = [];
}

/// <summary>Audit trail entry (data-model.md AuditLog).</summary>
public class AuditLog
{
    public long Id { get; set; }
    public required string ActorId { get; set; }
    public required string Action { get; set; }
    public required string EntityType { get; set; }
    public required string EntityId { get; set; }
    public string? OldValues { get; set; }
    public string? NewValues { get; set; }
    public DateTime CreatedAt { get; set; }
}
