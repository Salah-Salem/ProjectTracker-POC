using System.Net;
using System.Net.Http.Json;
using System.Text.Json;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;

namespace ProjectTracker.IntegrationTests.Notifications;

/// <summary>US6 — Stay informed through notifications and email.</summary>
public class US6_NotificationTests(TrackerFactory factory) : IClassFixture<TrackerFactory>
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

    private static async Task<NotificationPage> InboxAsync(HttpClient client, string query = "") =>
        await (await client.GetAsync($"/api/notifications?{query}").ShouldBe(HttpStatusCode.OK)).ReadAsync<NotificationPage>();

    private Task<List<string>> RecipientsOfAsync(NotificationType type, int entityId) =>
        factory.WithDbAsync(db => db.Notifications.Where(n => n.Type == type && n.RelatedEntityId == entityId).Select(n => n.RecipientId).ToListAsync());

    // Scenario 1: one table of events → recipients, actor never notified.
    [Fact]
    public async Task EveryEvent_NotifiesAffectedUsers_ButNeverTheActor()
    {
        var s = await SetupAsync();
        var (leader, _) = await MemberAsync(s, SystemRole.TeamLeader);
        var (alice, aliceClient) = await MemberAsync(s);
        var (bob, _) = await MemberAsync(s);
        var team = await (await s.PmClient.PostAsJsonAsync($"/api/projects/{s.Project.Id}/teams", new { name = "N", teamLeaderId = leader.Id })).ReadAsync<TeamResponse>();
        await s.PmClient.PostAsJsonAsync($"/api/teams/{team.Id}/members", new { userId = alice.Id }).ShouldBe(HttpStatusCode.Created);

        var task = await CreateTaskAsync(s.PmClient, s.Project.Id, new { title = "Notify", teamId = team.Id, assigneeId = alice.Id });
        task = await (await s.PmClient.PatchAsJsonAsync($"/api/tasks/{task.Id}/assignee", new { assigneeId = bob.Id, version = task.Version })).ReadAsync<TaskResponse>();
        task = await (await s.PmClient.PatchAsJsonAsync($"/api/tasks/{task.Id}/status", new { status = "ToDo", version = task.Version })).ReadAsync<TaskResponse>();
        task = await (await s.PmClient.PutAsJsonAsync($"/api/tasks/{task.Id}", new { title = "Notify", priority = "High", teamId = team.Id, dueDate = "2030-01-01", version = task.Version })).ReadAsync<TaskResponse>();
        await aliceClient.PostAsJsonAsync($"/api/tasks/{task.Id}/comments", new { content = "hi" }).ShouldBe(HttpStatusCode.Created);
        var selfTask = await CreateTaskAsync(s.PmClient, s.Project.Id, new { title = "Self", teamId = team.Id, allowSelfAssignment = true });
        await aliceClient.PostAsync($"/api/tasks/{selfTask.Id}/self-assign", null).ShouldBe(HttpStatusCode.OK);

        var expected = new (NotificationType Type, int EntityId, string[] Recipients)[]
        {
            (NotificationType.TaskAssigned, task.Id, [alice.Id]),
            (NotificationType.TaskReassigned, task.Id, [bob.Id]),
            (NotificationType.TaskUnassigned, task.Id, [alice.Id]),
            (NotificationType.TaskStatusChanged, task.Id, [bob.Id]),            // reporter is the actor
            (NotificationType.TaskDueDateChanged, task.Id, [bob.Id]),
            (NotificationType.TaskCommented, task.Id, [bob.Id, s.Pm.Id, leader.Id]), // author alice excluded; team leader included
            (NotificationType.TaskSelfAssigned, selfTask.Id, [s.Pm.Id, leader.Id]),
            (NotificationType.ProjectMemberAdded, s.Project.Id, [leader.Id, alice.Id, bob.Id]),
            (NotificationType.TeamMemberAdded, s.Project.Id, [alice.Id]),
        };
        foreach (var (type, entityId, recipients) in expected)
        {
            var actual = await RecipientsOfAsync(type, entityId);
            Assert.True(recipients.Order().SequenceEqual(actual.Order()), $"{type}: expected [{string.Join(",", recipients)}] got [{string.Join(",", actual)}]");
        }

        // Project status change notifies members except the actor.
        var project = await (await s.PmClient.GetAsync($"/api/projects/{s.Project.Id}")).ReadAsync<ProjectDetailResponse>();
        await s.PmClient.PatchAsJsonAsync($"/api/projects/{s.Project.Id}/status", new { status = "OnHold", version = project.Version }).ShouldBe(HttpStatusCode.OK);
        var held = await RecipientsOfAsync(NotificationType.ProjectStatusChanged, s.Project.Id);
        Assert.Equal(new[] { leader.Id, alice.Id, bob.Id }.Order(), held.Order());

        // Removal notifications.
        // Leaving the team also leaves the project; Alice still has an open task, so it is unassigned explicitly.
        await s.PmClient.DeleteAsync($"/api/teams/{team.Id}/members/{alice.Id}?openTasks=unassign").ShouldBe(HttpStatusCode.NoContent);
        Assert.Contains(alice.Id, await RecipientsOfAsync(NotificationType.TeamMemberRemoved, s.Project.Id));
        Assert.Contains(alice.Id, await RecipientsOfAsync(NotificationType.ProjectMemberRemoved, s.Project.Id));

        // actionRoute points at the related entity.
        var inbox = await InboxAsync(aliceClient);
        Assert.Contains(inbox.Items, n => n.RelatedEntityType == "Task" && n.ActionRoute == $"/tasks/{task.Id}");
        Assert.Contains(inbox.Items, n => n.RelatedEntityType == "Project" && n.ActionRoute == $"/projects/{s.Project.Id}");
    }

    // Scenario 2 and 3
    [Fact]
    public async Task Inbox_NewestFirst_Paged_UnreadCount_ReadOne_ReadAll()
    {
        var s = await SetupAsync();
        var (member, memberClient) = await MemberAsync(s);
        for (var i = 1; i <= 3; i++)
            await CreateTaskAsync(s.PmClient, s.Project.Id, new { title = $"T{i}", assigneeId = member.Id });

        // 1 membership + 3 assignments.
        var page = await InboxAsync(memberClient, "pageSize=2");
        Assert.Equal(4, page.TotalCount);
        Assert.Equal(4, page.UnreadCount);
        Assert.Equal(2, page.Items.Count);
        Assert.Contains("T3", page.Items[0].Message);
        Assert.True(page.Items[0].CreatedAt >= page.Items[1].CreatedAt);

        var count = await (await memberClient.GetAsync("/api/notifications/unread-count")).ReadAsync<JsonElement>();
        Assert.Equal(4, count.GetProperty("count").GetInt32());

        await memberClient.PatchAsync($"/api/notifications/{page.Items[0].Id}/read", null).ShouldBe(HttpStatusCode.NoContent);
        Assert.Equal(3, (await InboxAsync(memberClient, "unreadOnly=true")).TotalCount);

        // Another user's notification is not found.
        var pmInbox = await InboxAsync(s.PmClient);
        await memberClient.PatchAsync($"/api/notifications/{pmInbox.Items[0].Id}/read", null).ShouldBe(HttpStatusCode.NotFound);

        await memberClient.PatchAsync("/api/notifications/read-all", null).ShouldBe(HttpStatusCode.NoContent);
        var after = await InboxAsync(memberClient);
        Assert.Equal(0, after.UnreadCount);
        Assert.All(after.Items, n => Assert.NotNull(n.ReadAt));
    }

    // Scenario 4
    [Fact]
    public async Task AssignmentEmail_Delivered_WithProjectTaskDueDateAndLink_AndRetriedOnFailure()
    {
        var s = await SetupAsync();
        var (member, _) = await MemberAsync(s);
        await factory.DispatchEmailsAsync(); // flush earlier mail

        factory.Emails.Fail = true;
        try
        {
            // The business action still succeeds while delivery fails (SC-007).
            var task = await CreateTaskAsync(s.PmClient, s.Project.Id, new { title = "Mail me", assigneeId = member.Id, dueDate = "2030-05-01" });
            var messageId = await factory.WithDbAsync(db => db.EmailOutbox
                .Where(m => m.Recipient == member.Email && m.Category == EmailCategory.TaskAssignment).Select(m => m.Id).SingleAsync());

            await factory.DispatchEmailsAsync();
            var failed = await factory.WithDbAsync(db => db.EmailOutbox.SingleAsync(m => m.Id == messageId));
            Assert.Equal(EmailStatus.Pending, failed.Status);
            Assert.Equal(1, failed.RetryCount);
            Assert.NotNull(failed.LastError);

            for (var i = 0; i < EmailOutboxMessage.MaxAttempts; i++)
            {
                factory.Clock.Advance(TimeSpan.FromMinutes(10));
                await factory.DispatchEmailsAsync();
            }
            Assert.Equal(EmailStatus.Failed, (await factory.WithDbAsync(db => db.EmailOutbox.SingleAsync(m => m.Id == messageId))).Status);

            // A new assignment is delivered once the sender recovers.
            factory.Emails.Fail = false;
            var pmClient = await factory.LoginAsync(s.Pm.Email!);
            var task2 = await CreateTaskAsync(pmClient, s.Project.Id, new { title = "Second mail", assigneeId = member.Id, dueDate = "2030-06-15" });
            await factory.DispatchEmailsAsync();
            var mail = factory.Emails.To(member.Email!).Last();
            Assert.Contains(task2.Key, mail.Subject);
            Assert.Contains(s.Project.Name, mail.HtmlBody);
            Assert.Contains("Saturday, June 15, 2030", mail.HtmlBody); // formatted for the reader, not ISO
            Assert.Contains("dir=\"ltr\"", mail.HtmlBody);
            Assert.Contains($"http://tracker.test/tasks/{task2.Id}", mail.HtmlBody);
            _ = task;
        }
        finally
        {
            factory.Emails.Fail = false;
        }
    }

    [Fact]
    public async Task Mentions_NotifyMentionedProjectMembersOnce_AndIgnoreOutsiders()
    {
        var s = await SetupAsync();
        var (alice, aliceClient) = await MemberAsync(s);
        var (bob, _) = await MemberAsync(s);
        var (carol, _) = await MemberAsync(s);
        var (outsider, _) = await factory.CreateUserClientAsync(SystemRole.Member);
        var task = await CreateTaskAsync(s.PmClient, s.Project.Id, new { title = "Mentions", assigneeId = bob.Id });

        var content = $"@[Bob]({bob.Id}) and @[Out]({outsider.Id}) and @[Me]({alice.Id}) please check, @[Bob]({bob.Id})";
        var comment = await (await aliceClient.PostAsJsonAsync($"/api/tasks/{task.Id}/comments", new { content })
            .ShouldBe(HttpStatusCode.Created)).ReadAsync<CommentResponse>();
        Assert.Equal(content, comment.Content);

        // Bob (assignee) is mentioned: one mention, no plain "commented" notification. The author and outsiders get nothing.
        Assert.Equal([bob.Id], await RecipientsOfAsync(NotificationType.TaskMentioned, task.Id));
        Assert.Equal([s.Pm.Id], await RecipientsOfAsync(NotificationType.TaskCommented, task.Id));
        var mention = await factory.WithDbAsync(db => db.Notifications.SingleAsync(n => n.Type == NotificationType.TaskMentioned && n.RelatedEntityId == task.Id));
        Assert.Contains("@Bob and @Out and @Me please check", mention.Message);

        // Editing notifies only people newly mentioned.
        await aliceClient.PutAsJsonAsync($"/api/comments/{comment.Id}", new { content = content + $" cc @[Carol]({carol.Id})" }).ShouldBe(HttpStatusCode.OK);
        Assert.Equal(new[] { bob.Id, carol.Id }.Order(), (await RecipientsOfAsync(NotificationType.TaskMentioned, task.Id)).Order());
    }

    // Scenario 5
    [Fact]
    public async Task ReminderJob_OnePerTaskPerDay_DueSoonAndOverdue()
    {
        var s = await SetupAsync();
        var (member, _) = await MemberAsync(s);
        var today = DateOnly.FromDateTime(factory.Clock.GetUtcNow().UtcDateTime);
        var dueToday = await CreateTaskAsync(s.PmClient, s.Project.Id, new { title = "Due today", assigneeId = member.Id, dueDate = today });
        var overdue = await CreateTaskAsync(s.PmClient, s.Project.Id, new { title = "Late", assigneeId = member.Id });
        await factory.BackdateDueDateAsync(overdue.Id, today.AddDays(-2));
        var later = await CreateTaskAsync(s.PmClient, s.Project.Id, new { title = "Later", assigneeId = member.Id, dueDate = today.AddDays(10) });
        var done = await CreateTaskAsync(s.PmClient, s.Project.Id, new { title = "Done", assigneeId = member.Id });
        await factory.BackdateDueDateAsync(done.Id, today.AddDays(-1));
        done = await (await s.PmClient.GetAsync($"/api/tasks/{done.Id}")).ReadAsync<TaskResponse>();
        done = await (await s.PmClient.PatchAsJsonAsync($"/api/tasks/{done.Id}/status", new { status = "Active", version = done.Version })).ReadAsync<TaskResponse>();
        await s.PmClient.PatchAsJsonAsync($"/api/tasks/{done.Id}/status", new { status = "Resolved", version = done.Version }).ShouldBe(HttpStatusCode.OK);

        var job = factory.Services.GetRequiredService<DueDateReminderJob>();
        await job.RunOnceAsync();
        await job.RunOnceAsync(); // same day: idempotent

        Assert.Equal(1, await factory.WithDbAsync(db => db.Notifications.CountAsync(n => n.RecipientId == member.Id && n.Type == NotificationType.TaskDueSoon && n.RelatedEntityId == dueToday.Id)));
        Assert.Equal(1, await factory.WithDbAsync(db => db.Notifications.CountAsync(n => n.RecipientId == member.Id && n.Type == NotificationType.TaskOverdue && n.RelatedEntityId == overdue.Id)));
        Assert.False(await factory.WithDbAsync(db => db.Notifications.AnyAsync(n => n.RelatedEntityId == later.Id && (n.Type == NotificationType.TaskDueSoon || n.Type == NotificationType.TaskOverdue))));
        Assert.False(await factory.WithDbAsync(db => db.Notifications.AnyAsync(n => n.RelatedEntityId == done.Id && n.Type == NotificationType.TaskOverdue)));
        Assert.Equal(2, await factory.WithDbAsync(db => db.EmailOutbox.CountAsync(m => m.Recipient == member.Email && m.Category == EmailCategory.DueDateReminder)));

        // Next day the overdue task is reminded again.
        factory.Clock.Advance(TimeSpan.FromDays(1));
        await job.RunOnceAsync();
        Assert.Equal(2, await factory.WithDbAsync(db => db.Notifications.CountAsync(n => n.RelatedEntityId == overdue.Id && n.Type == NotificationType.TaskOverdue)));
    }

    // Scenario 6
    [Fact]
    public async Task Admin_DisablesNonEssentialCategory_EssentialRefused_AuditListed()
    {
        var s = await SetupAsync();
        try
        {
            await s.Admin.PutAsJsonAsync("/api/admin/email-settings", new { disabledCategories = new[] { "TaskAssignment" } }).ShouldBe(HttpStatusCode.BadRequest);
            await s.PmClient.PutAsJsonAsync("/api/admin/email-settings", new { disabledCategories = Array.Empty<string>() }).ShouldBe(HttpStatusCode.Forbidden);

            var saved = await (await s.Admin.PutAsJsonAsync("/api/admin/email-settings", new { disabledCategories = new[] { "ProjectMembership" } })
                .ShouldBe(HttpStatusCode.OK)).ReadAsync<EmailSettingsResponse>();
            Assert.Equal([EmailCategory.ProjectMembership], saved.DisabledCategories);
            var read = await (await s.Admin.GetAsync("/api/admin/email-settings")).ReadAsync<EmailSettingsResponse>();
            Assert.Equal([EmailCategory.ProjectMembership], read.DisabledCategories);

            var (member, _) = await MemberAsync(s);
            Assert.False(await factory.WithDbAsync(db => db.EmailOutbox.AnyAsync(m => m.Recipient == member.Email && m.Category == EmailCategory.ProjectMembership)));
            // In-app notification still created.
            Assert.True(await factory.WithDbAsync(db => db.Notifications.AnyAsync(n => n.RecipientId == member.Id && n.Type == NotificationType.ProjectMemberAdded)));
            // Essential email still sent.
            await CreateTaskAsync(s.PmClient, s.Project.Id, new { title = "Essential", assigneeId = member.Id });
            Assert.True(await factory.WithDbAsync(db => db.EmailOutbox.AnyAsync(m => m.Recipient == member.Email && m.Category == EmailCategory.TaskAssignment)));

            // Audit log: Admin only, newest first, filters.
            var audit = await (await s.Admin.GetAsync($"/api/admin/audit-logs?entityType=Project&entityId={s.Project.Id}")).ReadAsync<PagedResult<AuditEntryResponse>>();
            Assert.Contains(audit.Items, a => a.Action == "project.member_added");
            Assert.Equal("project.member_added", audit.Items[0].Action);
            Assert.Contains(audit.Items, a => a.Action == "project.created" && a.NewValues is not null);
            var byActor = await (await s.Admin.GetAsync($"/api/admin/audit-logs?actorId={s.Pm.Id}&from=2000-01-01")).ReadAsync<PagedResult<AuditEntryResponse>>();
            Assert.All(byActor.Items, a => Assert.Equal(s.Pm.Id, a.Actor?.Id));
            Assert.True(await factory.WithDbAsync(db => db.AuditLogs.AnyAsync(a => a.Action == "email_settings.updated")));
            await s.PmClient.GetAsync("/api/admin/audit-logs").ShouldBe(HttpStatusCode.Forbidden);
        }
        finally
        {
            await s.Admin.PutAsJsonAsync("/api/admin/email-settings", new { disabledCategories = Array.Empty<string>() });
        }
    }
}
