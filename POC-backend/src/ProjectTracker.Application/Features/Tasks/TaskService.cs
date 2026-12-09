using Microsoft.EntityFrameworkCore;

namespace ProjectTracker.Application.Features.Tasks;

/// <summary>Tasks (US3, FR-017–FR-024). Status and assignment live in TaskService.Workflow.cs.</summary>
public sealed partial class TaskService(
    IAppDbContext db,
    AccessService access,
    MembershipService membership,
    INotificationPublisher notifications,
    IEmailOutbox outbox,
    AuditService audit,
    ILogger<TaskService> logger)
{
    private const string Entity = "Task";
    private const int KeyRetries = 3;

    private DateOnly TodayUtc => DateOnly.FromDateTime(db.UtcNow);

    public async Task<Result<TaskResponse>> CreateAsync(int projectId, CreateTaskRequest request, CancellationToken ct)
    {
        var ctx = await access.GetProjectContextAsync(projectId, ct);
        if (ctx is not { CanSee: true }) return Errors.NotFound("Project");
        if (!AccessService.CanCreateTask(ctx, request.TeamId))
            return Errors.Forbidden("Only an Admin, the project's manager or a Team Leader (in their own team) can create tasks.");
        var project = ctx.Project;
        if (project.IsArchived) return Errors.Conflict("Archived projects are read-only.");
        if (await ValidateFieldsAsync(projectId, request.TeamId, request.StartDate, request.DueDate, request.Labels, ct) is { } invalid)
            return invalid;

        var task = new WorkTask
        {
            ProjectId = projectId,
            TeamId = request.TeamId,
            Key = "",
            Title = request.Title!.Trim(),
            Description = request.Description,
            Priority = request.Priority ?? Priority.Medium,
            ReporterId = access.CallerId,
            StartDate = request.StartDate,
            DueDate = request.DueDate,
            EstimatedMinutes = request.EstimatedMinutes,
            Labels = NormalizeLabels(request.Labels),
            AllowSelfAssignment = request.AllowSelfAssignment,
        };
        if (request.AssigneeId is not null && await CheckAssigneeAsync(ctx, task, request.AssigneeId, ct) is { } assignError)
            return assignError;

        db.Tasks.Add(task);
        db.TaskStatusHistory.Add(new TaskStatusHistory { Task = task, NewStatus = WorkTaskStatus.New, ChangedById = access.CallerId, ChangedAt = db.UtcNow });
        if (await SaveWithNextKeyAsync(project, task, ct) is { } saveError) return saveError;

        if (request.AssigneeId is not null) await ApplyAssignmentAsync(task, project, request.AssigneeId, null, ct);
        audit.Record(access.CallerId, "task.created", Entity, task.Id, newValues: new { task.Key, task.Title, task.TeamId, task.AssigneeId });
        await db.SaveChangesAsync(ct);
        logger.LogInformation("Task {TaskId} ({Key}) created by {ActorId}", task.Id, task.Key, access.CallerId);
        return await ToResponseAsync(task, ct);
    }

    public async Task<Result<TaskResponse>> GetAsync(int taskId, CancellationToken ct)
    {
        var (task, ctx) = await LoadAsync(taskId, ct);
        if (task is null || ctx is not { CanSee: true }) return Errors.NotFound(Entity);
        return await ToResponseAsync(task, ct);
    }

    public async Task<Result<TaskResponse>> UpdateAsync(int taskId, UpdateTaskRequest request, CancellationToken ct)
    {
        var (task, ctx) = await LoadAsync(taskId, ct);
        if (task is null || ctx is not { CanSee: true }) return Errors.NotFound(Entity);
        if (!AccessService.CanEditTask(ctx, task)) return Errors.Forbidden("Only an Admin, the project's manager or the task's Team Leader can edit it.");
        if (task.IsArchived || ctx.Project.IsArchived) return Errors.Conflict("Archived tasks are read-only.");
        if (db.ExpectVersion(task, request.Version!.Value) is { } stale) return stale;
        if (request.TeamId != task.TeamId && !AccessService.CanCreateTask(ctx, request.TeamId))
            return Errors.Forbidden("Team Leaders can only move tasks between their own teams.");
        if (await ValidateFieldsAsync(task.ProjectId, request.TeamId, request.StartDate, request.DueDate, request.Labels, ct, existing: task) is { } invalid)
            return invalid;

        var oldDue = task.DueDate;
        task.Title = request.Title!.Trim();
        task.Description = request.Description;
        task.TeamId = request.TeamId;
        task.Priority = request.Priority!.Value;
        task.StartDate = request.StartDate;
        task.DueDate = request.DueDate;
        task.EstimatedMinutes = request.EstimatedMinutes;
        task.Labels = NormalizeLabels(request.Labels);
        task.AllowSelfAssignment = request.AllowSelfAssignment;

        if (oldDue != task.DueDate)
            notifications.Notify(task.AssigneeId, access.CallerId, NotificationType.TaskDueDateChanged,
                $"{task.Key} due date changed", $"The due date of {task.Key} changed from {oldDue?.ToString("yyyy-MM-dd") ?? "none"} to {task.DueDate?.ToString("yyyy-MM-dd") ?? "none"}.",
                NotificationEntities.Task, task.Id,
                new(NotificationData.ForTask(task)) { [NotificationData.From] = NotificationData.IsoDate(oldDue), [NotificationData.To] = NotificationData.IsoDate(task.DueDate) });
        audit.Record(access.CallerId, "task.updated", Entity, task.Id, new { DueDate = oldDue }, new { task.Title, task.TeamId, task.DueDate });

        if (await db.TrySaveAsync(ct) is { } saveError) return saveError;
        return await ToResponseAsync(task, ct);
    }

    public async Task<Result> ArchiveAsync(int taskId, CancellationToken ct)
    {
        var (task, ctx) = await LoadAsync(taskId, ct);
        if (task is null || ctx is not { CanSee: true }) return Errors.NotFound(Entity);
        if (!AccessService.CanEditTask(ctx, task)) return Errors.Forbidden("Only an Admin, the project's manager or the task's Team Leader can archive it.");
        if (task.IsArchived) return Result.Ok();

        task.IsArchived = true;
        audit.Record(access.CallerId, "task.archived", Entity, task.Id);
        logger.LogInformation("Task {TaskId} archived by {ActorId}", task.Id, access.CallerId);
        await db.SaveChangesAsync(ct);
        return Result.Ok();
    }

    public async Task<Result<PagedResult<TaskResponse>>> ListAsync(int projectId, TaskListQuery query, CancellationToken ct)
    {
        var ctx = await access.GetProjectContextAsync(projectId, ct);
        if (ctx is not { CanSee: true }) return Errors.NotFound("Project");

        var q = db.Tasks.AsNoTracking().Where(t => t.ProjectId == projectId && !t.IsArchived);
        if (query.TeamId is { } teamId) q = q.Where(t => t.TeamId == teamId);
        switch (query.AssigneeId)
        {
            case null or "": break;
            case "none": q = q.Where(t => t.AssigneeId == null); break;
            case "me": var me = access.CallerId; q = q.Where(t => t.AssigneeId == me); break;
            default: var who = query.AssigneeId; q = q.Where(t => t.AssigneeId == who); break;
        }
        if (query.Status is { Length: > 0 } statuses) q = q.Where(t => statuses.Contains(t.Status));
        if (query.Priority is { Length: > 0 } priorities) q = q.Where(t => priorities.Contains(t.Priority));
        if (query.DueFrom is { } from) q = q.Where(t => t.DueDate >= from);
        if (query.DueTo is { } to) q = q.Where(t => t.DueDate <= to);
        if (!string.IsNullOrWhiteSpace(query.Search))
        {
            var term = query.Search.Trim();
            var lower = term.ToLowerInvariant();
            var upper = term.ToUpperInvariant();
            q = q.Where(t => t.Title.ToLower().Contains(lower) || t.Key == upper);
        }

        var sorted = ApplySort(q, query.Sort);
        if (sorted is null)
            return Errors.Validation("sort", "Sort must be one of key, dueDate, priority, createdAt, status, optionally prefixed with '-'.");
        return await ToPageAsync(sorted, query, ct);
    }

    public async Task<PagedResult<TaskResponse>> MineAsync(MyTasksQuery query, CancellationToken ct)
    {
        var me = access.CallerId;
        var q = db.Tasks.AsNoTracking().Where(t => t.AssigneeId == me && !t.IsArchived && !t.Project!.IsArchived);
        if (!query.IncludeDone) q = q.Where(t => TaskWorkflow.OpenStatuses.Contains(t.Status));
        var sorted = q.OrderBy(t => t.DueDate == null).ThenBy(t => t.DueDate).ThenBy(t => t.Id);
        return await ToPageAsync(sorted, query, ct);
    }

    public async Task<Result<IReadOnlyList<HistoryEntryResponse>>> HistoryAsync(int taskId, CancellationToken ct)
    {
        var (task, ctx) = await LoadAsync(taskId, ct);
        if (task is null || ctx is not { CanSee: true }) return Errors.NotFound(Entity);

        var statuses = await db.TaskStatusHistory.AsNoTracking().Where(h => h.TaskId == taskId).Include(h => h.ChangedBy).ToListAsync(ct);
        var assignments = await db.TaskAssignmentHistory.AsNoTracking().Where(h => h.TaskId == taskId)
            .Include(h => h.ChangedBy).Include(h => h.OldAssignee).Include(h => h.NewAssignee).ToListAsync(ct);

        var entries = statuses
            .Select(h => (h.ChangedAt, Order: 0, h.Id, Entry: new HistoryEntryResponse("Status", h.OldStatus?.ToString(), h.NewStatus.ToString(),
                h.Note, UserSummary.From(h.ChangedBy)!, h.ChangedAt)))
            .Concat(assignments.Select(h => (h.ChangedAt, Order: 1, h.Id, Entry: new HistoryEntryResponse("Assignment",
                h.OldAssignee?.DisplayName, h.NewAssignee?.DisplayName, h.Kind.ToString(), UserSummary.From(h.ChangedBy)!, h.ChangedAt))))
            .OrderBy(e => e.ChangedAt).ThenBy(e => e.Order).ThenBy(e => e.Id)
            .Select(e => e.Entry)
            .ToList();
        return entries;
    }

    /// <summary>Logged minutes per task (filled by US5).</summary>
    private partial Task<Dictionary<int, int>> LoggedMinutesAsync(IReadOnlyCollection<int> taskIds, CancellationToken ct);

    private static IOrderedQueryable<WorkTask>? ApplySort(IQueryable<WorkTask> q, string? sort) => (sort ?? "key") switch
    {
        "key" => q.OrderBy(t => t.Number),
        "-key" => q.OrderByDescending(t => t.Number),
        "dueDate" => q.OrderBy(t => t.DueDate == null).ThenBy(t => t.DueDate).ThenBy(t => t.Number),
        "-dueDate" => q.OrderBy(t => t.DueDate == null).ThenByDescending(t => t.DueDate).ThenBy(t => t.Number),
        "priority" => q.OrderBy(t => t.Priority).ThenBy(t => t.Number),
        "-priority" => q.OrderByDescending(t => t.Priority).ThenBy(t => t.Number),
        "createdAt" => q.OrderBy(t => t.CreatedAt).ThenBy(t => t.Number),
        "-createdAt" => q.OrderByDescending(t => t.CreatedAt).ThenByDescending(t => t.Number),
        "status" => q.OrderBy(t => t.Status).ThenBy(t => t.Number),
        "-status" => q.OrderByDescending(t => t.Status).ThenBy(t => t.Number),
        _ => null,
    };

    private async Task<PagedResult<TaskResponse>> ToPageAsync(IQueryable<WorkTask> sorted, IPaged paging, CancellationToken ct)
    {
        var page = await sorted.Include(t => t.Assignee).Include(t => t.Reporter).ToPageAsync(paging, ct);
        var logged = await LoggedMinutesAsync(page.Items.Select(t => t.Id).ToList(), ct);
        var today = TodayUtc;
        return page.Map(t => TaskResponse.From(t, today, logged.GetValueOrDefault(t.Id)));
    }

    private async Task<TaskResponse> ToResponseAsync(WorkTask task, CancellationToken ct)
    {
        await db.Entry(task).Reference(t => t.Assignee).LoadAsync(ct);
        await db.Entry(task).Reference(t => t.Reporter).LoadAsync(ct);
        var logged = await LoggedMinutesAsync([task.Id], ct);
        return TaskResponse.From(task, TodayUtc, logged.GetValueOrDefault(task.Id));
    }

    private async Task<(WorkTask? Task, ProjectContext? Ctx)> LoadAsync(int taskId, CancellationToken ct)
    {
        var task = await db.Tasks.FirstOrDefaultAsync(t => t.Id == taskId, ct);
        if (task is null) return (null, null);
        return (task, await access.GetProjectContextAsync(task.ProjectId, ct));
    }

    /// <summary>Allocates {ProjectKey}-{Number} from Project.NextTaskNumber and saves, retrying on a concurrent allocation (research R8).</summary>
    private async Task<Error?> SaveWithNextKeyAsync(Project project, WorkTask task, CancellationToken ct)
    {
        for (var attempt = 1; ; attempt++)
        {
            task.Number = project.NextTaskNumber;
            task.Key = $"{project.Key}-{task.Number}";
            project.NextTaskNumber++;
            try
            {
                await db.SaveChangesAsync(ct);
                return null;
            }
            catch (DbUpdateException) when (attempt < KeyRetries)
            {
                // Another request took this number: reload the counter and try the next one.
                await db.Entry(project).ReloadAsync(ct);
            }
            catch (DbUpdateException)
            {
                return Errors.Conflict("The task could not be created because of concurrent changes; please retry.");
            }
        }
    }

    /// <param name="existing">The task being edited (null on create). A start or due date that is set or changed must be
    /// today (UTC) or later; an unchanged date is kept even if it has passed. Filters may still query past dates.</param>
    private async Task<Error?> ValidateFieldsAsync(int projectId, int? teamId, DateOnly? start, DateOnly? due, List<string>? labels, CancellationToken ct,
        WorkTask? existing = null)
    {
        var errors = new Dictionary<string, string[]>();
        var today = TodayUtc;
        if (start < today && start != existing?.StartDate) errors["startDate"] = ["The start date cannot be in the past."];
        if (due < today && due != existing?.DueDate) errors["dueDate"] = ["The due date cannot be in the past."];
        if (!errors.ContainsKey("dueDate") && start is { } s && due is { } d && d < s) errors["dueDate"] = ["The due date cannot be before the start date."];
        if (labels is not null)
        {
            if (labels.Count > WorkTask.MaxLabels) errors["labels"] = [$"At most {WorkTask.MaxLabels} labels are allowed."];
            else if (labels.Any(l => string.IsNullOrWhiteSpace(l) || l.Trim().Length > WorkTask.LabelMaxLength))
                errors["labels"] = [$"Each label must be 1–{WorkTask.LabelMaxLength} characters."];
        }
        if (teamId is { } id && !await db.Teams.AnyAsync(t => t.Id == id && t.ProjectId == projectId && !t.IsArchived, ct))
            errors["teamId"] = ["The team must be an active team of this project."];
        return errors.Count == 0 ? null : Errors.Validation(errors);
    }

    private static List<string> NormalizeLabels(List<string>? labels) =>
        labels?.Select(l => l.Trim()).Distinct(StringComparer.OrdinalIgnoreCase).ToList() ?? [];
}
