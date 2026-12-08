using Microsoft.EntityFrameworkCore;

namespace ProjectTracker.Application.Features.TimeTracking;

/// <summary>Time logs (US5, FR-026–FR-029).</summary>
public sealed class TimeLogService(IAppDbContext db, AccessService access, AuditService audit, ILogger<TimeLogService> logger)
{
    private const string Entity = "TimeLog";

    public async Task<Result<TimeLogResponse>> CreateAsync(int taskId, TimeLogRequest request, CancellationToken ct)
    {
        var task = await db.Tasks.AsNoTracking().FirstOrDefaultAsync(t => t.Id == taskId, ct);
        var ctx = task is null ? null : await access.GetProjectContextAsync(task.ProjectId, ct);
        if (task is null || ctx is not { CanSee: true }) return Errors.NotFound("Task");
        if (task.IsArchived || ctx.Project.IsArchived) return Errors.Conflict("Archived tasks are read-only.");

        if (TimeLogRules.Validate(request.WorkDate!.Value, request.DurationMinutes!.Value, TimeLogRules.Today(db.UtcNow)) is { } invalid)
            return invalid;

        var log = new TimeLog
        {
            TaskId = taskId, UserId = access.CallerId, WorkDate = request.WorkDate.Value,
            DurationMinutes = request.DurationMinutes.Value, Description = request.Description?.Trim(),
        };
        db.TimeLogs.Add(log);
        await db.SaveChangesAsync(ct);
        logger.LogInformation("User {UserId} logged {Minutes} min on task {TaskId}", log.UserId, log.DurationMinutes, taskId);
        return await ToResponseAsync(log, ct);
    }

    /// <summary>Entries on one task: all for Admin/PM/the task's Team Leader, otherwise the caller's own.</summary>
    public async Task<Result<IReadOnlyList<TimeLogResponse>>> ListForTaskAsync(int taskId, CancellationToken ct)
    {
        var task = await db.Tasks.AsNoTracking().FirstOrDefaultAsync(t => t.Id == taskId, ct);
        var ctx = task is null ? null : await access.GetProjectContextAsync(task.ProjectId, ct);
        if (task is null || ctx is not { CanSee: true }) return Errors.NotFound("Task");

        var q = db.TimeLogs.AsNoTracking().Where(l => l.TaskId == taskId && !l.IsDeleted);
        if (!AccessService.CanEditTask(ctx, task)) { var me = access.CallerId; q = q.Where(l => l.UserId == me); }
        var logs = await q.Include(l => l.Task).Include(l => l.User).OrderBy(l => l.WorkDate).ThenBy(l => l.Id).ToListAsync(ct);
        return logs.Select(TimeLogResponse.From).ToList();
    }

    /// <summary>Own entries by default; userId/projectId filters search within the caller's scope (FR-029).</summary>
    public async Task<TimeLogPage> ListAsync(TimeLogQuery query, CancellationToken ct)
    {
        var q = ScopedTimeLogs();
        if (query.UserId is null && query.ProjectId is null) { var me = access.CallerId; q = q.Where(l => l.UserId == me); }
        if (query.UserId is { } userId) q = q.Where(l => l.UserId == userId);
        if (query.ProjectId is { } projectId) q = q.Where(l => l.Task!.ProjectId == projectId);
        if (query.From is { } from) q = q.Where(l => l.WorkDate >= from);
        if (query.To is { } to) q = q.Where(l => l.WorkDate <= to);

        var total = await q.SumAsync(l => l.DurationMinutes, ct);
        var page = await q.Include(l => l.Task).Include(l => l.User)
            .OrderByDescending(l => l.WorkDate).ThenByDescending(l => l.Id)
            .ToPageAsync(query, ct);
        return new TimeLogPage(page.Items.Select(TimeLogResponse.From).ToList(), page.Page, page.PageSize, page.TotalCount, total);
    }

    public async Task<Result<TimeLogResponse>> UpdateAsync(int id, TimeLogRequest request, CancellationToken ct)
    {
        var (log, error) = await LoadModifiableAsync(id, ct);
        if (error is not null) return error;

        if (TimeLogRules.Validate(request.WorkDate!.Value, request.DurationMinutes!.Value, TimeLogRules.Today(db.UtcNow)) is { } invalid)
            return invalid;

        var old = new { log!.WorkDate, log.DurationMinutes, log.Description };
        log.WorkDate = request.WorkDate.Value;
        log.DurationMinutes = request.DurationMinutes.Value;
        log.Description = request.Description?.Trim();
        audit.Record(access.CallerId, "timelog.updated", Entity, log.Id, old, new { log.WorkDate, log.DurationMinutes, log.Description });
        logger.LogInformation("Time log {TimeLogId} updated by {ActorId}", log.Id, access.CallerId);
        await db.SaveChangesAsync(ct);
        return await ToResponseAsync(log, ct);
    }

    public async Task<Result> DeleteAsync(int id, CancellationToken ct)
    {
        var (log, error) = await LoadModifiableAsync(id, ct);
        if (error is not null) return error;

        log!.IsDeleted = true;
        audit.Record(access.CallerId, "timelog.deleted", Entity, log.Id, new { log.UserId, log.TaskId, log.WorkDate, log.DurationMinutes });
        logger.LogInformation("Time log {TimeLogId} deleted by {ActorId}", log.Id, access.CallerId);
        await db.SaveChangesAsync(ct);
        return Result.Ok();
    }

    /// <summary>Project totals by user and by task: Admin/PM see all, a Team Leader only their teams' tasks.</summary>
    public async Task<Result<TimeSummaryResponse>> SummaryAsync(int projectId, TimeSummaryQuery query, CancellationToken ct)
    {
        var ctx = await access.GetProjectContextAsync(projectId, ct);
        if (ctx is not { CanSee: true }) return Errors.NotFound("Project");
        if (!ctx.CanManage && ctx.LedTeamIds.Count == 0)
            return Errors.Forbidden("Only an Admin, the project's manager or a Team Leader can view the project's time summary.");

        var q = db.TimeLogs.AsNoTracking().Where(l => !l.IsDeleted && l.Task!.ProjectId == projectId);
        if (!ctx.CanManage) { var teams = ctx.LedTeamIds.ToList(); q = q.Where(l => l.Task!.TeamId != null && teams.Contains(l.Task.TeamId.Value)); }
        if (query.From is { } from) q = q.Where(l => l.WorkDate >= from);
        if (query.To is { } to) q = q.Where(l => l.WorkDate <= to);

        var byUser = await q.GroupBy(l => new { l.UserId, l.User!.DisplayName, l.User.Email, l.User.FirstName, l.User.LastName, HasPhoto = l.User.PhotoFileName != null })
            .Select(g => new { g.Key.UserId, g.Key.DisplayName, g.Key.Email, g.Key.FirstName, g.Key.LastName, g.Key.HasPhoto, Minutes = g.Sum(l => l.DurationMinutes) })
            .ToListAsync(ct);
        var byTask = await q.GroupBy(l => new { l.TaskId, l.Task!.Key, l.Task.EstimatedMinutes })
            .Select(g => new { g.Key.TaskId, g.Key.Key, g.Key.EstimatedMinutes, Minutes = g.Sum(l => l.DurationMinutes) })
            .ToListAsync(ct);

        return new TimeSummaryResponse(
            byUser.Sum(u => u.Minutes),
            byUser.OrderByDescending(u => u.Minutes).Select(u => new UserMinutes(new UserSummary(u.UserId, u.DisplayName, u.Email!, u.FirstName, u.LastName, u.HasPhoto), u.Minutes)).ToList(),
            byTask.OrderBy(t => t.TaskId).Select(t => new TaskMinutes(t.TaskId, t.Key, t.EstimatedMinutes, t.Minutes)).ToList());
    }

    /// <summary>
    /// Non-deleted logs the caller may see: Admin all; otherwise own entries, entries on projects
    /// they manage as PM, and entries on tasks of teams they lead (data-model.md Derived rules).
    /// </summary>
    private IQueryable<TimeLog> ScopedTimeLogs()
    {
        var q = db.TimeLogs.AsNoTracking().Where(l => !l.IsDeleted);
        if (access.IsAdmin) return q;

        var me = access.CallerId;
        var isPm = access.CallerRole == SystemRole.ProjectManager;
        var isLeader = access.CallerRole == SystemRole.TeamLeader;
        return q.Where(l => l.UserId == me
            || (isPm && l.Task!.Project!.ProjectManagerId == me)
            || (isLeader && l.Task!.TeamId != null && db.Teams.Any(t => t.Id == l.Task.TeamId && t.TeamLeaderId == me && !t.IsArchived)));
    }

    private async Task<(TimeLog? Log, Error? Error)> LoadModifiableAsync(int id, CancellationToken ct)
    {
        var log = await db.TimeLogs.Include(l => l.Task).FirstOrDefaultAsync(l => l.Id == id && !l.IsDeleted, ct);
        if (log is null) return (null, Errors.NotFound(Entity));
        if (!access.IsAdmin && log.UserId != access.CallerId)
        {
            // Hide entries outside the caller's scope; refuse those they can see but not change.
            var visible = await ScopedTimeLogs().AnyAsync(l => l.Id == id, ct)
                || await access.GetProjectContextAsync(log.Task!.ProjectId, ct) is { CanSee: true };
            return (null, visible ? Errors.Forbidden("You can only change your own time logs.") : Errors.NotFound(Entity));
        }
        if (!TimeLogRules.CanModify(log, access.CallerId, access.IsAdmin, db.UtcNow))
            return (null, Errors.Forbidden("Time logs can be corrected by their owner within 7 days; ask an Admin for older entries."));
        return (log, null);
    }

    private async Task<TimeLogResponse> ToResponseAsync(TimeLog log, CancellationToken ct)
    {
        await db.Entry(log).Reference(l => l.Task).LoadAsync(ct);
        await db.Entry(log).Reference(l => l.User).LoadAsync(ct);
        return TimeLogResponse.From(log);
    }
}
