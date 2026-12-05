using static ProjectTracker.Domain.Enums.WorkTaskStatus;

namespace ProjectTracker.Domain.Specifications;

/// <summary>Task status transitions (data-model.md, FR-021).</summary>
public static class TaskWorkflow
{
    public const string OverrideNote = "override";

    private static readonly Dictionary<WorkTaskStatus, WorkTaskStatus[]> Allowed = new()
    {
        [New] = [ToDo, InProgress, Blocked],
        [ToDo] = [InProgress, Blocked],
        [InProgress] = [ToDo, InReview, Blocked, Resolved],
        [InReview] = [InProgress, Blocked, Resolved],
        [Blocked] = [ToDo, InProgress],
        [Resolved] = [Closed, Reopened],
        [Closed] = [Reopened],
        [Reopened] = [ToDo, InProgress, Blocked, Resolved],
    };

    /// <summary>"Open" statuses: everything except Resolved and Closed.</summary>
    public static readonly WorkTaskStatus[] OpenStatuses = [New, ToDo, InProgress, InReview, Blocked, Reopened];

    public static bool IsOpen(WorkTaskStatus status) => status is not (Resolved or Closed);

    /// <summary>Null when <paramref name="from"/> → <paramref name="to"/> is allowed for the caller.</summary>
    public static Error? Check(WorkTaskStatus from, WorkTaskStatus to, bool canOverride, bool @override)
    {
        if (from == to) return Errors.Validation("status", $"The task is already {to}.");
        if (Allowed[from].Contains(to)) return null;
        if (@override)
        {
            if (!canOverride) return Errors.Forbidden("Only an Admin or the project's manager can override the workflow.");
            if (to == Closed) return null;
        }
        return Errors.Conflict($"A task cannot move from {from} to {to}.");
    }

    /// <summary>True when the transition needs the override (not in the table).</summary>
    public static bool IsOverride(WorkTaskStatus from, WorkTaskStatus to) => !Allowed[from].Contains(to);

    /// <summary>Sets the status and maintains ResolvedAt.</summary>
    public static void Apply(WorkTask task, WorkTaskStatus to, DateTime now)
    {
        task.Status = to;
        if (to == Resolved) task.ResolvedAt = now;
        else if (to == Reopened) task.ResolvedAt = null;
    }
}
