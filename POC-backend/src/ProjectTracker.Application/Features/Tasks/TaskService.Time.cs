using Microsoft.EntityFrameworkCore;

namespace ProjectTracker.Application.Features.Tasks;

public sealed partial class TaskService
{
    /// <summary>Logged effort is always calculated from non-deleted time logs (data-model.md WorkTask.LoggedMinutes, FR-027).</summary>
    private partial async Task<Dictionary<int, int>> LoggedMinutesAsync(IReadOnlyCollection<int> taskIds, CancellationToken ct)
    {
        if (taskIds.Count == 0) return [];
        return await db.TimeLogs.Where(l => taskIds.Contains(l.TaskId) && !l.IsDeleted)
            .GroupBy(l => l.TaskId)
            .Select(g => new { TaskId = g.Key, Minutes = g.Sum(l => l.DurationMinutes) })
            .ToDictionaryAsync(x => x.TaskId, x => x.Minutes, ct);
    }
}
