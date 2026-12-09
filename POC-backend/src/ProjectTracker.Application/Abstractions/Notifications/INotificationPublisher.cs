namespace ProjectTracker.Application.Abstractions.Notifications;

/// <summary>Creates in-app notifications in the current unit of work so they commit with the business change.</summary>
/// <remarks>
/// <paramref name="title"/> and <paramref name="message"/> are an English copy. The web app shows notifications in
/// the reader's language from the type and <c>data</c>: the values its sentence needs (see <see cref="NotificationData"/>).
/// </remarks>
public interface INotificationPublisher
{
    /// <summary>Adds one notification per distinct recipient, never to the actor (FR-030).</summary>
    void Notify(IEnumerable<string?> recipientIds, string? actorId, NotificationType type,
        string title, string message, string relatedEntityType, int relatedEntityId, Dictionary<string, string>? data = null);

    void Notify(string? recipientId, string? actorId, NotificationType type,
        string title, string message, string relatedEntityType, int relatedEntityId, Dictionary<string, string>? data = null) =>
        Notify([recipientId], actorId, type, title, message, relatedEntityType, relatedEntityId, data);
}

/// <summary>Values of <see cref="Notification.RelatedEntityType"/>.</summary>
public static class NotificationEntities
{
    public const string Project = "Project";
    public const string Task = "Task";
}

/// <summary>
/// Keys of notification data. Names may come with an Arabic variant under <c>key.ar</c>; statuses are enum names
/// and dates ISO <c>yyyy-MM-dd</c> (empty for "none"), so the web app can translate and format them.
/// </summary>
public static class NotificationData
{
    public const string TaskKey = "taskKey";
    public const string TaskTitle = "taskTitle";
    public const string ProjectKey = "projectKey";
    public const string ProjectName = "projectName";
    public const string TeamName = "teamName";
    public const string Actor = "actor";
    public const string Snippet = "snippet";
    public const string From = "from";
    public const string To = "to";
    public const string DueDate = "dueDate";

    public static string IsoDate(DateOnly? date) => date?.ToString("yyyy-MM-dd", System.Globalization.CultureInfo.InvariantCulture) ?? "";

    public static Dictionary<string, string> ForTask(WorkTask task) => new() { [TaskKey] = task.Key, [TaskTitle] = task.Title };

    public static Dictionary<string, string> ForProject(Project project) => new() { [ProjectKey] = project.Key, [ProjectName] = project.Name };
}
