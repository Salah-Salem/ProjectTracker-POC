using System.Net;
using System.Net.Http.Json;
using Microsoft.EntityFrameworkCore;

namespace ProjectTracker.IntegrationTests.Tasks;

/// <summary>US3 — Create, assign and progress tasks.</summary>
public class US3_TaskTests(TrackerFactory factory) : IClassFixture<TrackerFactory>
{
    private sealed record Setup(ProjectResponse Project, AppUser Pm, HttpClient PmClient, HttpClient Admin);

    private async Task<Setup> SetupAsync()
    {
        var admin = await factory.AdminClientAsync();
        var (pm, pmClient) = await factory.CreateUserClientAsync(SystemRole.ProjectManager);
        var project = await admin.CreateProjectAsync(pm.Id);
        return new Setup(project, pm, pmClient, admin);
    }

    private static async Task AddMemberAsync(HttpClient pm, int projectId, string userId) =>
        await pm.PostAsJsonAsync($"/api/projects/{projectId}/members", new { userId }).ShouldBe(HttpStatusCode.Created);

    private static async Task<TaskResponse> CreateTaskAsync(HttpClient client, int projectId, object body) =>
        await (await client.PostAsJsonAsync($"/api/projects/{projectId}/tasks", body).ShouldBe(HttpStatusCode.Created)).ReadAsync<TaskResponse>();

    private static async Task<TaskResponse> SetStatusAsync(HttpClient client, TaskResponse task, WorkTaskStatus status, bool @override = false) =>
        await (await client.PatchAsJsonAsync($"/api/tasks/{task.Id}/status", new { status, version = task.Version, @override })
            .ShouldBe(HttpStatusCode.OK)).ReadAsync<TaskResponse>();

    private static async Task<TaskResponse> AssignAsync(HttpClient client, TaskResponse task, string? assigneeId) =>
        await (await client.PatchAsJsonAsync($"/api/tasks/{task.Id}/assignee", new { assigneeId, version = task.Version })
            .ShouldBe(HttpStatusCode.OK)).ReadAsync<TaskResponse>();

    private static async Task<PagedResult<TaskResponse>> ListAsync(HttpClient client, int projectId, string query = "") =>
        await (await client.GetAsync($"/api/projects/{projectId}/tasks?{query}").ShouldBe(HttpStatusCode.OK)).ReadAsync<PagedResult<TaskResponse>>();

    // Scenario 1
    [Fact]
    public async Task Manager_CreatesTask_WithSequentialKey_StatusNew_AndReporter()
    {
        var s = await SetupAsync();
        var due = DateOnly.FromDateTime(DateTime.UtcNow.AddDays(5));

        var res = await s.PmClient.PostAsJsonAsync($"/api/projects/{s.Project.Id}/tasks",
            new { title = "Build login", priority = "High", dueDate = due, labels = new[] { "auth" }, estimatedMinutes = 120 })
            .ShouldBe(HttpStatusCode.Created);
        Assert.NotNull(res.Headers.Location);
        var t1 = await res.ReadAsync<TaskResponse>();
        var t2 = await CreateTaskAsync(s.PmClient, s.Project.Id, new { title = "Second" });

        Assert.Equal($"{s.Project.Key}-1", t1.Key);
        Assert.Equal($"{s.Project.Key}-2", t2.Key);
        Assert.Equal(WorkTaskStatus.New, t1.Status);
        Assert.Equal(Priority.High, t1.Priority);
        Assert.Equal(Priority.Medium, t2.Priority);
        Assert.Equal(s.Pm.Id, t1.Reporter.Id);
        Assert.Equal(due, t1.DueDate);
        Assert.Equal(["auth"], t1.Labels);
        Assert.False(t1.IsOverdue);

        var history = await (await s.PmClient.GetAsync($"/api/tasks/{t1.Id}/history")).ReadAsync<List<HistoryEntryResponse>>();
        Assert.Single(history);
        Assert.Null(history[0].OldValue);
        Assert.Equal("New", history[0].NewValue);
    }

    [Fact]
    public async Task CreateTask_Validation()
    {
        var s = await SetupAsync();
        var res = await s.PmClient.PostAsJsonAsync($"/api/projects/{s.Project.Id}/tasks", new
        {
            title = "",
            estimatedMinutes = -1,
            startDate = "2030-05-10",
            dueDate = "2030-05-01",
            labels = Enumerable.Range(0, 11).Select(i => $"l{i}").ToArray(),
        }).ShouldBe(HttpStatusCode.BadRequest);
        var fields = await res.ErrorFieldsAsync();
        Assert.Contains("title", fields);
        Assert.Contains("estimatedMinutes", fields);

        var res2 = await s.PmClient.PostAsJsonAsync($"/api/projects/{s.Project.Id}/tasks", new
        {
            title = "ok", startDate = "2030-05-10", dueDate = "2030-05-01", labels = new[] { new string('x', 31) },
        }).ShouldBe(HttpStatusCode.BadRequest);
        var fields2 = await res2.ErrorFieldsAsync();
        Assert.Contains("dueDate", fields2);
        Assert.Contains("labels", fields2);

        // Start and due dates cannot be in the past on create; today is allowed.
        var today = DateOnly.FromDateTime(DateTime.UtcNow);
        var res3 = await s.PmClient.PostAsJsonAsync($"/api/projects/{s.Project.Id}/tasks", new
        {
            title = "late", startDate = today.AddDays(-1), dueDate = today.AddDays(-1),
        }).ShouldBe(HttpStatusCode.BadRequest);
        var fields3 = await res3.ErrorFieldsAsync();
        Assert.Contains("startDate", fields3);
        Assert.Contains("dueDate", fields3);
        await CreateTaskAsync(s.PmClient, s.Project.Id, new { title = "today", startDate = today, dueDate = today });

        // A team from another project is refused.
        var other = await SetupAsync();
        var foreignTeam = await (await other.PmClient.PostAsJsonAsync($"/api/projects/{other.Project.Id}/teams", new { name = "X" })).ReadAsync<TeamResponse>();
        await s.PmClient.PostAsJsonAsync($"/api/projects/{s.Project.Id}/tasks", new { title = "t", teamId = foreignTeam.Id })
            .ShouldBe(HttpStatusCode.BadRequest);
    }

    // Scenario 2 and 9
    [Fact]
    public async Task Assign_NotifiesAndEmails_ReassignNotifiesBoth()
    {
        var s = await SetupAsync();
        var alice = await factory.CreateUserAsync(SystemRole.Member);
        var bob = await factory.CreateUserAsync(SystemRole.Member);
        await AddMemberAsync(s.PmClient, s.Project.Id, alice.Id);
        await AddMemberAsync(s.PmClient, s.Project.Id, bob.Id);
        var task = await CreateTaskAsync(s.PmClient, s.Project.Id, new { title = "Assign me" });

        task = await AssignAsync(s.PmClient, task, alice.Id);
        Assert.Equal(alice.Id, task.Assignee?.Id);
        Assert.True(await factory.WithDbAsync(db => db.Notifications.AnyAsync(n => n.RecipientId == alice.Id && n.Type == NotificationType.TaskAssigned && n.RelatedEntityId == task.Id)));
        Assert.True(await factory.WithDbAsync(db => db.EmailOutbox.AnyAsync(e => e.Recipient == alice.Email && e.Category == EmailCategory.TaskAssignment)));

        task = await AssignAsync(s.PmClient, task, bob.Id);
        Assert.Equal(bob.Id, task.Assignee?.Id);
        Assert.True(await factory.WithDbAsync(db => db.Notifications.AnyAsync(n => n.RecipientId == bob.Id && n.Type == NotificationType.TaskReassigned)));
        Assert.True(await factory.WithDbAsync(db => db.Notifications.AnyAsync(n => n.RecipientId == alice.Id && n.Type == NotificationType.TaskUnassigned)));
        Assert.True(await factory.WithDbAsync(db => db.EmailOutbox.AnyAsync(e => e.Recipient == bob.Email && e.Category == EmailCategory.TaskReassignment)));

        task = await AssignAsync(s.PmClient, task, null);
        Assert.Null(task.Assignee);

        var history = await (await s.PmClient.GetAsync($"/api/tasks/{task.Id}/history")).ReadAsync<List<HistoryEntryResponse>>();
        Assert.Equal(["Status", "Assignment", "Assignment", "Assignment"], history.Select(h => h.Kind));
        Assert.Equal(["Assigned", "Reassigned", "Unassigned"], history.Skip(1).Select(h => h.Note));
    }

    // Scenario 3 and 4
    [Fact]
    public async Task Manager_AssignsUserOutsideProject_WhoJoinsTheProject()
    {
        var s = await SetupAsync();
        var outsider = await factory.CreateUserAsync(SystemRole.Member);
        var inactive = await factory.CreateUserAsync(SystemRole.Member);
        await s.Admin.PatchAsJsonAsync($"/api/users/{inactive.Id}/status", new { isActive = false }).ShouldBe(HttpStatusCode.NoContent);
        var task = await CreateTaskAsync(s.PmClient, s.Project.Id, new { title = "Spec" });

        await s.PmClient.PatchAsJsonAsync($"/api/tasks/{task.Id}/assignee", new { assigneeId = inactive.Id, version = task.Version })
            .ShouldBe(HttpStatusCode.BadRequest);
        task = await AssignAsync(s.PmClient, task, outsider.Id);
        Assert.Equal(outsider.Id, task.Assignee?.Id);

        var members = await (await s.PmClient.GetAsync($"/api/projects/{s.Project.Id}/members")).ReadAsync<List<MemberResponse>>();
        Assert.Contains(members, m => m.User.Id == outsider.Id);
        Assert.True(await factory.WithDbAsync(db => db.Notifications.AnyAsync(n =>
            n.RecipientId == outsider.Id && n.Type == NotificationType.ProjectMemberAdded && n.RelatedEntityId == s.Project.Id)));

        // Creating a task with an outside assignee works the same way.
        var other = await factory.CreateUserAsync(SystemRole.Member);
        var created = await CreateTaskAsync(s.PmClient, s.Project.Id, new { title = "Docs", assigneeId = other.Id });
        Assert.Equal(other.Id, created.Assignee?.Id);
        Assert.True(await factory.WithDbAsync(db => db.ProjectMembers.AnyAsync(m => m.ProjectId == s.Project.Id && m.UserId == other.Id && m.IsActive)));
    }

    [Fact]
    public async Task TeamLeader_AssignsOnlyWithinOwnTeam_AndAssigneeMustBeProjectMember()
    {
        var s = await SetupAsync();
        var (leader, leaderClient) = await factory.CreateUserClientAsync(SystemRole.TeamLeader);
        var inTeam = await factory.CreateUserAsync(SystemRole.Member);
        var outOfTeam = await factory.CreateUserAsync(SystemRole.Member);
        var outsider = await factory.CreateUserAsync(SystemRole.Member);
        foreach (var u in new[] { leader, inTeam, outOfTeam }) await AddMemberAsync(s.PmClient, s.Project.Id, u.Id);
        var team = await (await s.PmClient.PostAsJsonAsync($"/api/projects/{s.Project.Id}/teams",
            new { name = "Frontend", teamLeaderId = leader.Id })).ReadAsync<TeamResponse>();
        var other = await (await s.PmClient.PostAsJsonAsync($"/api/projects/{s.Project.Id}/teams", new { name = "Backend" })).ReadAsync<TeamResponse>();
        await leaderClient.PostAsJsonAsync($"/api/teams/{team.Id}/members", new { userId = inTeam.Id }).ShouldBe(HttpStatusCode.Created);

        // Leader creates only within own team.
        await leaderClient.PostAsJsonAsync($"/api/projects/{s.Project.Id}/tasks", new { title = "x", teamId = other.Id }).ShouldBe(HttpStatusCode.Forbidden);
        await leaderClient.PostAsJsonAsync($"/api/projects/{s.Project.Id}/tasks", new { title = "x" }).ShouldBe(HttpStatusCode.Forbidden);
        var task = await CreateTaskAsync(leaderClient, s.Project.Id, new { title = "UI", teamId = team.Id });

        await leaderClient.PatchAsJsonAsync($"/api/tasks/{task.Id}/assignee", new { assigneeId = outOfTeam.Id, version = task.Version })
            .ShouldBe(HttpStatusCode.Forbidden);
        // A Team Leader can't pull in someone outside the project (only Admins/PMs add project members).
        await leaderClient.PatchAsJsonAsync($"/api/tasks/{task.Id}/assignee", new { assigneeId = outsider.Id, version = task.Version })
            .ShouldBe(HttpStatusCode.BadRequest);
        task = await AssignAsync(leaderClient, task, inTeam.Id);
        Assert.Equal(inTeam.Id, task.Assignee?.Id);

        // Leader cannot edit a task outside own team.
        var foreignTask = await CreateTaskAsync(s.PmClient, s.Project.Id, new { title = "BE", teamId = other.Id });
        await leaderClient.PutAsJsonAsync($"/api/tasks/{foreignTask.Id}", new { title = "hack", priority = "Low", version = foreignTask.Version })
            .ShouldBe(HttpStatusCode.Forbidden);
    }

    // Scenario 5, 6, 7
    [Fact]
    public async Task StatusWorkflow_RecordsHistory_RefusesSkippingResolved_AllowsOverride_AndReopenKeepsHistory()
    {
        var s = await SetupAsync();
        var (member, memberClient) = await factory.CreateUserClientAsync(SystemRole.Member);
        await AddMemberAsync(s.PmClient, s.Project.Id, member.Id);
        var task = await CreateTaskAsync(s.PmClient, s.Project.Id, new { title = "Flow", assigneeId = member.Id });
        Assert.Equal(member.Id, task.Assignee?.Id);

        task = await SetStatusAsync(memberClient, task, WorkTaskStatus.Active);
        // Closed without Resolved is refused, even for the assignee; override flag without right is 403.
        await memberClient.PatchAsJsonAsync($"/api/tasks/{task.Id}/status", new { status = "Closed", version = task.Version }).ShouldBe(HttpStatusCode.Conflict);
        await memberClient.PatchAsJsonAsync($"/api/tasks/{task.Id}/status", new { status = "Closed", version = task.Version, @override = true }).ShouldBe(HttpStatusCode.Forbidden);

        task = await SetStatusAsync(memberClient, task, WorkTaskStatus.Resolved);
        Assert.NotNull(task.ResolvedAt);
        task = await SetStatusAsync(s.PmClient, task, WorkTaskStatus.Closed);
        task = await SetStatusAsync(s.PmClient, task, WorkTaskStatus.Active);
        Assert.Null(task.ResolvedAt);

        var history = await (await memberClient.GetAsync($"/api/tasks/{task.Id}/history")).ReadAsync<List<HistoryEntryResponse>>();
        var statuses = history.Where(h => h.Kind == "Status").Select(h => h.NewValue).ToList();
        Assert.Equal(["New", "Active", "Resolved", "Closed", "Active"], statuses);
        var resolved = history.Single(h => h.NewValue == "Resolved");
        Assert.Equal("Active", resolved.OldValue);
        Assert.Equal(member.Id, resolved.ChangedBy.Id);

        // Override: PM closes an active task directly.
        var other = await CreateTaskAsync(s.PmClient, s.Project.Id, new { title = "Override" });
        other = await SetStatusAsync(s.PmClient, other, WorkTaskStatus.Active);
        other = await SetStatusAsync(s.PmClient, other, WorkTaskStatus.Closed, @override: true);
        var otherHistory = await (await s.PmClient.GetAsync($"/api/tasks/{other.Id}/history")).ReadAsync<List<HistoryEntryResponse>>();
        Assert.Equal("override", otherHistory.Last().Note);

        // Member cannot change status of a task not assigned to them.
        var unassigned = await CreateTaskAsync(s.PmClient, s.Project.Id, new { title = "Not mine" });
        await memberClient.PatchAsJsonAsync($"/api/tasks/{unassigned.Id}/status", new { status = "ToDo", version = unassigned.Version }).ShouldBe(HttpStatusCode.Forbidden);

        Assert.True(await factory.WithDbAsync(db => db.Notifications.AnyAsync(n => n.RecipientId == member.Id && n.Type == NotificationType.TaskStatusChanged)));
    }

    // Scenario 8
    [Fact]
    public async Task List_Filters_Search_Sort_And_Paging()
    {
        var s = await SetupAsync();
        var (member, memberClient) = await factory.CreateUserClientAsync(SystemRole.Member);
        await AddMemberAsync(s.PmClient, s.Project.Id, member.Id);
        var team = await (await s.PmClient.PostAsJsonAsync($"/api/projects/{s.Project.Id}/teams", new { name = "T" })).ReadAsync<TeamResponse>();
        var today = DateOnly.FromDateTime(DateTime.UtcNow);

        var a = await CreateTaskAsync(s.PmClient, s.Project.Id, new { title = "Alpha login", priority = "Low", dueDate = today.AddDays(1), teamId = team.Id, assigneeId = member.Id });
        var b = await CreateTaskAsync(s.PmClient, s.Project.Id, new { title = "Beta report", priority = "Critical", dueDate = today.AddDays(10) });
        var c = await CreateTaskAsync(s.PmClient, s.Project.Id, new { title = "Gamma login", priority = "High", dueDate = today.AddDays(5) });
        c = await SetStatusAsync(s.PmClient, c, WorkTaskStatus.Active);

        // Members see all project tasks (FR-024).
        Assert.Equal(3, (await ListAsync(memberClient, s.Project.Id)).TotalCount);

        Assert.Equal([a.Id], (await ListAsync(s.PmClient, s.Project.Id, $"teamId={team.Id}")).Items.Select(t => t.Id));
        Assert.Equal([a.Id], (await ListAsync(memberClient, s.Project.Id, "assigneeId=me")).Items.Select(t => t.Id));
        Assert.Equal([a.Id], (await ListAsync(s.PmClient, s.Project.Id, $"assigneeId={member.Id}")).Items.Select(t => t.Id));
        Assert.Equal([b.Id, c.Id], (await ListAsync(s.PmClient, s.Project.Id, "assigneeId=none")).Items.Select(t => t.Id));
        Assert.Equal([a.Id, b.Id], (await ListAsync(s.PmClient, s.Project.Id, "status=New")).Items.Select(t => t.Id));
        Assert.Equal([a.Id, c.Id], (await ListAsync(s.PmClient, s.Project.Id, "status=New&status=Active&priority=Low&priority=High")).Items.Select(t => t.Id));
        Assert.Equal([a.Id, c.Id], (await ListAsync(s.PmClient, s.Project.Id, $"dueFrom={today:yyyy-MM-dd}&dueTo={today.AddDays(5):yyyy-MM-dd}")).Items.Select(t => t.Id));
        Assert.Equal([a.Id, c.Id], (await ListAsync(s.PmClient, s.Project.Id, "search=LOGIN")).Items.Select(t => t.Id));
        Assert.Equal([b.Id], (await ListAsync(s.PmClient, s.Project.Id, $"search={b.Key.ToLowerInvariant()}")).Items.Select(t => t.Id));

        Assert.Equal([a.Id, b.Id, c.Id], (await ListAsync(s.PmClient, s.Project.Id, "sort=key")).Items.Select(t => t.Id));
        Assert.Equal([c.Id, b.Id, a.Id], (await ListAsync(s.PmClient, s.Project.Id, "sort=-key")).Items.Select(t => t.Id));
        Assert.Equal([a.Id, c.Id, b.Id], (await ListAsync(s.PmClient, s.Project.Id, "sort=dueDate")).Items.Select(t => t.Id));
        Assert.Equal([b.Id, c.Id, a.Id], (await ListAsync(s.PmClient, s.Project.Id, "sort=-dueDate")).Items.Select(t => t.Id));
        Assert.Equal([a.Id, c.Id, b.Id], (await ListAsync(s.PmClient, s.Project.Id, "sort=priority")).Items.Select(t => t.Id));
        Assert.Equal([b.Id, c.Id, a.Id], (await ListAsync(s.PmClient, s.Project.Id, "sort=-priority")).Items.Select(t => t.Id));
        Assert.Equal([a.Id, b.Id, c.Id], (await ListAsync(s.PmClient, s.Project.Id, "sort=createdAt")).Items.Select(t => t.Id));
        Assert.Equal([c.Id, b.Id, a.Id], (await ListAsync(s.PmClient, s.Project.Id, "sort=-createdAt")).Items.Select(t => t.Id));
        Assert.Equal(c.Id, (await ListAsync(s.PmClient, s.Project.Id, "sort=-status")).Items[0].Id);
        Assert.Equal(c.Id, (await ListAsync(s.PmClient, s.Project.Id, "sort=status")).Items[2].Id);
        await s.PmClient.GetAsync($"/api/projects/{s.Project.Id}/tasks?sort=bogus").ShouldBe(HttpStatusCode.BadRequest);

        var page2 = await ListAsync(s.PmClient, s.Project.Id, "page=2&pageSize=2");
        Assert.Equal(3, page2.TotalCount);
        Assert.Equal([c.Id], page2.Items.Select(t => t.Id));

        // Outsiders cannot list.
        var (_, outsiderClient) = await factory.CreateUserClientAsync(SystemRole.Member);
        await outsiderClient.GetAsync($"/api/projects/{s.Project.Id}/tasks").ShouldBe(HttpStatusCode.NotFound);
        await outsiderClient.GetAsync($"/api/tasks/{a.Id}").ShouldBe(HttpStatusCode.NotFound);
    }

    [Fact]
    public async Task Mine_ListsOpenAssignedTasks_AcrossProjects()
    {
        var s1 = await SetupAsync();
        var s2 = await SetupAsync();
        var (member, memberClient) = await factory.CreateUserClientAsync(SystemRole.Member);
        await AddMemberAsync(s1.PmClient, s1.Project.Id, member.Id);
        await AddMemberAsync(s2.PmClient, s2.Project.Id, member.Id);
        var t1 = await CreateTaskAsync(s1.PmClient, s1.Project.Id, new { title = "one", assigneeId = member.Id });
        await CreateTaskAsync(s2.PmClient, s2.Project.Id, new { title = "two", assigneeId = member.Id });
        await CreateTaskAsync(s2.PmClient, s2.Project.Id, new { title = "not mine" });
        t1 = await SetStatusAsync(memberClient, t1, WorkTaskStatus.Active);
        await SetStatusAsync(memberClient, t1, WorkTaskStatus.Resolved);

        var mine = await (await memberClient.GetAsync("/api/tasks/mine")).ReadAsync<PagedResult<TaskResponse>>();
        Assert.Equal(["two"], mine.Items.Select(t => t.Title));
        var all = await (await memberClient.GetAsync("/api/tasks/mine?includeDone=true")).ReadAsync<PagedResult<TaskResponse>>();
        Assert.Equal(2, all.TotalCount);
    }

    [Fact]
    public async Task Update_StaleVersion409_DueDateChangeNotifies_ArchiveHides_Overdue()
    {
        var s = await SetupAsync();
        var member = await factory.CreateUserAsync(SystemRole.Member);
        await AddMemberAsync(s.PmClient, s.Project.Id, member.Id);
        var yesterday = DateOnly.FromDateTime(DateTime.UtcNow).AddDays(-1);
        var task = await CreateTaskAsync(s.PmClient, s.Project.Id, new { title = "Edit me", assigneeId = member.Id, dueDate = yesterday.AddDays(1) });
        await factory.BackdateDueDateAsync(task.Id, yesterday);
        task = await (await s.PmClient.GetAsync($"/api/tasks/{task.Id}")).ReadAsync<TaskResponse>();
        Assert.True(task.IsOverdue);

        var updated = await (await s.PmClient.PutAsJsonAsync($"/api/tasks/{task.Id}", new
        {
            title = "Edited", priority = "Critical", dueDate = yesterday.AddDays(30), labels = new[] { "a", "b" }, version = task.Version,
        }).ShouldBe(HttpStatusCode.OK)).ReadAsync<TaskResponse>();
        Assert.Equal("Edited", updated.Title);
        Assert.False(updated.IsOverdue);
        Assert.True(updated.Version > task.Version);
        Assert.True(await factory.WithDbAsync(db => db.Notifications.AnyAsync(n => n.RecipientId == member.Id && n.Type == NotificationType.TaskDueDateChanged)));

        await s.PmClient.PutAsJsonAsync($"/api/tasks/{task.Id}", new { title = "Stale", priority = "Low", version = task.Version })
            .ShouldBe(HttpStatusCode.Conflict);
        await s.PmClient.PatchAsJsonAsync($"/api/tasks/{task.Id}/status", new { status = "ToDo", version = task.Version })
            .ShouldBe(HttpStatusCode.Conflict);

        await s.PmClient.PostAsync($"/api/tasks/{task.Id}/archive", null).ShouldBe(HttpStatusCode.NoContent);
        Assert.Equal(0, (await ListAsync(s.PmClient, s.Project.Id)).TotalCount);
    }

    [Fact]
    public async Task Update_RefusesChangingDatesToThePast_ButKeepsUnchangedPastDates()
    {
        var s = await SetupAsync();
        var today = DateOnly.FromDateTime(DateTime.UtcNow);
        var task = await CreateTaskAsync(s.PmClient, s.Project.Id, new { title = "Dates", startDate = today, dueDate = today });
        await factory.BackdateDueDateAsync(task.Id, today.AddDays(-3));
        task = await (await s.PmClient.GetAsync($"/api/tasks/{task.Id}")).ReadAsync<TaskResponse>();

        Task<HttpResponseMessage> Put(object? start, object? due, string title = "Dates") =>
            s.PmClient.PutAsJsonAsync($"/api/tasks/{task.Id}", new { title, priority = "Medium", startDate = start, dueDate = due, version = task.Version });

        // Changing a date to the past is refused.
        var res = await Put(today.AddDays(-1), task.DueDate).ShouldBe(HttpStatusCode.BadRequest);
        Assert.Contains("startDate", await res.ErrorFieldsAsync());
        res = await Put(null, today.AddDays(-1)).ShouldBe(HttpStatusCode.BadRequest);
        Assert.Contains("dueDate", await res.ErrorFieldsAsync());

        // The due date cannot be before the start date.
        res = await Put(today.AddDays(5), today.AddDays(2)).ShouldBe(HttpStatusCode.BadRequest);
        Assert.Contains("dueDate", await res.ErrorFieldsAsync());

        // An unchanged past due date does not block other edits.
        var updated = await (await Put(null, task.DueDate, title: "Renamed").ShouldBe(HttpStatusCode.OK)).ReadAsync<TaskResponse>();
        Assert.Equal("Renamed", updated.Title);
        Assert.Equal(today.AddDays(-3), updated.DueDate);
    }

    [Fact]
    public async Task ProjectDetail_TaskCounts_And_CloseWithOpenTasks()
    {
        var s = await SetupAsync();
        var project = await (await s.PmClient.PatchAsJsonAsync($"/api/projects/{s.Project.Id}/status", new { status = "Active", version = s.Project.Version })
            .ShouldBe(HttpStatusCode.OK)).ReadAsync<ProjectResponse>();
        var yesterday = DateOnly.FromDateTime(DateTime.UtcNow).AddDays(-1);
        var late = await CreateTaskAsync(s.PmClient, s.Project.Id, new { title = "n", estimatedMinutes = 60 });
        await factory.BackdateDueDateAsync(late.Id, yesterday);
        var todo = await CreateTaskAsync(s.PmClient, s.Project.Id, new { title = "b", estimatedMinutes = 30 });
        await SetStatusAsync(s.PmClient, todo, WorkTaskStatus.ToDo);
        var done = await CreateTaskAsync(s.PmClient, s.Project.Id, new { title = "d" });
        done = await SetStatusAsync(s.PmClient, done, WorkTaskStatus.Active);
        await SetStatusAsync(s.PmClient, done, WorkTaskStatus.Resolved);

        var detail = await (await s.PmClient.GetAsync($"/api/projects/{s.Project.Id}")).ReadAsync<ProjectDetailResponse>();
        Assert.Equal(new TaskCounts(New: 1, ToDo: 1, Active: 0, Resolved: 1, Closed: 0, Overdue: 1), detail.TaskCounts);
        Assert.Equal(90, detail.EstimatedMinutes);

        project = project with { Version = detail.Version }; // task creation advanced NextTaskNumber
        var res = await s.PmClient.PatchAsJsonAsync($"/api/projects/{s.Project.Id}/status", new { status = "Closed", version = project.Version })
            .ShouldBe(HttpStatusCode.Conflict);
        Assert.Contains("openTaskCount", await res.Content.ReadAsStringAsync());
        await s.PmClient.PatchAsJsonAsync($"/api/projects/{s.Project.Id}/status", new { status = "Closed", version = project.Version, @override = true })
            .ShouldBe(HttpStatusCode.Conflict); // only an Admin may override (ProjectWorkflow)
        await s.Admin.PatchAsJsonAsync($"/api/projects/{s.Project.Id}/status", new { status = "Closed", version = project.Version, @override = true })
            .ShouldBe(HttpStatusCode.OK);
    }

    // Spec US2 scenario 6
    [Fact]
    public async Task RemovingMember_WithOpenTasks_Conflicts_UnlessUnassign()
    {
        var s = await SetupAsync();
        var member = await factory.CreateUserAsync(SystemRole.Member);
        await AddMemberAsync(s.PmClient, s.Project.Id, member.Id);
        var task = await CreateTaskAsync(s.PmClient, s.Project.Id, new { title = "Open", assigneeId = member.Id });

        var res = await s.PmClient.DeleteAsync($"/api/projects/{s.Project.Id}/members/{member.Id}").ShouldBe(HttpStatusCode.Conflict);
        Assert.Contains(task.Key, await res.Content.ReadAsStringAsync());

        await s.PmClient.DeleteAsync($"/api/projects/{s.Project.Id}/members/{member.Id}?openTasks=unassign").ShouldBe(HttpStatusCode.NoContent);
        var after = await (await s.PmClient.GetAsync($"/api/tasks/{task.Id}")).ReadAsync<TaskResponse>();
        Assert.Null(after.Assignee);
    }

    [Fact]
    public async Task TeamDetail_ShowsOpenTasksAndEstimates_PerMember()
    {
        var s = await SetupAsync();
        var member = await factory.CreateUserAsync(SystemRole.Member);
        await AddMemberAsync(s.PmClient, s.Project.Id, member.Id);
        var team = await (await s.PmClient.PostAsJsonAsync($"/api/projects/{s.Project.Id}/teams", new { name = "W" })).ReadAsync<TeamResponse>();
        await s.PmClient.PostAsJsonAsync($"/api/teams/{team.Id}/members", new { userId = member.Id }).ShouldBe(HttpStatusCode.Created);
        await CreateTaskAsync(s.PmClient, s.Project.Id, new { title = "a", teamId = team.Id, assigneeId = member.Id, estimatedMinutes = 45 });
        await CreateTaskAsync(s.PmClient, s.Project.Id, new { title = "b", teamId = team.Id, assigneeId = member.Id, estimatedMinutes = 15 });

        var detail = await (await s.PmClient.GetAsync($"/api/teams/{team.Id}")).ReadAsync<TeamDetailResponse>();
        var row = detail.Members.Single(m => m.User.Id == member.Id);
        Assert.Equal(2, row.OpenTasks);
        Assert.Equal(60, row.EstimatedMinutes);
    }

    [Fact]
    public async Task DemotedManager_LosesManagementRights()
    {
        var s = await SetupAsync();
        await s.Admin.PutAsJsonAsync($"/api/users/{s.Pm.Id}", new { firstName = "Demoted", lastName = "Pm", displayName = "Demoted Pm", role = "Member" })
            .ShouldBe(HttpStatusCode.OK);
        var demoted = await factory.LoginAsync(s.Pm.Email!);
        await demoted.GetAsync($"/api/projects/{s.Project.Id}").ShouldBe(HttpStatusCode.OK); // still a member
        await demoted.PostAsJsonAsync($"/api/projects/{s.Project.Id}/members", new { userId = s.Pm.Id }).ShouldBe(HttpStatusCode.Forbidden);
        await demoted.PostAsJsonAsync($"/api/projects/{s.Project.Id}/tasks", new { title = "x" }).ShouldBe(HttpStatusCode.Forbidden);
    }
}
