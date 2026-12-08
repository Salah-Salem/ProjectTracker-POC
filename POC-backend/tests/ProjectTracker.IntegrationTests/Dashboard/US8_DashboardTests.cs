using System.Net;
using System.Net.Http.Json;

namespace ProjectTracker.IntegrationTests.Dashboard;

/// <summary>
/// US8 — Role-aware dashboard. Each test uses its own factory (fresh database) so system-wide
/// Admin totals can be asserted exactly.
/// </summary>
public class US8_DashboardTests : IAsyncLifetime
{
    private readonly TrackerFactory _factory = new();
    private World _w = null!;

    private sealed record World(
        HttpClient Admin, ProjectResponse P1, ProjectResponse P2, AppUser Pm1, HttpClient Pm1Client, HttpClient Pm2Client,
        AppUser Leader, HttpClient LeaderClient, TeamResponse Team, AppUser Member, HttpClient MemberClient,
        Dictionary<string, TaskResponse> Tasks);

    public async Task InitializeAsync()
    {
        var f = _factory;
        var admin = await f.AdminClientAsync();
        var (pm1, pm1Client) = await f.CreateUserClientAsync(SystemRole.ProjectManager);
        var (pm2, pm2Client) = await f.CreateUserClientAsync(SystemRole.ProjectManager);
        var p1 = await admin.CreateProjectAsync(pm1.Id, "Alpha");
        var p2 = await admin.CreateProjectAsync(pm2.Id, "Beta");
        p1 = await (await pm1Client.PatchAsJsonAsync($"/api/projects/{p1.Id}/status", new { status = "Active", version = p1.Version })).ReadAsync<ProjectResponse>();
        var archived = await admin.CreateProjectAsync(pm2.Id, "Archived");

        var (leader, leaderClient) = await f.CreateUserClientAsync(SystemRole.TeamLeader);
        var (member, memberClient) = await f.CreateUserClientAsync(SystemRole.Member);
        foreach (var id in new[] { leader.Id, member.Id })
            await pm1Client.PostAsJsonAsync($"/api/projects/{p1.Id}/members", new { userId = id }).ShouldBe(HttpStatusCode.Created);
        var team = await (await pm1Client.PostAsJsonAsync($"/api/projects/{p1.Id}/teams", new { name = "Core", teamLeaderId = leader.Id })).ReadAsync<TeamResponse>();
        await pm1Client.PostAsJsonAsync($"/api/teams/{team.Id}/members", new { userId = member.Id }).ShouldBe(HttpStatusCode.Created);

        var today = DateOnly.FromDateTime(f.Clock.GetUtcNow().UtcDateTime);
        var tasks = new Dictionary<string, TaskResponse>();
        async Task Add(string name, HttpClient client, int projectId, object body) =>
            tasks[name] = await (await client.PostAsJsonAsync($"/api/projects/{projectId}/tasks", body).ShouldBe(HttpStatusCode.Created)).ReadAsync<TaskResponse>();

        // P1: 4 tasks (one overdue, one blocked, one resolved), P2: 2 tasks, archived project: 1 task.
        await Add("a1", pm1Client, p1.Id, new { title = "a1", priority = "High", teamId = team.Id, assigneeId = member.Id, estimatedMinutes = 60 });
        await f.BackdateDueDateAsync(tasks["a1"].Id, today.AddDays(-1));
        await Add("a2", pm1Client, p1.Id, new { title = "a2", priority = "Low", teamId = team.Id, assigneeId = member.Id, dueDate = today.AddDays(3), estimatedMinutes = 30 });
        await Add("a3", pm1Client, p1.Id, new { title = "a3", priority = "Critical", assigneeId = leader.Id });
        await Add("a4", pm1Client, p1.Id, new { title = "a4", priority = "Medium" });
        await Add("b1", pm2Client, p2.Id, new { title = "b1", priority = "High", estimatedMinutes = 100 });
        await Add("b2", pm2Client, p2.Id, new { title = "b2", priority = "High" });
        await f.BackdateDueDateAsync(tasks["b2"].Id, today.AddDays(-5));
        await Add("z1", pm2Client, archived.Id, new { title = "z1" });
        await admin.PostAsync($"/api/projects/{archived.Id}/archive", null).ShouldBe(HttpStatusCode.NoContent);

        async Task Move(string name, HttpClient client, params WorkTaskStatus[] path)
        {
            foreach (var status in path)
                tasks[name] = await (await client.PatchAsJsonAsync($"/api/tasks/{tasks[name].Id}/status", new { status, version = tasks[name].Version })
                    .ShouldBe(HttpStatusCode.OK)).ReadAsync<TaskResponse>();
        }
        await Move("a2", memberClient, WorkTaskStatus.Active, WorkTaskStatus.Resolved);
        await Move("a3", pm1Client, WorkTaskStatus.ToDo, WorkTaskStatus.Active);

        await memberClient.PostAsJsonAsync($"/api/tasks/{tasks["a1"].Id}/time-logs", new { workDate = today, durationMinutes = 45 }).ShouldBe(HttpStatusCode.Created);
        await memberClient.PostAsJsonAsync($"/api/tasks/{tasks["a2"].Id}/time-logs", new { workDate = today.AddDays(-1), durationMinutes = 15 }).ShouldBe(HttpStatusCode.Created);

        _w = new World(admin, p1, p2, pm1, pm1Client, pm2Client, leader, leaderClient, team, member, memberClient, tasks);
    }

    public async Task DisposeAsync()
    {
        await _factory.DisposeAsync();
    }

    private static async Task<DashboardSummaryResponse> SummaryAsync(HttpClient client, string query = "") =>
        await (await client.GetAsync($"/api/dashboard/summary?{query}").ShouldBe(HttpStatusCode.OK)).ReadAsync<DashboardSummaryResponse>();

    private static async Task<ChartData> ChartAsync(HttpClient client, string name, string query = "") =>
        await (await client.GetAsync($"/api/dashboard/{name}?{query}").ShouldBe(HttpStatusCode.OK)).ReadAsync<ChartData>();

    private static double Value(ChartData chart, string label, int series = 0) => chart.Series[series].Values[chart.Labels.ToList().IndexOf(label)];

    // Scenario 1
    [Fact]
    public async Task Admin_SeesSystemTotals_ExcludingArchived()
    {
        var s = await SummaryAsync(_w.Admin);
        Assert.Equal("System", s.Scope);
        Assert.Equal(new ProjectCounts(Total: 2, New: 1, Active: 1, Resolved: 0, Closed: 0), s.Projects);
        Assert.Equal(6, s.Tasks.Total);
        Assert.Equal(4, s.Tasks.New);       // a1, a4, b1, b2
        Assert.Equal(0, s.Tasks.ToDo);
        Assert.Equal(1, s.Tasks.Active);    // a3
        Assert.Equal(1, s.Tasks.Resolved);
        Assert.Equal(0, s.Tasks.Closed);
        Assert.Equal(2, s.Tasks.Overdue);   // a1, b2
        Assert.Equal(0, s.Tasks.AssignedToMe);
    }

    // Scenario 2
    [Fact]
    public async Task ProjectManager_SeesOnlyOwnProjects()
    {
        var s = await SummaryAsync(_w.Pm1Client);
        Assert.Equal("Projects", s.Scope);
        Assert.Equal(1, s.Projects.Total);
        Assert.Equal(4, s.Tasks.Total);
        Assert.Equal(1, s.Tasks.Overdue);
        Assert.Equal(0, s.LoggedMinutesInRange); // own time only; the member's 60 minutes show in the effort chart

        var effort = await ChartAsync(_w.Pm1Client, "effort");
        Assert.Equal([_w.P1.Key], effort.Labels);
        Assert.Equal(["Estimated", "Logged"], effort.Series.Select(x => x.Name));
        Assert.Equal(90, Value(effort, _w.P1.Key, 0));
        Assert.Equal(60, Value(effort, _w.P1.Key, 1));

        var pm2 = await SummaryAsync(_w.Pm2Client);
        Assert.Equal(2, pm2.Tasks.Total);
        Assert.Equal(0, pm2.LoggedMinutesInRange);

        // Out-of-scope project filter yields nothing (no leak).
        var leak = await SummaryAsync(_w.Pm2Client, $"projectId={_w.P1.Id}");
        Assert.Equal(0, leak.Tasks.Total);
        Assert.Equal(0, leak.Projects.Total);
        Assert.Empty((await ChartAsync(_w.Pm2Client, "overdue-by-project", $"projectId={_w.P1.Id}")).Labels);
    }

    // Team Leader scope
    [Fact]
    public async Task TeamLeader_SeesOwnTeamTasks()
    {
        var s = await SummaryAsync(_w.LeaderClient);
        Assert.Equal("Team", s.Scope);
        Assert.Equal(3, s.Tasks.Total);        // a1, a2 (team) + a3 (assigned to the leader)
        Assert.Equal(1, s.Tasks.AssignedToMe); // a3 is open
        Assert.Equal(0, s.LoggedMinutesInRange); // own time only
    }

    // Every role sees its own work: a PM assigned a task in someone else's project.
    [Fact]
    public async Task ProjectManager_AlsoSeesOwnTasks_InOtherProjects()
    {
        var today = DateOnly.FromDateTime(_factory.Clock.GetUtcNow().UtcDateTime);
        await _w.Pm2Client.PostAsJsonAsync($"/api/projects/{_w.P2.Id}/members", new { userId = _w.Pm1.Id }).ShouldBe(HttpStatusCode.Created);
        var mine = await (await _w.Pm2Client.PostAsJsonAsync($"/api/projects/{_w.P2.Id}/tasks",
            new { title = "pm1's", assigneeId = _w.Pm1.Id, dueDate = today.AddDays(1) }).ShouldBe(HttpStatusCode.Created)).ReadAsync<TaskResponse>();
        await _w.Pm1Client.PostAsJsonAsync($"/api/tasks/{mine.Id}/time-logs", new { workDate = today, durationMinutes = 20 }).ShouldBe(HttpStatusCode.Created);

        var s = await SummaryAsync(_w.Pm1Client);
        Assert.Equal(2, s.Projects.Total);      // P1 (managed) + P2 (member with a task)
        Assert.Equal(5, s.Tasks.Total);         // P1's 4 + their own task in P2
        Assert.Equal(1, s.Tasks.AssignedToMe);
        Assert.Equal(20, s.LoggedMinutesInRange);
        Assert.Equal([mine.Id], s.UpcomingDeadlines.Select(t => t.Id));

        // Other P2 tasks stay out of PM1's scope.
        Assert.Equal(0, (await SummaryAsync(_w.Pm1Client, "priority=High&projectId=" + _w.P2.Id)).Tasks.Total);
    }

    // Scenario 3
    [Fact]
    public async Task Member_SeesPersonalTasks_Deadlines_AndTime()
    {
        var s = await SummaryAsync(_w.MemberClient);
        Assert.Equal("Personal", s.Scope);
        Assert.Equal(2, s.Tasks.Total);
        Assert.Equal(1, s.Tasks.AssignedToMe);  // a1 open; a2 resolved
        Assert.Equal(1, s.Tasks.Overdue);
        Assert.Equal(60, s.LoggedMinutesInRange);
        Assert.Empty(s.UpcomingDeadlines);       // a2 is resolved; a1 is overdue, not upcoming

        // A new open task due soon shows up as an upcoming deadline.
        var today = DateOnly.FromDateTime(_factory.Clock.GetUtcNow().UtcDateTime);
        var soon = await (await _w.Pm1Client.PostAsJsonAsync($"/api/projects/{_w.P1.Id}/tasks",
            new { title = "soon", assigneeId = _w.Member.Id, dueDate = today.AddDays(2) })).ReadAsync<TaskResponse>();
        var after = await SummaryAsync(_w.MemberClient);
        Assert.Equal([soon.Id], after.UpcomingDeadlines.Select(t => t.Id));

        var time = await ChartAsync(_w.MemberClient, "time-summary");
        Assert.Equal(60, time.Series[0].Values.Sum());
    }

    // Scenario 4 and 6
    [Fact]
    public async Task Charts_MatchManualCounts_OneBarPerStatus()
    {
        var byStatus = await ChartAsync(_w.Admin, "tasks-by-status");
        // One bar per status, in workflow order, with the same values as everywhere else in the API.
        Assert.Equal(["New", "ToDo", "Active", "Resolved", "Closed"], byStatus.Labels);
        Assert.Equal([4, 0, 1, 1, 0], byStatus.Series[0].Values);

        var byPriority = await ChartAsync(_w.Admin, "tasks-by-priority");
        Assert.Equal(["Low", "Medium", "High", "Critical"], byPriority.Labels);
        Assert.Equal([1, 1, 3, 1], byPriority.Series[0].Values);

        var projects = await ChartAsync(_w.Admin, "projects-by-status");
        Assert.Equal(1, Value(projects, "New"));
        Assert.Equal(1, Value(projects, "Active"));
        Assert.DoesNotContain("Archived", projects.Labels);

        var workload = await ChartAsync(_w.Admin, "workload");
        Assert.Equal(1, Value(workload, _w.Member.DisplayName)); // a1 open (a2 resolved)
        Assert.Equal(1, Value(workload, _w.Leader.DisplayName)); // a3

        var overdue = await ChartAsync(_w.Admin, "overdue-by-project");
        Assert.Equal(1, Value(overdue, _w.P1.Key));
        Assert.Equal(1, Value(overdue, _w.P2.Key));
    }

    // Scenario 5
    [Fact]
    public async Task Filters_NarrowCardsAndCharts_Consistently()
    {
        var a = _w.Admin;
        Assert.Equal(4, (await SummaryAsync(a, $"projectId={_w.P1.Id}")).Tasks.Total);
        Assert.Equal(2, (await SummaryAsync(a, $"teamId={_w.Team.Id}")).Tasks.Total);
        Assert.Equal(2, (await SummaryAsync(a, $"assigneeId={_w.Member.Id}")).Tasks.Total);
        Assert.Equal(1, (await SummaryAsync(a, "status=Active")).Tasks.Total);
        Assert.Equal(3, (await SummaryAsync(a, "priority=High")).Tasks.Total);
        Assert.Equal(1, (await SummaryAsync(a, $"priority=High&projectId={_w.P1.Id}")).Tasks.Total);

        Assert.Equal([0, 0, 3, 0], (await ChartAsync(a, "tasks-by-priority", "priority=High")).Series[0].Values);
        Assert.Equal([_w.P1.Key], (await ChartAsync(a, "effort", $"projectId={_w.P1.Id}")).Labels);

        // Date range narrows time-based metrics.
        var today = DateOnly.FromDateTime(_factory.Clock.GetUtcNow().UtcDateTime);
        var range = $"from={today:yyyy-MM-dd}&to={today:yyyy-MM-dd}";
        Assert.Equal(45, (await SummaryAsync(_w.MemberClient, range)).LoggedMinutesInRange);
        var oneDay = await ChartAsync(a, "time-summary", range);
        Assert.Single(oneDay.Labels);
        var old = await ChartAsync(a, "time-summary", "from=2001-01-01&to=2001-01-10");
        Assert.Equal(10, old.Labels.Count);
        Assert.Equal(0, old.Series[0].Values.Sum());
        await a.GetAsync("/api/dashboard/summary?from=2026-02-01&to=2026-01-01").ShouldBe(HttpStatusCode.BadRequest);
    }
}
