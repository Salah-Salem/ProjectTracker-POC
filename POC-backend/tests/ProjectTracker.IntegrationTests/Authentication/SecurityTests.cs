using System.Net;
using System.Net.Http.Json;

namespace ProjectTracker.IntegrationTests.Authentication;

/// <summary>The six README §13 security scenarios as explicit tests (SC-003).</summary>
public class SecurityTests(TrackerFactory factory) : IClassFixture<TrackerFactory>
{
    private static string Today => DateOnly.FromDateTime(DateTime.UtcNow).ToString("yyyy-MM-dd");

    [Fact]
    public async Task Member_CannotAccess_AnotherProjectsTask()
    {
        var admin = await factory.AdminClientAsync();
        var (project, _, pmClient) = await factory.CreateProjectWithPmAsync(admin);
        var task = await (await pmClient.PostAsJsonAsync($"/api/projects/{project.Id}/tasks", new { title = "Secret roadmap" })).ReadAsync<TaskResponse>();
        var (_, outsider) = await factory.CreateUserClientAsync(SystemRole.Member);

        foreach (var url in new[] { $"/api/tasks/{task.Id}", $"/api/tasks/{task.Id}/history", $"/api/tasks/{task.Id}/comments",
                     $"/api/tasks/{task.Id}/time-logs", $"/api/projects/{project.Id}/tasks", $"/api/projects/{project.Id}" })
        {
            var res = await outsider.GetAsync(url).ShouldBe(HttpStatusCode.NotFound);
            Assert.DoesNotContain("Secret roadmap", await res.Content.ReadAsStringAsync());
        }
        await outsider.PatchAsJsonAsync($"/api/tasks/{task.Id}/status", new { status = "ToDo", version = task.Version }).ShouldBe(HttpStatusCode.NotFound);
        await outsider.PostAsJsonAsync($"/api/tasks/{task.Id}/comments", new { content = "x" }).ShouldBe(HttpStatusCode.NotFound);
        await outsider.PostAsync($"/api/tasks/{task.Id}/self-assign", null).ShouldBe(HttpStatusCode.NotFound);
    }

    [Fact]
    public async Task TeamLeader_CannotAssign_OutsideTheirTeam()
    {
        var admin = await factory.AdminClientAsync();
        var (project, _, pmClient) = await factory.CreateProjectWithPmAsync(admin);
        var (leader, leaderClient) = await factory.CreateUserClientAsync(SystemRole.TeamLeader);
        var outsideTeam = await factory.CreateUserAsync(SystemRole.Member);
        foreach (var id in new[] { leader.Id, outsideTeam.Id })
            await pmClient.PostAsJsonAsync($"/api/projects/{project.Id}/members", new { userId = id }).ShouldBe(HttpStatusCode.Created);
        var team = await (await pmClient.PostAsJsonAsync($"/api/projects/{project.Id}/teams", new { name = "Mine", teamLeaderId = leader.Id })).ReadAsync<TeamResponse>();
        var task = await (await leaderClient.PostAsJsonAsync($"/api/projects/{project.Id}/tasks", new { title = "Team work", teamId = team.Id })).ReadAsync<TaskResponse>();

        await leaderClient.PatchAsJsonAsync($"/api/tasks/{task.Id}/assignee", new { assigneeId = outsideTeam.Id, version = task.Version })
            .ShouldBe(HttpStatusCode.Forbidden);
        await leaderClient.PostAsJsonAsync($"/api/projects/{project.Id}/tasks", new { title = "Sneaky", teamId = team.Id, assigneeId = outsideTeam.Id })
            .ShouldBe(HttpStatusCode.Forbidden);
    }

    [Fact]
    public async Task ProjectManager_CannotModify_UnassignedProject()
    {
        var admin = await factory.AdminClientAsync();
        var (project, _, _) = await factory.CreateProjectWithPmAsync(admin);
        var (_, otherPm) = await factory.CreateUserClientAsync(SystemRole.ProjectManager);
        var user = await factory.CreateUserAsync(SystemRole.Member);

        await otherPm.PutAsJsonAsync($"/api/projects/{project.Id}", new { name = "Hijacked", version = project.Version })
            .ShouldBe(HttpStatusCode.NotFound);
        await otherPm.PatchAsJsonAsync($"/api/projects/{project.Id}/status", new { status = "Active", version = project.Version })
            .ShouldBe(HttpStatusCode.NotFound);
        await otherPm.PostAsJsonAsync($"/api/projects/{project.Id}/members", new { userId = user.Id }).ShouldBe(HttpStatusCode.NotFound);
        await otherPm.PostAsJsonAsync($"/api/projects/{project.Id}/teams", new { name = "Hijack" }).ShouldBe(HttpStatusCode.NotFound);
        await otherPm.PostAsJsonAsync($"/api/projects/{project.Id}/tasks", new { title = "Hijack" }).ShouldBe(HttpStatusCode.NotFound);
    }

    [Fact]
    public async Task User_CannotEdit_AnotherUsersProfileOrTimeLog()
    {
        var admin = await factory.AdminClientAsync();
        var (project, _, pmClient) = await factory.CreateProjectWithPmAsync(admin);
        var (victim, victimClient) = await factory.CreateUserClientAsync(SystemRole.Member);
        var (_, attackerClient) = await factory.CreateUserClientAsync(SystemRole.Member);
        foreach (var client in new[] { victimClient, attackerClient })
        {
            var me = await (await client.GetAsync("/api/auth/me")).ReadAsync<UserResponse>();
            await pmClient.PostAsJsonAsync($"/api/projects/{project.Id}/members", new { userId = me.Id }).ShouldBe(HttpStatusCode.Created);
        }
        var task = await (await pmClient.PostAsJsonAsync($"/api/projects/{project.Id}/tasks", new { title = "Shared" })).ReadAsync<TaskResponse>();
        var log = await (await victimClient.PostAsJsonAsync($"/api/tasks/{task.Id}/time-logs", new { workDate = Today, durationMinutes = 30 })).ReadAsync<TimeLogResponse>();

        // Profiles: only Admins edit other users; there is no route to edit someone else's own-profile.
        await attackerClient.PutAsJsonAsync($"/api/users/{victim.Id}", new { firstName = "X", lastName = "Y", displayName = "XY", role = "Admin" })
            .ShouldBe(HttpStatusCode.Forbidden);
        await attackerClient.PatchAsJsonAsync($"/api/users/{victim.Id}/status", new { isActive = false }).ShouldBe(HttpStatusCode.Forbidden);

        await attackerClient.PutAsJsonAsync($"/api/time-logs/{log.Id}", new { workDate = Today, durationMinutes = 1 }).ShouldBe(HttpStatusCode.Forbidden);
        await attackerClient.DeleteAsync($"/api/time-logs/{log.Id}").ShouldBe(HttpStatusCode.Forbidden);
    }

    [Fact]
    public async Task NonAdmin_CannotCreateProject()
    {
        foreach (var role in new[] { SystemRole.ProjectManager, SystemRole.TeamLeader, SystemRole.Member })
        {
            var (user, client) = await factory.CreateUserClientAsync(role);
            await client.PostAsJsonAsync("/api/projects", new { name = "Nope", projectManagerId = user.Id })
                .ShouldBe(HttpStatusCode.Forbidden);
        }
    }

    [Theory]
    [InlineData("GET", "/api/projects")]
    [InlineData("POST", "/api/projects")]
    [InlineData("GET", "/api/tasks/mine")]
    [InlineData("GET", "/api/users")]
    [InlineData("GET", "/api/users/me/profile")]
    [InlineData("GET", "/api/notifications")]
    [InlineData("GET", "/api/time-logs")]
    [InlineData("GET", "/api/dashboard/summary")]
    [InlineData("GET", "/api/admin/audit-logs")]
    [InlineData("POST", "/api/auth/logout")]
    public async Task Unauthenticated_CannotAccessProtectedEndpoints(string method, string url)
    {
        var res = await factory.CreateClient().SendAsync(new HttpRequestMessage(new HttpMethod(method), url));
        Assert.Equal(HttpStatusCode.Unauthorized, res.StatusCode);
    }
}
