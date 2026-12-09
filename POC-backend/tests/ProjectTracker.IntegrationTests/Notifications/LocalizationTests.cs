using System.Net;
using System.Net.Http.Json;
using Microsoft.EntityFrameworkCore;

namespace ProjectTracker.IntegrationTests.Notifications;

/// <summary>Arabic names on the profile, emails in the recipient's site language, notifications the web app can translate.</summary>
public class LocalizationTests(TrackerFactory factory) : IClassFixture<TrackerFactory>
{
    private static HttpClient InArabic(HttpClient client)
    {
        client.DefaultRequestHeaders.AcceptLanguage.ParseAdd("ar");
        return client;
    }

    [Fact]
    public async Task Profile_SavesArabicNames_AndSiteLanguage()
    {
        var (_, client) = await factory.CreateUserClientAsync(SystemRole.Member);
        var updated = await (await client.PutAsJsonAsync("/api/users/me/profile", new
        {
            firstName = "Mona", lastName = "Lisa", firstNameAr = " منى ", lastNameAr = "ليزا", displayName = "Mona L",
        }).ShouldBe(HttpStatusCode.OK)).ReadAsync<UserResponse>();
        Assert.Equal("منى", updated.FirstNameAr);
        Assert.Equal("ليزا", updated.LastNameAr);

        await client.PutAsJsonAsync("/api/users/me/language", new { language = "ar" }).ShouldBe(HttpStatusCode.NoContent);
        Assert.Equal("ar", (await (await client.GetAsync("/api/users/me/profile")).ReadAsync<UserResponse>()).PreferredLanguage);
        await client.PutAsJsonAsync("/api/users/me/language", new { language = "fr" }).ShouldBe(HttpStatusCode.BadRequest);
    }

    [Fact]
    public async Task SigningIn_RemembersTheSiteLanguage()
    {
        var user = await factory.CreateUserAsync(SystemRole.Member);
        var anonymous = InArabic(factory.CreateClient());
        await anonymous.PostAsJsonAsync("/api/auth/login", new { email = user.Email, password = TestUsers.Password }).ShouldBe(HttpStatusCode.OK);
        Assert.Equal("ar", await factory.WithDbAsync(db => db.Users.Where(u => u.Id == user.Id).Select(u => u.PreferredLanguage).SingleAsync()));
    }

    [Fact]
    public async Task AssignmentEmail_IsWrittenInTheAssigneesLanguage_WithTheirArabicName()
    {
        var admin = await factory.AdminClientAsync();
        var (project, _, pmClient) = await factory.CreateProjectWithPmAsync(admin);
        var (member, memberClient) = await factory.CreateUserClientAsync(SystemRole.Member);
        await pmClient.PostAsJsonAsync($"/api/projects/{project.Id}/members", new { userId = member.Id }).ShouldBe(HttpStatusCode.Created);
        await memberClient.PutAsJsonAsync("/api/users/me/profile", new
        {
            firstName = member.FirstName, lastName = member.LastName, displayName = member.DisplayName, firstNameAr = "منى", lastNameAr = "سالم",
        }).ShouldBe(HttpStatusCode.OK);
        await memberClient.PutAsJsonAsync("/api/users/me/language", new { language = "ar" }).ShouldBe(HttpStatusCode.NoContent);
        await factory.DispatchEmailsAsync();

        // The PM uses the site in English; the email follows the assignee's language.
        var task = await (await pmClient.PostAsJsonAsync($"/api/projects/{project.Id}/tasks",
            new { title = "Translate me", assigneeId = member.Id, priority = "High", dueDate = "2030-06-15" })
            .ShouldBe(HttpStatusCode.Created)).ReadAsync<TaskResponse>();
        Assert.Equal("ar", await factory.WithDbAsync(db => db.EmailOutbox
            .Where(m => m.Recipient == member.Email && m.Category == EmailCategory.TaskAssignment).Select(m => m.Language).SingleAsync()));
        await factory.DispatchEmailsAsync();

        var mail = factory.Emails.To(member.Email!).Last();
        Assert.StartsWith("أُسندت إليك المهمة", mail.Subject);
        Assert.Contains(task.Key, mail.Subject);
        Assert.Contains("dir=\"rtl\"", mail.HtmlBody);
        Assert.Contains("lang=\"ar\"", mail.HtmlBody);
        Assert.Contains("مرحبًا منى سالم", mail.HtmlBody);   // Arabic name in an Arabic email
        Assert.Contains("عالية", mail.HtmlBody);            // priority High
        Assert.Contains("يونيو", mail.HtmlBody);            // June, Gregorian calendar
        Assert.Contains("عرض المهمة", mail.HtmlBody);       // button label
        Assert.Contains($"http://tracker.test/tasks/{task.Id}", mail.HtmlBody);
        Assert.DoesNotContain("{{", mail.HtmlBody);
    }

    [Fact]
    public async Task ForgotPassword_UsesTheLanguageTheSiteIsShownIn()
    {
        var user = await factory.CreateUserAsync(SystemRole.Member);
        await factory.DispatchEmailsAsync();
        await InArabic(factory.CreateClient()).PostAsJsonAsync("/api/auth/forgot-password", new { email = user.Email }).ShouldBe(HttpStatusCode.Accepted);
        await factory.DispatchEmailsAsync();

        var mail = factory.Emails.To(user.Email!).Last();
        Assert.Equal("إعادة تعيين كلمة المرور في متتبع المشاريع", mail.Subject);
        Assert.Contains("dir=\"rtl\"", mail.HtmlBody);

        await factory.CreateClient().PostAsJsonAsync("/api/auth/forgot-password", new { email = user.Email }).ShouldBe(HttpStatusCode.Accepted);
        await factory.DispatchEmailsAsync();
        Assert.Equal("Reset your Project Tracker password", factory.Emails.To(user.Email!).Last().Subject);
    }

    [Fact]
    public async Task Notifications_CarryTheValuesNeededToTranslateThem()
    {
        var admin = await factory.AdminClientAsync();
        var (project, pm, pmClient) = await factory.CreateProjectWithPmAsync(admin);
        var (member, memberClient) = await factory.CreateUserClientAsync(SystemRole.Member);
        await pmClient.PostAsJsonAsync($"/api/projects/{project.Id}/members", new { userId = member.Id }).ShouldBe(HttpStatusCode.Created);
        var task = await (await pmClient.PostAsJsonAsync($"/api/projects/{project.Id}/tasks", new { title = "Data", assigneeId = member.Id })
            .ShouldBe(HttpStatusCode.Created)).ReadAsync<TaskResponse>();
        await pmClient.PatchAsJsonAsync($"/api/tasks/{task.Id}/status", new { status = "ToDo", version = task.Version }).ShouldBe(HttpStatusCode.OK);

        var inbox = await (await memberClient.GetAsync("/api/notifications")).ReadAsync<NotificationPage>();
        var assigned = inbox.Items.Single(n => n.Type == NotificationType.TaskAssigned);
        Assert.Equal(task.Key, assigned.Data!["taskKey"]);
        Assert.Equal("Data", assigned.Data["taskTitle"]);
        Assert.Equal(project.Name, assigned.Data["projectName"]);
        var status = inbox.Items.Single(n => n.Type == NotificationType.TaskStatusChanged);
        Assert.Equal("New", status.Data!["from"]);
        Assert.Equal("ToDo", status.Data["to"]);
        var added = inbox.Items.Single(n => n.Type == NotificationType.ProjectMemberAdded);
        Assert.Equal(project.Key, added.Data!["projectKey"]);
        _ = pm;
    }
}
