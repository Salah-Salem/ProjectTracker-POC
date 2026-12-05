namespace ProjectTracker.Domain.Entities;

/// <summary>data-model.md DueReminder: at most one reminder per task per UTC day (research R9).</summary>
public class DueReminder
{
    public int TaskId { get; set; }
    public WorkTask? Task { get; set; }
    public DateOnly ReminderDate { get; set; }
}
