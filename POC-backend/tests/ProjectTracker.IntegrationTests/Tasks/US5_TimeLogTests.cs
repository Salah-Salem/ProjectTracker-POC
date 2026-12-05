using System.Net;
using System.Net.Http.Json;
using Microsoft.EntityFrameworkCore;

namespace ProjectTracker.IntegrationTests.Tasks;

/// <summary>US5 — Log time against tasks.</summary>
public class US5_TimeLogTests(TrackerFactory factory) : IClassFixture<TrackerFactory>
{
    private sealed record Setup(ProjectResponse Project, AppUser Pm, HttpClient PmClient, HttpClient Admin);

    private async Task<Setup> SetupAsync()
    {
        var admin = await factory.AdminClientAsync();
        var (project, pm, pmClient) = await factory.CreateProjectWithPmAsync(admin);
        return new Setup(project, pm, pmClient, admin);
    }

    private async Task<(AppUser User, HttpClient Client)> MemberAsync(Setup s, SystemRole role = SystemRole.Member)
    {
        var (user, client) = await factory.CreateUserClientAsync(role);
        await s.PmClient.PostAsJsonAsync($"/api/projects/{s.Project.Id}/members", new { userId = user.Id }).ShouldBe(HttpStatusCode.Created);
        return (user, client);
    }

    private static async Task<TaskResponse> CreateTaskAsync(HttpClient client, int projectId, object body) =>
        await (await client.PostAsJsonAsync($"/api/projects/{projectId}/tasks", body).ShouldBe(HttpStatusCode.Created)).ReadAsync<TaskResponse>();

    private static string Today => DateOnly.FromDateTime(DateTime.UtcNow).ToString("yyyy-MM-dd");

    private static async Task<TimeLogResponse> LogAsync(HttpClient client, int taskId, int minutes, string? workDate = null, string? description = null) =>
        await (await client.PostAsJsonAsync($"/api/tasks/{taskId}/time-logs", new { workDate = workDate ?? Today, durationMinutes = minutes, description })
            .ShouldBe(HttpStatusCode.Created)).ReadAsync<TimeLogResponse>();

    // Scenario 1
    [Fact]
    public async Task Member_Logs90Minutes_TaskAndProjectEffortIncrease()
    {
        var s = await SetupAsync();
        var (member, memberClient) = await MemberAsync(s);
        var task = await CreateTaskAsync(s.PmClient, s.Project.Id, new { title = "Work", assigneeId = member.Id, estimatedMinutes = 120 });

        var log = await LogAsync(memberClient, task.Id, 90, description: "Implemented login");
        Assert.Equal(90, log.DurationMinutes);
        Assert.Equal(member.Id, log.User.Id);
        Assert.Equal(task.Key, log.TaskKey);
        Assert.Equal("Implemented login", log.Description);

        var after = await (await memberClient.GetAsync($"/api/tasks/{task.Id}")).ReadAsync<TaskResponse>();
        Assert.Equal(90, after.LoggedMinutes);
        var detail = await (await s.PmClient.GetAsync($"/api/projects/{s.Project.Id}")).ReadAsync<ProjectDetailResponse>();
        Assert.Equal(90, detail.LoggedMinutes);
        Assert.Equal(120, detail.EstimatedMinutes);

        var mine = await (await memberClient.GetAsync("/api/time-logs")).ReadAsync<TimeLogPage>();
        Assert.Equal(90, mine.TotalMinutes);
        Assert.Single(mine.Items);
    }

    // Scenario 2
    [Fact]
    public async Task InvalidDurationOrFutureDate_RefusedWithFieldNamed()
    {
        var s = await SetupAsync();
        var (_, memberClient) = await MemberAsync(s);
        var task = await CreateTaskAsync(s.PmClient, s.Project.Id, new { title = "Work" });
        // Relative to the app's clock: other tests in this class share the factory and may advance it.
        var tomorrow = DateOnly.FromDateTime(factory.Clock.GetUtcNow().UtcDateTime).AddDays(2).ToString("yyyy-MM-dd");

        foreach (var minutes in new[] { 0, 1441 })
        {
            var res = await memberClient.PostAsJsonAsync($"/api/tasks/{task.Id}/time-logs", new { workDate = Today, durationMinutes = minutes })
                .ShouldBe(HttpStatusCode.BadRequest);
            Assert.Contains("durationMinutes", await res.ErrorFieldsAsync());
        }
        var future = await memberClient.PostAsJsonAsync($"/api/tasks/{task.Id}/time-logs", new { workDate = tomorrow, durationMinutes = 30 })
            .ShouldBe(HttpStatusCode.BadRequest);
        Assert.Contains("workDate", await future.ErrorFieldsAsync());
    }

    // Scenario 3
    [Fact]
    public async Task InaccessibleTask_Refused()
    {
        var s = await SetupAsync();
        var task = await CreateTaskAsync(s.PmClient, s.Project.Id, new { title = "Private" });
        var (_, outsider) = await factory.CreateUserClientAsync(SystemRole.Member);
        await outsider.PostAsJsonAsync($"/api/tasks/{task.Id}/time-logs", new { workDate = Today, durationMinutes = 30 }).ShouldBe(HttpStatusCode.NotFound);
    }

    // Scenario 4 and 5
    [Fact]
    public async Task OwnEntry_EditableWithin7Days_Audited_OthersRefused_AdminAnyTime()
    {
        var s = await SetupAsync();
        var (owner, ownerClient) = await MemberAsync(s);
        var (_, otherClient) = await MemberAsync(s);
        var task = await CreateTaskAsync(s.PmClient, s.Project.Id, new { title = "Edit logs" });
        var log = await LogAsync(ownerClient, task.Id, 30);
        var log2 = await LogAsync(ownerClient, task.Id, 45);

        var edited = await (await ownerClient.PutAsJsonAsync($"/api/time-logs/{log.Id}", new { workDate = Today, durationMinutes = 60, description = "fixed" })
            .ShouldBe(HttpStatusCode.OK)).ReadAsync<TimeLogResponse>();
        Assert.Equal(60, edited.DurationMinutes);
        Assert.True(await factory.WithDbAsync(db => db.AuditLogs.AnyAsync(a => a.Action == "timelog.updated" && a.EntityId == log.Id.ToString())));

        await otherClient.PutAsJsonAsync($"/api/time-logs/{log.Id}", new { workDate = Today, durationMinutes = 5 }).ShouldBe(HttpStatusCode.Forbidden);
        await otherClient.DeleteAsync($"/api/time-logs/{log.Id}").ShouldBe(HttpStatusCode.Forbidden);
        await s.PmClient.DeleteAsync($"/api/time-logs/{log.Id}").ShouldBe(HttpStatusCode.Forbidden); // PMs view but do not correct

        factory.Clock.Advance(TimeSpan.FromDays(8));
        ownerClient = await factory.LoginAsync(owner.Email!);
        await ownerClient.PutAsJsonAsync($"/api/time-logs/{log.Id}", new { workDate = Today, durationMinutes = 10 }).ShouldBe(HttpStatusCode.Forbidden);
        await ownerClient.DeleteAsync($"/api/time-logs/{log.Id}").ShouldBe(HttpStatusCode.Forbidden);

        var admin = await factory.AdminClientAsync();
        await admin.PutAsJsonAsync($"/api/time-logs/{log.Id}", new { workDate = Today, durationMinutes = 15 }).ShouldBe(HttpStatusCode.OK);
        await admin.DeleteAsync($"/api/time-logs/{log2.Id}").ShouldBe(HttpStatusCode.NoContent);
        Assert.True(await factory.WithDbAsync(db => db.AuditLogs.AnyAsync(a => a.Action == "timelog.deleted" && a.EntityId == log2.Id.ToString())));
        Assert.True(await factory.WithDbAsync(db => db.TimeLogs.AnyAsync(l => l.Id == log2.Id && l.IsDeleted)));

        var after = await (await admin.GetAsync($"/api/tasks/{task.Id}")).ReadAsync<TaskResponse>();
        Assert.Equal(15, after.LoggedMinutes);
    }

    // Scenario 6
    [Fact]
    public async Task Scoping_MemberOwn_PmProject_LeaderOwnTeam_AdminAll()
    {
        var s = await SetupAsync();
        var (leader, leaderClient) = await MemberAsync(s, SystemRole.TeamLeader);
        var (inTeam, inTeamClient) = await MemberAsync(s);
        var (outTeam, outTeamClient) = await MemberAsync(s);
        var team = await (await s.PmClient.PostAsJsonAsync($"/api/projects/{s.Project.Id}/teams", new { name = "Squad", teamLeaderId = leader.Id })).ReadAsync<TeamResponse>();
        await s.PmClient.PostAsJsonAsync($"/api/teams/{team.Id}/members", new { userId = inTeam.Id }).ShouldBe(HttpStatusCode.Created);

        var teamTask = await CreateTaskAsync(s.PmClient, s.Project.Id, new { title = "Team task", teamId = team.Id, assigneeId = inTeam.Id, estimatedMinutes = 100 });
        var otherTask = await CreateTaskAsync(s.PmClient, s.Project.Id, new { title = "Other task" });
        await LogAsync(inTeamClient, teamTask.Id, 40);
        await LogAsync(outTeamClient, otherTask.Id, 25);

        // Members: own entries only, also per task.
        var own = await (await outTeamClient.GetAsync($"/api/time-logs?userId={inTeam.Id}")).ReadAsync<TimeLogPage>();
        Assert.Empty(own.Items);
        var taskLogs = await (await outTeamClient.GetAsync($"/api/tasks/{teamTask.Id}/time-logs")).ReadAsync<List<TimeLogResponse>>();
        Assert.Empty(taskLogs);

        // PM: whole project.
        var pmView = await (await s.PmClient.GetAsync($"/api/time-logs?projectId={s.Project.Id}")).ReadAsync<TimeLogPage>();
        Assert.Equal(65, pmView.TotalMinutes);
        var pmUser = await (await s.PmClient.GetAsync($"/api/time-logs?userId={inTeam.Id}")).ReadAsync<TimeLogPage>();
        Assert.Equal(40, pmUser.TotalMinutes);

        // Leader: own team's task logs only.
        var leaderView = await (await leaderClient.GetAsync($"/api/time-logs?projectId={s.Project.Id}")).ReadAsync<TimeLogPage>();
        Assert.Equal(40, leaderView.TotalMinutes);
        var leaderTaskLogs = await (await leaderClient.GetAsync($"/api/tasks/{teamTask.Id}/time-logs")).ReadAsync<List<TimeLogResponse>>();
        Assert.Single(leaderTaskLogs);

        // Admin: all, filtered by date range.
        var adminView = await (await s.Admin.GetAsync($"/api/time-logs?projectId={s.Project.Id}&from={Today}&to={Today}")).ReadAsync<TimeLogPage>();
        Assert.Equal(65, adminView.TotalMinutes);
        var none = await (await s.Admin.GetAsync($"/api/time-logs?projectId={s.Project.Id}&from=2000-01-01&to=2000-01-02")).ReadAsync<TimeLogPage>();
        Assert.Equal(0, none.TotalMinutes);

        // Project time summary.
        var summary = await (await s.PmClient.GetAsync($"/api/projects/{s.Project.Id}/time-summary")).ReadAsync<TimeSummaryResponse>();
        Assert.Equal(65, summary.TotalMinutes);
        Assert.Equal(2, summary.ByUser.Count);
        Assert.Contains(summary.ByTask, t => t.TaskId == teamTask.Id && t.LoggedMinutes == 40 && t.EstimatedMinutes == 100);

        var leaderSummary = await (await leaderClient.GetAsync($"/api/projects/{s.Project.Id}/time-summary")).ReadAsync<TimeSummaryResponse>();
        Assert.Equal(40, leaderSummary.TotalMinutes);
        Assert.Equal([inTeam.Id], leaderSummary.ByUser.Select(u => u.User.Id));
        await outTeamClient.GetAsync($"/api/projects/{s.Project.Id}/time-summary").ShouldBe(HttpStatusCode.Forbidden);

        // Team detail workload includes logged minutes.
        var detail = await (await s.PmClient.GetAsync($"/api/teams/{team.Id}")).ReadAsync<TeamDetailResponse>();
        Assert.Equal(40, detail.Members.Single(m => m.User.Id == inTeam.Id).LoggedMinutes);
        _ = outTeam;
    }
}
