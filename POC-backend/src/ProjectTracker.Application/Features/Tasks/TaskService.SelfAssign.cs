using Microsoft.EntityFrameworkCore;

namespace ProjectTracker.Application.Features.Tasks;

/// <summary>Self-assignment (US4, FR-020, research R8).</summary>
public sealed partial class TaskService
{
    public async Task<Result<TaskResponse>> SelfAssignAsync(int taskId, CancellationToken ct)
    {
        var (task, ctx) = await LoadAsync(taskId, ct);
        if (task is null || ctx is not { CanSee: true }) return Errors.NotFound(Entity);
        if (!ctx.IsMember) return Errors.Forbidden("Only active project members can self-assign tasks.");
        if (ctx.Project.IsArchived) return Errors.Conflict("Archived projects are read-only.");

        // One conditional UPDATE: exactly one concurrent caller can win (research R8).
        var me = access.CallerId;
        var now = db.UtcNow;
        var won = await db.Tasks
            .Where(t => t.Id == taskId && t.AssigneeId == null && t.AllowSelfAssignment && !t.IsArchived
                && TaskWorkflow.OpenStatuses.Contains(t.Status))
            .ExecuteUpdateAsync(u => u
                .SetProperty(t => t.AssigneeId, me)
                .SetProperty(t => t.Version, t => t.Version + 1)
                .SetProperty(t => t.UpdatedAt, now), ct);
        if (won == 0) return Errors.Conflict("This task is no longer available for self-assignment.");

        await db.Entry(task).ReloadAsync(ct);
        db.TaskAssignmentHistory.Add(new TaskAssignmentHistory
        {
            TaskId = task.Id, NewAssigneeId = me, ChangedById = me, ChangedAt = now, Kind = AssignmentKind.SelfAssigned,
        });
        var leaderId = task.TeamId is { } teamId
            ? await db.Teams.Where(t => t.Id == teamId).Select(t => t.TeamLeaderId).FirstOrDefaultAsync(ct)
            : null;
        var actor = await db.Users.FirstAsync(u => u.Id == me, ct);
        notifications.Notify([task.ReporterId, leaderId], me, NotificationType.TaskSelfAssigned,
            $"{task.Key} picked up", $"{actor.DisplayName} self-assigned {task.Key} \"{task.Title}\".", NotificationEntities.Task, task.Id,
            NotificationData.ForTask(task).WithName(NotificationData.Actor, actor));
        audit.Record(me, "task.assignment_changed", Entity, task.Id, null, new { AssigneeId = me, Kind = nameof(AssignmentKind.SelfAssigned) });
        await db.SaveChangesAsync(ct);

        logger.LogInformation("Task {TaskId} self-assigned by {ActorId}", task.Id, me);
        return await ToResponseAsync(task, ct);
    }

    /// <summary>Unassigned, self-assignable, open tasks in the caller's active, non-archived projects.</summary>
    public async Task<PagedResult<TaskResponse>> AvailableAsync(TaskPageQuery query, CancellationToken ct)
    {
        var me = access.CallerId;
        var q = db.Tasks.AsNoTracking().Where(t => t.AssigneeId == null && t.AllowSelfAssignment && !t.IsArchived
            && TaskWorkflow.OpenStatuses.Contains(t.Status)
            && !t.Project!.IsArchived
            && db.ProjectMembers.Any(m => m.ProjectId == t.ProjectId && m.UserId == me && m.IsActive));
        var sorted = q.OrderByDescending(t => t.Priority).ThenBy(t => t.DueDate == null).ThenBy(t => t.DueDate).ThenBy(t => t.Id);
        return await ToPageAsync(sorted, query, ct);
    }
}
