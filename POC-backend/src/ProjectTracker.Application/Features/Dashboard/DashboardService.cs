using Microsoft.EntityFrameworkCore;

namespace ProjectTracker.Application.Features.Dashboard;

/// <summary>
/// Role-scoped dashboard (US8, FR-035, research R14). Every metric starts from the same scoped
/// queries — Admin: system; PM: projects they manage; Team Leader: their teams' tasks and their own;
/// Member: their own tasks and time — then applies the same filters and aggregates in SQL.
/// </summary>
public sealed class DashboardService(IAppDbContext db, AccessService access)
{
    private const int DefaultRangeDays = 30;
    private const int MaxRangeDays = 366;
    private const int UpcomingDays = 7;
    private const int UpcomingLimit = 10;

    private sealed record Scope(string Name, IQueryable<Project> Projects, IQueryable<WorkTask> Tasks, IQueryable<TimeLog> Logs,
        DateOnly From, DateOnly To, DateOnly Today);

    public async Task<Result<DashboardSummaryResponse>> SummaryAsync(DashboardQuery query, CancellationToken ct)
    {
        if (Build(query) is not { } s) return RangeError();
        var me = access.CallerId;

        var projectsByStatus = await s.Projects.GroupBy(p => p.Status).Select(g => new { g.Key, Count = g.Count() }).ToDictionaryAsync(x => x.Key, x => x.Count, ct);
        var tasksByStatus = await s.Tasks.GroupBy(t => t.Status).Select(g => new { g.Key, Count = g.Count() }).ToDictionaryAsync(x => x.Key, x => x.Count, ct);
        int Tasks(params WorkTaskStatus[] statuses) => statuses.Sum(st => tasksByStatus.GetValueOrDefault(st));

        var overdue = await Overdue(s).CountAsync(ct);
        var assignedToMe = await s.Tasks.CountAsync(t => t.AssigneeId == me && TaskWorkflow.OpenStatuses.Contains(t.Status), ct);
        var logged = await InRange(s.Logs, s).SumAsync(l => l.DurationMinutes, ct);

        IReadOnlyList<TaskResponse> upcoming = [];
        if (s.Name == "Personal")
        {
            var until = s.Today.AddDays(UpcomingDays);
            var tasks = await s.Tasks
                .Where(t => t.DueDate >= s.Today && t.DueDate <= until && TaskWorkflow.OpenStatuses.Contains(t.Status))
                .OrderBy(t => t.DueDate).ThenBy(t => t.Id).Take(UpcomingLimit)
                .Include(t => t.Assignee).Include(t => t.Reporter)
                .ToListAsync(ct);
            var ids = tasks.Select(t => t.Id).ToList();
            var minutes = await db.TimeLogs.Where(l => ids.Contains(l.TaskId) && !l.IsDeleted)
                .GroupBy(l => l.TaskId).Select(g => new { g.Key, Sum = g.Sum(l => l.DurationMinutes) })
                .ToDictionaryAsync(x => x.Key, x => x.Sum, ct);
            upcoming = tasks.Select(t => TaskResponse.From(t, s.Today, minutes.GetValueOrDefault(t.Id))).ToList();
        }

        return new DashboardSummaryResponse(
            s.Name,
            new ProjectCounts(
                Total: projectsByStatus.Values.Sum(),
                New: projectsByStatus.GetValueOrDefault(ProjectStatus.New),
                Active: projectsByStatus.GetValueOrDefault(ProjectStatus.Active),
                Resolved: projectsByStatus.GetValueOrDefault(ProjectStatus.Resolved),
                Closed: projectsByStatus.GetValueOrDefault(ProjectStatus.Closed)),
            new TaskCountsCard(
                Total: tasksByStatus.Values.Sum(),
                New: Tasks(StatusGroups.NewStatuses),
                Active: Tasks(StatusGroups.ActiveStatuses),
                Blocked: Tasks(WorkTaskStatus.Blocked),
                Resolved: Tasks(WorkTaskStatus.Resolved),
                Closed: Tasks(WorkTaskStatus.Closed),
                Overdue: overdue,
                AssignedToMe: assignedToMe),
            upcoming,
            logged);
    }

    public async Task<Result<ChartData>> ProjectsByStatusAsync(DashboardQuery query, CancellationToken ct)
    {
        if (Build(query) is not { } s) return RangeError();
        var counts = await s.Projects.GroupBy(p => p.Status).Select(g => new { g.Key, Count = g.Count() }).ToDictionaryAsync(x => x.Key, x => x.Count, ct);
        var labels = Enum.GetValues<ProjectStatus>().Where(st => st != ProjectStatus.Archived);
        return ChartData.Single("Projects", labels.Select(st => (st.ToString(), (double)counts.GetValueOrDefault(st))));
    }

    public async Task<Result<ChartData>> TasksByStatusAsync(DashboardQuery query, CancellationToken ct)
    {
        if (Build(query) is not { } s) return RangeError();
        var counts = await s.Tasks.GroupBy(t => t.Status).Select(g => new { g.Key, Count = g.Count() }).ToDictionaryAsync(x => x.Key, x => x.Count, ct);
        double Sum(IEnumerable<WorkTaskStatus> statuses) => statuses.Sum(st => counts.GetValueOrDefault(st));
        return ChartData.Single("Tasks",
        [
            (nameof(StatusGroup.New), Sum(StatusGroups.NewStatuses)),
            (nameof(StatusGroup.Active), Sum(StatusGroups.ActiveStatuses)),
            (nameof(StatusGroup.Resolved), Sum([WorkTaskStatus.Resolved])),
            (nameof(StatusGroup.Closed), Sum([WorkTaskStatus.Closed])),
            (nameof(WorkTaskStatus.Blocked), Sum([WorkTaskStatus.Blocked])),
        ]);
    }

    public async Task<Result<ChartData>> TasksByPriorityAsync(DashboardQuery query, CancellationToken ct)
    {
        if (Build(query) is not { } s) return RangeError();
        var counts = await s.Tasks.GroupBy(t => t.Priority).Select(g => new { g.Key, Count = g.Count() }).ToDictionaryAsync(x => x.Key, x => x.Count, ct);
        return ChartData.Single("Tasks", Enum.GetValues<Priority>().Select(p => (p.ToString(), (double)counts.GetValueOrDefault(p))));
    }

    /// <summary>Tasks created and completed (Resolved/Closed) per day in the range.</summary>
    public async Task<Result<ChartData>> TasksOverTimeAsync(DashboardQuery query, CancellationToken ct)
    {
        if (Build(query) is not { } s) return RangeError();
        var (start, end) = Bounds(s);

        var created = await s.Tasks.Where(t => t.CreatedAt >= start && t.CreatedAt < end).Select(t => t.CreatedAt).ToListAsync(ct);
        var completed = await s.Tasks
            .Where(t => (t.Status == WorkTaskStatus.Resolved || t.Status == WorkTaskStatus.Closed)
                && (t.ResolvedAt ?? t.UpdatedAt) >= start && (t.ResolvedAt ?? t.UpdatedAt) < end)
            .Select(t => t.ResolvedAt ?? t.UpdatedAt)
            .ToListAsync(ct);

        var days = Days(s).ToList();
        var createdByDay = created.GroupBy(DateOnly.FromDateTime).ToDictionary(g => g.Key, g => g.Count());
        var completedByDay = completed.GroupBy(DateOnly.FromDateTime).ToDictionary(g => g.Key, g => g.Count());
        return new ChartData(
            days.Select(Label).ToList(),
            [
                new ChartSeries("Created", days.Select(d => (double)createdByDay.GetValueOrDefault(d)).ToList()),
                new ChartSeries("Completed", days.Select(d => (double)completedByDay.GetValueOrDefault(d)).ToList()),
            ]);
    }

    /// <summary>Open tasks per assignee.</summary>
    public async Task<Result<ChartData>> WorkloadAsync(DashboardQuery query, CancellationToken ct)
    {
        if (Build(query) is not { } s) return RangeError();
        var rows = await s.Tasks
            .Where(t => t.AssigneeId != null && TaskWorkflow.OpenStatuses.Contains(t.Status))
            .GroupBy(t => new { t.AssigneeId, t.Assignee!.DisplayName })
            .Select(g => new { g.Key.DisplayName, Count = g.Count() })
            .ToListAsync(ct);
        return ChartData.Single("Open tasks", rows.OrderByDescending(r => r.Count).ThenBy(r => r.DisplayName).Select(r => (r.DisplayName, (double)r.Count)));
    }

    /// <summary>Estimated vs logged minutes per project (logged effort is all-time, FR-027).</summary>
    public async Task<Result<ChartData>> EffortAsync(DashboardQuery query, CancellationToken ct)
    {
        if (Build(query) is not { } s) return RangeError();
        var estimated = await s.Tasks.GroupBy(t => t.Project!.Key)
            .Select(g => new { Key = g.Key, Minutes = g.Sum(t => t.EstimatedMinutes ?? 0) })
            .ToDictionaryAsync(x => x.Key, x => x.Minutes, ct);
        var logged = await s.Logs.GroupBy(l => l.Task!.Project!.Key)
            .Select(g => new { Key = g.Key, Minutes = g.Sum(l => l.DurationMinutes) })
            .ToDictionaryAsync(x => x.Key, x => x.Minutes, ct);

        var keys = estimated.Keys.Union(logged.Keys).Order().ToList();
        return new ChartData(keys,
        [
            new ChartSeries("Estimated", keys.Select(k => (double)estimated.GetValueOrDefault(k)).ToList()),
            new ChartSeries("Logged", keys.Select(k => (double)logged.GetValueOrDefault(k)).ToList()),
        ]);
    }

    public async Task<Result<ChartData>> OverdueByProjectAsync(DashboardQuery query, CancellationToken ct)
    {
        if (Build(query) is not { } s) return RangeError();
        var rows = await Overdue(s).GroupBy(t => t.Project!.Key).Select(g => new { g.Key, Count = g.Count() }).ToListAsync(ct);
        return ChartData.Single("Overdue tasks", rows.OrderBy(r => r.Key).Select(r => (r.Key, (double)r.Count)));
    }

    /// <summary>Logged minutes per day in the range (Member: own; others: their scope).</summary>
    public async Task<Result<ChartData>> TimeSummaryAsync(DashboardQuery query, CancellationToken ct)
    {
        if (Build(query) is not { } s) return RangeError();
        var byDay = await InRange(s.Logs, s).GroupBy(l => l.WorkDate)
            .Select(g => new { g.Key, Minutes = g.Sum(l => l.DurationMinutes) })
            .ToDictionaryAsync(x => x.Key, x => x.Minutes, ct);
        return ChartData.Single("Minutes", Days(s).Select(d => (Label(d), (double)byDay.GetValueOrDefault(d))));
    }

    private Scope? Build(DashboardQuery q)
    {
        var today = DateOnly.FromDateTime(db.UtcNow);
        var to = q.To ?? today;
        var from = q.From ?? to.AddDays(-DefaultRangeDays);
        if (from > to || to.DayNumber - from.DayNumber > MaxRangeDays) return null;

        var me = access.CallerId;
        var projects = db.Projects.AsNoTracking().Where(p => !p.IsArchived);
        var tasks = db.Tasks.AsNoTracking().Where(t => !t.IsArchived && !t.Project!.IsArchived);
        var logs = db.TimeLogs.AsNoTracking().Where(l => !l.IsDeleted && !l.Task!.IsArchived && !l.Task.Project!.IsArchived);
        var ledTeams = db.Teams.Where(t => t.TeamLeaderId == me && !t.IsArchived).Select(t => t.Id);
        var memberOf = db.ProjectMembers.Where(m => m.UserId == me && m.IsActive).Select(m => m.ProjectId);

        string name;
        switch (access.IsAdmin ? SystemRole.Admin : access.CallerRole)
        {
            case SystemRole.Admin:
                name = "System";
                break;
            case SystemRole.ProjectManager:
                name = "Projects";
                projects = projects.Where(p => p.ProjectManagerId == me);
                tasks = tasks.Where(t => t.Project!.ProjectManagerId == me);
                logs = logs.Where(l => l.Task!.Project!.ProjectManagerId == me);
                break;
            case SystemRole.TeamLeader:
                name = "Team";
                projects = projects.Where(p => memberOf.Contains(p.Id));
                tasks = tasks.Where(t => (t.TeamId != null && ledTeams.Contains(t.TeamId.Value)) || t.AssigneeId == me);
                logs = logs.Where(l => l.UserId == me || (l.Task!.TeamId != null && ledTeams.Contains(l.Task.TeamId.Value)) || l.Task.AssigneeId == me);
                break;
            default:
                name = "Personal";
                projects = projects.Where(p => memberOf.Contains(p.Id));
                tasks = tasks.Where(t => t.AssigneeId == me);
                logs = logs.Where(l => l.UserId == me);
                break;
        }

        // The same filters narrow every query (Story 8 #5).
        if (q.ProjectId is { } projectId)
        {
            projects = projects.Where(p => p.Id == projectId);
            tasks = tasks.Where(t => t.ProjectId == projectId);
            logs = logs.Where(l => l.Task!.ProjectId == projectId);
        }
        if (q.TeamId is { } teamId)
        {
            tasks = tasks.Where(t => t.TeamId == teamId);
            logs = logs.Where(l => l.Task!.TeamId == teamId);
        }
        if (!string.IsNullOrWhiteSpace(q.AssigneeId))
        {
            var assignee = q.AssigneeId == "me" ? me : q.AssigneeId;
            tasks = tasks.Where(t => t.AssigneeId == assignee);
            logs = logs.Where(l => l.Task!.AssigneeId == assignee);
        }
        if (q.Status is { } status)
        {
            tasks = tasks.Where(t => t.Status == status);
            logs = logs.Where(l => l.Task!.Status == status);
        }
        if (q.Priority is { } priority)
        {
            tasks = tasks.Where(t => t.Priority == priority);
            logs = logs.Where(l => l.Task!.Priority == priority);
        }

        return new Scope(name, projects, tasks, logs, from, to, today);
    }

    private static IQueryable<WorkTask> Overdue(Scope s) =>
        s.Tasks.Where(t => t.DueDate < s.Today && TaskWorkflow.OpenStatuses.Contains(t.Status));

    private static IQueryable<TimeLog> InRange(IQueryable<TimeLog> logs, Scope s) =>
        logs.Where(l => l.WorkDate >= s.From && l.WorkDate <= s.To);

    private static (DateTime Start, DateTime End) Bounds(Scope s) =>
        (s.From.ToDateTime(TimeOnly.MinValue, DateTimeKind.Utc), s.To.AddDays(1).ToDateTime(TimeOnly.MinValue, DateTimeKind.Utc));

    private static IEnumerable<DateOnly> Days(Scope s)
    {
        for (var d = s.From; d <= s.To; d = d.AddDays(1)) yield return d;
    }

    private static string Label(DateOnly d) => d.ToString("yyyy-MM-dd");

    private static Error RangeError() =>
        Errors.Validation("from", $"'from' must not be after 'to', and the range can span at most {MaxRangeDays} days.");
}
