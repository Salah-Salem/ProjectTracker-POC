using System.Net;
using System.Net.Http.Json;
using Microsoft.EntityFrameworkCore;

namespace ProjectTracker.IntegrationTests.Tasks;

/// <summary>US4 — Members pick up and work on tasks.</summary>
public class US4_MemberWorkTests(TrackerFactory factory) : IClassFixture<TrackerFactory>
{
    private sealed record Setup(ProjectResponse Project, AppUser Pm, HttpClient PmClient, HttpClient Admin);

    private async Task<Setup> SetupAsync()
    {
        var admin = await factory.AdminClientAsync();
        var (project, pm, pmClient) = await factory.CreateProjectWithPmAsync(admin);
        return new Setup(project, pm, pmClient, admin);
    }

    private async Task<(AppUser User, HttpClient Client)> MemberAsync(Setup s)
    {
        var (user, client) = await factory.CreateUserClientAsync(SystemRole.Member);
        await s.PmClient.PostAsJsonAsync($"/api/projects/{s.Project.Id}/members", new { userId = user.Id }).ShouldBe(HttpStatusCode.Created);
        return (user, client);
    }

    private static async Task<TaskResponse> CreateTaskAsync(HttpClient client, int projectId, object body) =>
        await (await client.PostAsJsonAsync($"/api/projects/{projectId}/tasks", body).ShouldBe(HttpStatusCode.Created)).ReadAsync<TaskResponse>();

    // Scenario 1
    [Fact]
    public async Task Member_SelfAssigns_EligibleTask_AndReporterAndLeaderAreNotified()
    {
        var s = await SetupAsync();
        var leader = await factory.CreateUserAsync(SystemRole.TeamLeader);
        await s.PmClient.PostAsJsonAsync($"/api/projects/{s.Project.Id}/members", new { userId = leader.Id }).ShouldBe(HttpStatusCode.Created);
        var team = await (await s.PmClient.PostAsJsonAsync($"/api/projects/{s.Project.Id}/teams", new { name = "Crew", teamLeaderId = leader.Id })).ReadAsync<TeamResponse>();
        var (member, memberClient) = await MemberAsync(s);
        var task = await CreateTaskAsync(s.PmClient, s.Project.Id, new { title = "Pick me", allowSelfAssignment = true, teamId = team.Id });

        var taken = await (await memberClient.PostAsync($"/api/tasks/{task.Id}/self-assign", null).ShouldBe(HttpStatusCode.OK)).ReadAsync<TaskResponse>();
        Assert.Equal(member.Id, taken.Assignee?.Id);
        Assert.True(taken.Version > task.Version);

        Assert.True(await factory.WithDbAsync(db => db.Notifications.AnyAsync(n => n.RecipientId == s.Pm.Id && n.Type == NotificationType.TaskSelfAssigned)));
        Assert.True(await factory.WithDbAsync(db => db.Notifications.AnyAsync(n => n.RecipientId == leader.Id && n.Type == NotificationType.TaskSelfAssigned)));
        var history = await (await memberClient.GetAsync($"/api/tasks/{task.Id}/history")).ReadAsync<List<HistoryEntryResponse>>();
        Assert.Equal("SelfAssigned", history.Last().Note);

        // Scenario 4: the member moves their own task.
        await memberClient.PatchAsJsonAsync($"/api/tasks/{task.Id}/status", new { status = "InProgress", version = taken.Version }).ShouldBe(HttpStatusCode.OK);
    }

    // Scenario 2
    [Fact]
    public async Task SelfAssign_Refused_WhenAssigned_NotOpenForSelfAssignment_Done_OrOutsideProject()
    {
        var s = await SetupAsync();
        var (member, memberClient) = await MemberAsync(s);
        var (other, _) = await MemberAsync(s);
        var (_, outsiderClient) = await factory.CreateUserClientAsync(SystemRole.Member);

        var closedForSelf = await CreateTaskAsync(s.PmClient, s.Project.Id, new { title = "Managed" });
        var assigned = await CreateTaskAsync(s.PmClient, s.Project.Id, new { title = "Taken", allowSelfAssignment = true, assigneeId = other.Id });
        var open = await CreateTaskAsync(s.PmClient, s.Project.Id, new { title = "Open", allowSelfAssignment = true });

        await memberClient.PostAsync($"/api/tasks/{closedForSelf.Id}/self-assign", null).ShouldBe(HttpStatusCode.Conflict);
        await memberClient.PostAsync($"/api/tasks/{assigned.Id}/self-assign", null).ShouldBe(HttpStatusCode.Conflict);
        await outsiderClient.PostAsync($"/api/tasks/{open.Id}/self-assign", null).ShouldBe(HttpStatusCode.NotFound);

        var available = await (await memberClient.GetAsync("/api/tasks/available")).ReadAsync<PagedResult<TaskResponse>>();
        Assert.Equal([open.Id], available.Items.Select(t => t.Id));
        var outsiderAvailable = await (await outsiderClient.GetAsync("/api/tasks/available")).ReadAsync<PagedResult<TaskResponse>>();
        Assert.Empty(outsiderAvailable.Items);

        // Resolved tasks are not available.
        var t = await (await s.PmClient.PatchAsJsonAsync($"/api/tasks/{open.Id}/status", new { status = "InProgress", version = open.Version })).ReadAsync<TaskResponse>();
        await s.PmClient.PatchAsJsonAsync($"/api/tasks/{open.Id}/status", new { status = "Resolved", version = t.Version }).ShouldBe(HttpStatusCode.OK);
        await memberClient.PostAsync($"/api/tasks/{open.Id}/self-assign", null).ShouldBe(HttpStatusCode.Conflict);
        _ = member;
    }

    // Scenario 3
    [Fact]
    public async Task ConcurrentSelfAssign_ExactlyOneWins()
    {
        var s = await SetupAsync();
        var (_, c1) = await MemberAsync(s);
        var (_, c2) = await MemberAsync(s);
        var task = await CreateTaskAsync(s.PmClient, s.Project.Id, new { title = "Race", allowSelfAssignment = true });

        var results = await Task.WhenAll(
            c1.PostAsync($"/api/tasks/{task.Id}/self-assign", null),
            c2.PostAsync($"/api/tasks/{task.Id}/self-assign", null));

        Assert.Equal(1, results.Count(r => r.StatusCode == HttpStatusCode.OK));
        Assert.Equal(1, results.Count(r => r.StatusCode == HttpStatusCode.Conflict));
        Assert.Equal(1, await factory.WithDbAsync(db => db.TaskAssignmentHistory.CountAsync(h => h.TaskId == task.Id)));
    }

    // Scenario 5
    [Fact]
    public async Task Comment_NotifiesAssigneeAndReporter_ExceptAuthor_AndListsOldestFirst()
    {
        var s = await SetupAsync();
        var (assignee, assigneeClient) = await MemberAsync(s);
        var (watcher, watcherClient) = await MemberAsync(s);
        var task = await CreateTaskAsync(s.PmClient, s.Project.Id, new { title = "Discuss", assigneeId = assignee.Id });

        var c1 = await (await watcherClient.PostAsJsonAsync($"/api/tasks/{task.Id}/comments", new { content = "First!" })
            .ShouldBe(HttpStatusCode.Created)).ReadAsync<CommentResponse>();
        Assert.Equal(watcher.Id, c1.Author.Id);
        Assert.True(c1.CanEdit);
        Assert.True(await factory.WithDbAsync(db => db.Notifications.AnyAsync(n => n.RecipientId == assignee.Id && n.Type == NotificationType.TaskCommented)));
        Assert.True(await factory.WithDbAsync(db => db.Notifications.AnyAsync(n => n.RecipientId == s.Pm.Id && n.Type == NotificationType.TaskCommented)));

        await assigneeClient.PostAsJsonAsync($"/api/tasks/{task.Id}/comments", new { content = "Second" }).ShouldBe(HttpStatusCode.Created);
        Assert.False(await factory.WithDbAsync(db => db.Notifications.AnyAsync(n =>
            n.RecipientId == assignee.Id && n.Type == NotificationType.TaskCommented && n.Message.Contains("Second"))));
        await assigneeClient.PostAsJsonAsync($"/api/tasks/{task.Id}/comments", new { content = "Third" }).ShouldBe(HttpStatusCode.Created);
        await assigneeClient.PostAsJsonAsync($"/api/tasks/{task.Id}/comments", new { content = "" }).ShouldBe(HttpStatusCode.BadRequest);

        var page = await (await s.PmClient.GetAsync($"/api/tasks/{task.Id}/comments?pageSize=2")).ReadAsync<PagedResult<CommentResponse>>();
        Assert.Equal(3, page.TotalCount);
        Assert.Equal(["First!", "Second"], page.Items.Select(c => c.Content));
        Assert.All(page.Items, c => Assert.False(c.CanEdit)); // PM authored none
        var page2 = await (await watcherClient.GetAsync($"/api/tasks/{task.Id}/comments?page=2&pageSize=2")).ReadAsync<PagedResult<CommentResponse>>();
        Assert.Equal(["Third"], page2.Items.Select(c => c.Content));

        var (_, outsider) = await factory.CreateUserClientAsync(SystemRole.Member);
        await outsider.GetAsync($"/api/tasks/{task.Id}/comments").ShouldBe(HttpStatusCode.NotFound);
        await outsider.PostAsJsonAsync($"/api/tasks/{task.Id}/comments", new { content = "x" }).ShouldBe(HttpStatusCode.NotFound);
    }

    // Scenario 6
    [Fact]
    public async Task Comment_EditDeleteWindow_15Minutes_AndModeration()
    {
        var s = await SetupAsync();
        var (author, authorClient) = await MemberAsync(s);
        var task = await CreateTaskAsync(s.PmClient, s.Project.Id, new { title = "Window" });
        var mine = await (await authorClient.PostAsJsonAsync($"/api/tasks/{task.Id}/comments", new { content = "draft" })).ReadAsync<CommentResponse>();
        var second = await (await authorClient.PostAsJsonAsync($"/api/tasks/{task.Id}/comments", new { content = "to delete" })).ReadAsync<CommentResponse>();
        var third = await (await authorClient.PostAsJsonAsync($"/api/tasks/{task.Id}/comments", new { content = "moderated" })).ReadAsync<CommentResponse>();

        // Someone else cannot edit it.
        await s.PmClient.PutAsJsonAsync($"/api/comments/{mine.Id}", new { content = "hijack" }).ShouldBe(HttpStatusCode.Forbidden);

        factory.Clock.Advance(TimeSpan.FromMinutes(14));
        authorClient = await factory.LoginAsync(author.Email!);
        var edited = await (await authorClient.PutAsJsonAsync($"/api/comments/{mine.Id}", new { content = "final" })
            .ShouldBe(HttpStatusCode.OK)).ReadAsync<CommentResponse>();
        Assert.Equal("final", edited.Content);
        await authorClient.DeleteAsync($"/api/comments/{second.Id}").ShouldBe(HttpStatusCode.NoContent);

        factory.Clock.Advance(TimeSpan.FromMinutes(2));
        authorClient = await factory.LoginAsync(author.Email!);
        await authorClient.PutAsJsonAsync($"/api/comments/{mine.Id}", new { content = "too late" }).ShouldBe(HttpStatusCode.Forbidden);
        await authorClient.DeleteAsync($"/api/comments/{third.Id}").ShouldBe(HttpStatusCode.Forbidden);
        var list = await (await authorClient.GetAsync($"/api/tasks/{task.Id}/comments")).ReadAsync<PagedResult<CommentResponse>>();
        Assert.All(list.Items, c => Assert.False(c.CanEdit));

        // PM and Admin moderate any time.
        var pmClient = await factory.LoginAsync(s.Pm.Email!);
        await pmClient.DeleteAsync($"/api/comments/{third.Id}").ShouldBe(HttpStatusCode.NoContent);
        var admin = await factory.AdminClientAsync();
        await admin.DeleteAsync($"/api/comments/{mine.Id}").ShouldBe(HttpStatusCode.NoContent);

        var after = await (await admin.GetAsync($"/api/tasks/{task.Id}/comments")).ReadAsync<PagedResult<CommentResponse>>();
        Assert.Empty(after.Items);
        Assert.True(await factory.WithDbAsync(db => db.TaskComments.AnyAsync(c => c.Id == third.Id && c.IsDeleted && c.DeletedById == s.Pm.Id)));
    }

    // Scenario 7 and 8
    [Fact]
    public async Task Member_SeesAllProjectTasks_OutsiderGetsNotFound()
    {
        var s = await SetupAsync();
        var (_, memberClient) = await MemberAsync(s);
        var (other, _) = await MemberAsync(s);
        var (_, outsider) = await factory.CreateUserClientAsync(SystemRole.Member);
        var t1 = await CreateTaskAsync(s.PmClient, s.Project.Id, new { title = "Someone else's", assigneeId = other.Id });
        await CreateTaskAsync(s.PmClient, s.Project.Id, new { title = "Unassigned" });

        var list = await (await memberClient.GetAsync($"/api/projects/{s.Project.Id}/tasks")).ReadAsync<PagedResult<TaskResponse>>();
        Assert.Equal(2, list.TotalCount);
        await memberClient.GetAsync($"/api/tasks/{t1.Id}").ShouldBe(HttpStatusCode.OK);
        await memberClient.PatchAsJsonAsync($"/api/tasks/{t1.Id}/status", new { status = "ToDo", version = t1.Version }).ShouldBe(HttpStatusCode.Forbidden);

        var res = await outsider.GetAsync($"/api/tasks/{t1.Id}").ShouldBe(HttpStatusCode.NotFound);
        Assert.DoesNotContain(t1.Title, await res.Content.ReadAsStringAsync());
        await outsider.GetAsync($"/api/projects/{s.Project.Id}").ShouldBe(HttpStatusCode.NotFound);
    }
}
