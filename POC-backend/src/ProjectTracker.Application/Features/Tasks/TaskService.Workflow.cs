using Microsoft.EntityFrameworkCore;

namespace ProjectTracker.Application.Features.Tasks;

/// <summary>Status workflow and assignment (FR-019–FR-022).</summary>
public sealed partial class TaskService
{
    public async Task<Result<TaskResponse>> ChangeStatusAsync(int taskId, TaskStatusRequest request, CancellationToken ct)
    {
        var (task, ctx) = await LoadAsync(taskId, ct);
        if (task is null || ctx is not { CanSee: true }) return Errors.NotFound(Entity);
        if (!AccessService.CanChangeStatus(ctx, task, access.CallerId))
            return Errors.Forbidden("You can only change the status of tasks you are allowed to manage or that are assigned to you.");
        if (task.IsArchived || ctx.Project.IsArchived) return Errors.Conflict("Archived tasks are read-only.");
        if (db.ExpectVersion(task, request.Version!.Value) is { } stale) return stale;

        var from = task.Status;
        var to = request.Status!.Value;
        if (TaskWorkflow.Check(from, to, AccessService.CanOverrideStatus(ctx), request.Override) is { } error) return error;

        var overridden = request.Override && TaskWorkflow.IsOverride(from, to);
        var note = overridden
            ? (string.IsNullOrWhiteSpace(request.Note) ? TaskWorkflow.OverrideNote : $"{TaskWorkflow.OverrideNote}: {request.Note.Trim()}")
            : request.Note?.Trim();
        TaskWorkflow.Apply(task, to, db.UtcNow);
        db.TaskStatusHistory.Add(new TaskStatusHistory
        {
            TaskId = task.Id, OldStatus = from, NewStatus = to, ChangedById = access.CallerId, ChangedAt = db.UtcNow,
            Note = note is { Length: > TaskStatusHistory.NoteMaxLength } ? note[..TaskStatusHistory.NoteMaxLength] : note,
        });
        notifications.Notify([task.AssigneeId, task.ReporterId], access.CallerId, NotificationType.TaskStatusChanged,
            $"{task.Key} is {to}", $"{task.Key} \"{task.Title}\" moved from {from} to {to}.", NotificationEntities.Task, task.Id,
            new(NotificationData.ForTask(task)) { [NotificationData.From] = from.ToString(), [NotificationData.To] = to.ToString() });

        if (await db.TrySaveAsync(ct) is { } saveError) return saveError;
        logger.LogInformation("Task {TaskId} status {From} -> {To} by {ActorId} (override: {Override})", task.Id, from, to, access.CallerId, overridden);
        return await ToResponseAsync(task, ct);
    }

    public async Task<Result<TaskResponse>> AssignAsync(int taskId, TaskAssigneeRequest request, CancellationToken ct)
    {
        var (task, ctx) = await LoadAsync(taskId, ct);
        if (task is null || ctx is not { CanSee: true }) return Errors.NotFound(Entity);
        if (!AccessService.CanEditTask(ctx, task)) return Errors.Forbidden("You cannot assign this task.");
        if (task.IsArchived || ctx.Project.IsArchived) return Errors.Conflict("Archived tasks are read-only.");
        if (db.ExpectVersion(task, request.Version!.Value) is { } stale) return stale;

        var assigneeId = string.IsNullOrWhiteSpace(request.AssigneeId) ? null : request.AssigneeId;
        if (assigneeId == task.AssigneeId) return await ToResponseAsync(task, ct);
        if (await CheckAssigneeAsync(ctx, task, assigneeId, ct) is { } error) return error;

        await ApplyAssignmentAsync(task, ctx.Project, assigneeId, null, ct);
        if (await db.TrySaveAsync(ct) is { } saveError) return saveError;
        return await ToResponseAsync(task, ct);
    }

    private async Task<Error?> CheckAssigneeAsync(ProjectContext ctx, WorkTask task, string? assigneeId, CancellationToken ct)
    {
        var isActiveMember = assigneeId is not null && await db.ProjectMembers.AnyAsync(m =>
            m.ProjectId == task.ProjectId && m.UserId == assigneeId && m.IsActive && m.User!.IsActive, ct);
        // Admins and the PM may pick any active user: a non-member joins the project in the same save.
        // Team Leaders can't add project members (FR-014), so they stay limited to their team.
        if (!isActiveMember && assigneeId is not null && ctx.CanManage && AccessService.CanEditTask(ctx, task))
            isActiveMember = (await membership.EnsureMemberAsync(ctx.Project, assigneeId, ct)).IsSuccess;
        var inTaskTeam = assigneeId is not null && task.TeamId is { } teamId &&
            await db.TeamMembers.AnyAsync(m => m.TeamId == teamId && m.UserId == assigneeId && m.IsActive, ct);
        return AccessService.CanAssign(ctx, task, assigneeId, isActiveMember, inTaskTeam);
    }

    /// <summary>Sets the assignee, records history, notifies in-app and queues the essential emails.</summary>
    private async Task ApplyAssignmentAsync(WorkTask task, Project project, string? newAssigneeId, AssignmentKind? kind, CancellationToken ct)
    {
        var oldAssigneeId = task.AssigneeId;
        var resolvedKind = kind ?? (newAssigneeId is null ? AssignmentKind.Unassigned
            : oldAssigneeId is null ? AssignmentKind.Assigned : AssignmentKind.Reassigned);

        task.AssigneeId = newAssigneeId;
        task.Assignee = null;
        db.TaskAssignmentHistory.Add(new TaskAssignmentHistory
        {
            TaskId = task.Id, OldAssigneeId = oldAssigneeId, NewAssigneeId = newAssigneeId,
            ChangedById = access.CallerId, ChangedAt = db.UtcNow, Kind = resolvedKind,
        });
        audit.Record(access.CallerId, "task.assignment_changed", Entity, task.Id,
            new { AssigneeId = oldAssigneeId }, new { AssigneeId = newAssigneeId, Kind = resolvedKind.ToString() });
        logger.LogInformation("Task {TaskId} {Kind}: {OldAssigneeId} -> {NewAssigneeId} by {ActorId}",
            task.Id, resolvedKind, oldAssigneeId, newAssigneeId, access.CallerId);

        if (oldAssigneeId is not null)
            notifications.Notify(oldAssigneeId, access.CallerId, NotificationType.TaskUnassigned,
                $"{task.Key} unassigned", $"You are no longer assigned to {task.Key} \"{task.Title}\".", NotificationEntities.Task, task.Id,
                NotificationData.ForTask(task));

        if (newAssigneeId is null || resolvedKind == AssignmentKind.SelfAssigned) return;

        var reassigned = resolvedKind == AssignmentKind.Reassigned;
        notifications.Notify(newAssigneeId, access.CallerId, reassigned ? NotificationType.TaskReassigned : NotificationType.TaskAssigned,
            $"{task.Key} assigned to you", $"You were assigned {task.Key} \"{task.Title}\" in {project.Name}.", NotificationEntities.Task, task.Id,
            new(NotificationData.ForTask(task)) { [NotificationData.ProjectName] = project.Name });

        var assignee = await db.Users.FirstAsync(u => u.Id == newAssigneeId, ct);
        if (assignee.Id == access.CallerId) return;
        var actor = await db.Users.FirstOrDefaultAsync(u => u.Id == access.CallerId, ct);
        // Priority and due date are raw (enum name, ISO date): the email renderer translates and formats them.
        await outbox.EnqueueAsync(
            reassigned ? EmailCategory.TaskReassignment : EmailCategory.TaskAssignment, assignee,
            reassigned ? EmailTemplateKeys.TaskReassignment : EmailTemplateKeys.TaskAssignment,
            new Dictionary<string, string>
            {
                ["projectName"] = project.Name,
                ["taskKey"] = task.Key,
                ["taskTitle"] = task.Title,
                ["priority"] = task.Priority.ToString(),
                ["dueDate"] = NotificationData.IsoDate(task.DueDate),
                ["link"] = outbox.AppLink($"tasks/{task.Id}"),
            }.WithName("actor", actor, "Someone"), ct);
    }
}
