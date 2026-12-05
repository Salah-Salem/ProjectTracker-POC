using Microsoft.EntityFrameworkCore;

namespace ProjectTracker.Application.Features.Projects;

/// <summary>Project statistics; extended as teams (US2), tasks (US3) and time logs (US5) arrive.</summary>
public sealed partial class ProjectService
{
    private sealed record ProjectStats(TaskCounts TaskCounts, int TeamCount, int EstimatedMinutes, int LoggedMinutes);

    private async Task<ProjectStats> GetStatsAsync(int projectId, CancellationToken ct)
    {
        var teamCount = await db.Teams.CountAsync(t => t.ProjectId == projectId && !t.IsArchived, ct);
        var tasks = db.Tasks.Where(t => t.ProjectId == projectId && !t.IsArchived);

        var byStatus = await tasks.GroupBy(t => t.Status)
            .Select(g => new { Status = g.Key, Count = g.Count() })
            .ToDictionaryAsync(x => x.Status, x => x.Count, ct);
        int Count(params WorkTaskStatus[] statuses) => statuses.Sum(s => byStatus.GetValueOrDefault(s));

        var today = DateOnly.FromDateTime(db.UtcNow);
        var overdue = await tasks.CountAsync(t => t.DueDate < today && TaskWorkflow.OpenStatuses.Contains(t.Status), ct);
        var estimated = await tasks.SumAsync(t => t.EstimatedMinutes ?? 0, ct);

        var counts = new TaskCounts(
            New: Count(StatusGroups.NewStatuses),
            Active: Count(StatusGroups.ActiveStatuses),
            Blocked: Count(WorkTaskStatus.Blocked),
            Resolved: Count(WorkTaskStatus.Resolved),
            Closed: Count(WorkTaskStatus.Closed),
            Overdue: overdue);
        return new ProjectStats(counts, teamCount, estimated, await LoggedMinutesAsync(projectId, ct));
    }

    private Task<int> CountOpenTasksAsync(int projectId, CancellationToken ct) =>
        db.Tasks.CountAsync(t => t.ProjectId == projectId && !t.IsArchived && TaskWorkflow.OpenStatuses.Contains(t.Status), ct);

    /// <summary>Total logged minutes in the project (FR-027).</summary>
    private Task<int> LoggedMinutesAsync(int projectId, CancellationToken ct) =>
        db.TimeLogs.Where(l => !l.IsDeleted && l.Task!.ProjectId == projectId && !l.Task.IsArchived).SumAsync(l => l.DurationMinutes, ct);
}
