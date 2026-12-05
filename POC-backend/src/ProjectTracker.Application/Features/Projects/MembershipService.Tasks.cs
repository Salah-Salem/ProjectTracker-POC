using Microsoft.EntityFrameworkCore;

namespace ProjectTracker.Application.Features.Projects;

public sealed partial class MembershipService
{
    public const string UnassignOpenTasks = "unassign";

    /// <summary>
    /// Spec US2 scenario 6: removing a member with open tasks is refused (409 listing them) unless
    /// <c>openTasks=unassign</c>, which unassigns them with history.
    /// </summary>
    private partial async Task<Error?> HandleOpenTasksAsync(int projectId, string userId, string? openTasks, CancellationToken ct)
    {
        var open = await db.Tasks
            .Where(t => t.ProjectId == projectId && t.AssigneeId == userId && !t.IsArchived && TaskWorkflow.OpenStatuses.Contains(t.Status))
            .OrderBy(t => t.Number)
            .ToListAsync(ct);
        if (open.Count == 0) return null;

        if (!string.Equals(openTasks, UnassignOpenTasks, StringComparison.OrdinalIgnoreCase))
            return Errors.Conflict($"The member has {open.Count} open task(s); reassign them or pass openTasks=unassign.",
                new Dictionary<string, object?> { ["openTasks"] = open.Select(t => new { t.Id, t.Key, t.Title }).ToList() });

        foreach (var task in open)
        {
            task.AssigneeId = null;
            db.TaskAssignmentHistory.Add(new TaskAssignmentHistory
            {
                TaskId = task.Id, OldAssigneeId = userId, NewAssigneeId = null,
                ChangedById = access.CallerId, ChangedAt = db.UtcNow, Kind = AssignmentKind.Unassigned,
            });
        }
        return null;
    }
}
