using Microsoft.EntityFrameworkCore;

namespace ProjectTracker.Application.Features.Teams;

public sealed partial class TeamService
{
    /// <summary>Open tasks and estimated minutes of the team's tasks per assignee; logged minutes from US5.</summary>
    private partial async Task<Dictionary<string, (int OpenTasks, int EstimatedMinutes, int LoggedMinutes)>> GetWorkloadAsync(
        Team team, IReadOnlyCollection<string> userIds, CancellationToken ct)
    {
        var rows = await db.Tasks
            .Where(t => t.TeamId == team.Id && !t.IsArchived && t.AssigneeId != null && userIds.Contains(t.AssigneeId)
                && TaskWorkflow.OpenStatuses.Contains(t.Status))
            .GroupBy(t => t.AssigneeId!)
            .Select(g => new { UserId = g.Key, Open = g.Count(), Estimated = g.Sum(t => t.EstimatedMinutes ?? 0) })
            .ToListAsync(ct);
        var logged = await LoggedMinutesByUserAsync(team, userIds, ct);

        return userIds.ToDictionary(id => id, id =>
        {
            var row = rows.FirstOrDefault(r => r.UserId == id);
            return (row?.Open ?? 0, row?.Estimated ?? 0, logged.GetValueOrDefault(id));
        });
    }

    /// <summary>Logged minutes on the team's tasks per user (FR-027).</summary>
    private Task<Dictionary<string, int>> LoggedMinutesByUserAsync(Team team, IReadOnlyCollection<string> userIds, CancellationToken ct) =>
        db.TimeLogs.Where(l => !l.IsDeleted && l.Task!.TeamId == team.Id && !l.Task.IsArchived && userIds.Contains(l.UserId))
            .GroupBy(l => l.UserId)
            .Select(g => new { UserId = g.Key, Minutes = g.Sum(l => l.DurationMinutes) })
            .ToDictionaryAsync(x => x.UserId, x => x.Minutes, ct);
}
