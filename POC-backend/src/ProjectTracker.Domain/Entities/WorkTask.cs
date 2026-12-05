namespace ProjectTracker.Domain.Entities;

/// <summary>data-model.md WorkTask (named to avoid clashing with System.Threading.Tasks.Task).</summary>
public class WorkTask : ITimestamped
{
    public const int TitleMaxLength = 200;
    public const int DescriptionMaxLength = 10000;
    public const int MaxEstimatedMinutes = 1_000_000;
    public const int MaxLabels = 10;
    public const int LabelMaxLength = 30;

    public int Id { get; set; }
    public int ProjectId { get; set; }
    public Project? Project { get; set; }
    public int? TeamId { get; set; }
    public Team? Team { get; set; }
    public int Number { get; set; }
    public required string Key { get; set; }
    public required string Title { get; set; }
    public string? Description { get; set; }
    public WorkTaskStatus Status { get; set; } = WorkTaskStatus.New;
    public Priority Priority { get; set; } = Priority.Medium;
    public string? AssigneeId { get; set; }
    public AppUser? Assignee { get; set; }
    public required string ReporterId { get; set; }
    public AppUser? Reporter { get; set; }
    public DateOnly? StartDate { get; set; }
    public DateOnly? DueDate { get; set; }
    public int? EstimatedMinutes { get; set; }
    public List<string> Labels { get; set; } = [];
    public bool AllowSelfAssignment { get; set; }
    public DateTime? ResolvedAt { get; set; }
    public bool IsArchived { get; set; }
    public DateTime CreatedAt { get; set; }
    public DateTime UpdatedAt { get; set; }
    public int Version { get; set; }
}

/// <summary>data-model.md TaskStatusHistory.</summary>
public class TaskStatusHistory
{
    public const int NoteMaxLength = 500;

    public int Id { get; set; }
    public int TaskId { get; set; }
    public WorkTask? Task { get; set; }
    public WorkTaskStatus? OldStatus { get; set; }
    public WorkTaskStatus NewStatus { get; set; }
    public required string ChangedById { get; set; }
    public AppUser? ChangedBy { get; set; }
    public DateTime ChangedAt { get; set; }
    public string? Note { get; set; }
}

/// <summary>data-model.md TaskAssignmentHistory.</summary>
public class TaskAssignmentHistory
{
    public int Id { get; set; }
    public int TaskId { get; set; }
    public WorkTask? Task { get; set; }
    public string? OldAssigneeId { get; set; }
    public AppUser? OldAssignee { get; set; }
    public string? NewAssigneeId { get; set; }
    public AppUser? NewAssignee { get; set; }
    public required string ChangedById { get; set; }
    public AppUser? ChangedBy { get; set; }
    public DateTime ChangedAt { get; set; }
    public AssignmentKind Kind { get; set; }
}
