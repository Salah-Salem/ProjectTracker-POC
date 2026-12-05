using System.ComponentModel.DataAnnotations;

namespace ProjectTracker.Application.Features.Tasks.DTOs;

// Field limits per data-model.md WorkTask; label rules are checked in TaskService.

public class CreateTaskRequest
{
    [Required, StringLength(WorkTask.TitleMaxLength, MinimumLength = 1)] public string? Title { get; init; }
    [StringLength(WorkTask.DescriptionMaxLength)] public string? Description { get; init; }
    public int? TeamId { get; init; }
    public Priority? Priority { get; init; }
    public string? AssigneeId { get; init; }
    public DateOnly? StartDate { get; init; }
    public DateOnly? DueDate { get; init; }
    [Range(0, WorkTask.MaxEstimatedMinutes)] public int? EstimatedMinutes { get; init; }
    public List<string>? Labels { get; init; }
    public bool AllowSelfAssignment { get; init; }
}

public class UpdateTaskRequest
{
    [Required, StringLength(WorkTask.TitleMaxLength, MinimumLength = 1)] public string? Title { get; init; }
    [StringLength(WorkTask.DescriptionMaxLength)] public string? Description { get; init; }
    public int? TeamId { get; init; }
    [Required] public Priority? Priority { get; init; }
    public DateOnly? StartDate { get; init; }
    public DateOnly? DueDate { get; init; }
    [Range(0, WorkTask.MaxEstimatedMinutes)] public int? EstimatedMinutes { get; init; }
    public List<string>? Labels { get; init; }
    public bool AllowSelfAssignment { get; init; }
    [Required] public int? Version { get; init; }
}

public class TaskStatusRequest
{
    [Required] public WorkTaskStatus? Status { get; init; }
    [StringLength(TaskStatusHistory.NoteMaxLength)] public string? Note { get; init; }
    public bool Override { get; init; }
    [Required] public int? Version { get; init; }
}

public class TaskAssigneeRequest
{
    public string? AssigneeId { get; init; }
    [Required] public int? Version { get; init; }
}

public record TaskListQuery(
    int? TeamId = null,
    string? AssigneeId = null,
    WorkTaskStatus[]? Status = null,
    Priority[]? Priority = null,
    DateOnly? DueFrom = null,
    DateOnly? DueTo = null,
    string? Search = null,
    string? Sort = null,
    [property: Range(1, int.MaxValue)] int Page = 1,
    [property: Range(1, PagingExtensions.MaxPageSize)] int PageSize = PagingExtensions.DefaultPageSize) : IPaged;

public record MyTasksQuery(
    bool IncludeDone = false,
    [property: Range(1, int.MaxValue)] int Page = 1,
    [property: Range(1, PagingExtensions.MaxPageSize)] int PageSize = PagingExtensions.DefaultPageSize) : IPaged;

public record TaskResponse(
    int Id,
    string Key,
    int ProjectId,
    int? TeamId,
    string Title,
    string? Description,
    WorkTaskStatus Status,
    Priority Priority,
    UserSummary? Assignee,
    UserSummary Reporter,
    DateOnly? StartDate,
    DateOnly? DueDate,
    int? EstimatedMinutes,
    int LoggedMinutes,
    IReadOnlyList<string> Labels,
    bool AllowSelfAssignment,
    bool IsOverdue,
    DateTime? ResolvedAt,
    DateTime CreatedAt,
    DateTime UpdatedAt,
    int Version)
{
    /// <summary>Overdue: open and the due date's UTC end has passed (spec Edge Cases).</summary>
    public static bool ComputeOverdue(WorkTask t, DateOnly todayUtc) =>
        t.DueDate is { } due && due < todayUtc && TaskWorkflow.IsOpen(t.Status);

    public static TaskResponse From(WorkTask t, DateOnly todayUtc, int loggedMinutes) => new(
        t.Id, t.Key, t.ProjectId, t.TeamId, t.Title, t.Description, t.Status, t.Priority,
        UserSummary.From(t.Assignee), UserSummary.From(t.Reporter)!, t.StartDate, t.DueDate, t.EstimatedMinutes,
        loggedMinutes, t.Labels, t.AllowSelfAssignment, ComputeOverdue(t, todayUtc), t.ResolvedAt, t.CreatedAt, t.UpdatedAt, t.Version);
}

/// <summary>Status or assignment change (contract HistoryEntry).</summary>
public record HistoryEntryResponse(string Kind, string? OldValue, string? NewValue, string? Note, UserSummary ChangedBy, DateTime ChangedAt);

public record TaskPageQuery(
    [property: Range(1, int.MaxValue)] int Page = 1,
    [property: Range(1, PagingExtensions.MaxPageSize)] int PageSize = PagingExtensions.DefaultPageSize) : IPaged;
