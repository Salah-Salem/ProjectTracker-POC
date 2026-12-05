using System.Net;
using System.Net.Http.Json;
using Microsoft.EntityFrameworkCore;

namespace ProjectTracker.IntegrationTests.Users;

/// <summary>US1 — Admin sets up people and projects.</summary>
public class US1_AdminSetupTests(TrackerFactory factory) : IClassFixture<TrackerFactory>
{
    private async Task<UserResponse> InviteAsync(HttpClient admin, SystemRole role, string? email = null)
    {
        email ??= $"invitee-{Guid.NewGuid():N}@tracker.test";
        var res = await admin.PostAsJsonAsync("/api/users",
            new { email, firstName = "Ivy", lastName = "Invitee", role = role.ToString() }).ShouldBe(HttpStatusCode.Created);
        await factory.DispatchEmailsAsync();
        return await res.ReadAsync<UserResponse>();
    }

    private async Task<HttpResponseMessage> AcceptAsync(string email, string token, string password = TestUsers.Password) =>
        await factory.CreateClient().PostAsJsonAsync("/api/auth/accept-invitation", new { email, token, newPassword = password });

    // Scenario 1
    [Fact]
    public async Task InitialAdmin_CanSignIn_WithFullAccess()
    {
        var admin = await factory.AdminClientAsync();
        await admin.GetAsync("/api/users").ShouldBe(HttpStatusCode.OK);
    }

    // Scenario 2 + invitation flow
    [Fact]
    public async Task Admin_CreatesUser_InvitationActivatesAccount_AndLinkIsSingleUse()
    {
        var admin = await factory.AdminClientAsync();
        var created = await InviteAsync(admin, SystemRole.ProjectManager);

        Assert.Equal(SystemRole.ProjectManager, created.Role);
        Assert.True(created.IsActive);
        Assert.False(created.InvitationAccepted);
        Assert.Equal("Ivy Invitee", created.DisplayName);

        // Cannot sign in before accepting.
        var early = await factory.CreateClient().PostAsJsonAsync("/api/auth/login", new { email = created.Email, password = TestUsers.Password });
        Assert.Equal(HttpStatusCode.Unauthorized, early.StatusCode);

        var token = factory.TokenFromLatestEmail(created.Email);
        await AcceptAsync(created.Email, token).ShouldBe(HttpStatusCode.NoContent);

        var pm = await factory.LoginAsync(created.Email);
        var me = await (await pm.GetAsync("/api/auth/me")).ReadAsync<UserResponse>();
        Assert.True(me.InvitationAccepted);

        await AcceptAsync(created.Email, token, "An0ther#Pass").ShouldBe(HttpStatusCode.BadRequest);
    }

    [Fact]
    public async Task Invitation_ExpiresAfter72Hours_AndCanBeResent()
    {
        var admin = await factory.AdminClientAsync();
        var created = await InviteAsync(admin, SystemRole.Member);
        var oldToken = factory.TokenFromLatestEmail(created.Email);

        factory.Clock.Advance(TimeSpan.FromHours(73));
        await AcceptAsync(created.Email, oldToken).ShouldBe(HttpStatusCode.BadRequest);
        admin = await factory.AdminClientAsync(); // the earlier access token expired with the clock jump

        await admin.PostAsync($"/api/users/{created.Id}/invitation", null).ShouldBe(HttpStatusCode.Accepted);
        await factory.DispatchEmailsAsync();
        var newToken = factory.TokenFromLatestEmail(created.Email);
        await AcceptAsync(created.Email, newToken).ShouldBe(HttpStatusCode.NoContent);

        await admin.PostAsync($"/api/users/{created.Id}/invitation", null).ShouldBe(HttpStatusCode.Conflict);
    }

    [Fact]
    public async Task CreateUser_DuplicateEmail_Returns409_AndInvalidInput_Returns400()
    {
        var admin = await factory.AdminClientAsync();
        var created = await InviteAsync(admin, SystemRole.Member);

        await admin.PostAsJsonAsync("/api/users", new { email = created.Email.ToUpperInvariant(), firstName = "A", lastName = "B", role = "Member" })
            .ShouldBe(HttpStatusCode.Conflict);

        var bad = await admin.PostAsJsonAsync("/api/users", new { email = "not-an-email", firstName = "", lastName = "B" })
            .ShouldBe(HttpStatusCode.BadRequest);
        var fields = await bad.ErrorFieldsAsync();
        Assert.Contains("email", fields);
        Assert.Contains("firstName", fields);
        Assert.Contains("role", fields);
    }

    // Scenario 3
    [Fact]
    public async Task Admin_CreatesProject_WithManager_StatusNew_AndManagerNotified()
    {
        var admin = await factory.AdminClientAsync();
        var (pm, pmClient) = await factory.CreateUserClientAsync(SystemRole.ProjectManager);

        var res = await admin.PostAsJsonAsync("/api/projects", new
        {
            name = "Website", description = "Public site", projectManagerId = pm.Id,
        }).ShouldBe(HttpStatusCode.Created);
        var project = await res.ReadAsync<ProjectResponse>();

        Assert.Equal($"P{project.Id}", project.Key);
        Assert.Equal(ProjectStatus.New, project.Status);
        Assert.Equal(pm.Id, project.ProjectManager?.Id);
        Assert.Equal($"/api/projects/{project.Id}", res.Headers.Location?.OriginalString);

        var notified = await factory.WithDbAsync(db => db.Notifications.AnyAsync(n =>
            n.RecipientId == pm.Id && n.Type == NotificationType.ProjectManagerAssigned && n.RelatedEntityId == project.Id));
        Assert.True(notified);

        // PM is a member and can see the project.
        await pmClient.GetAsync($"/api/projects/{project.Id}").ShouldBe(HttpStatusCode.OK);
    }

    // Scenario 4
    [Fact]
    public async Task CreateProject_GeneratesUniqueKeys()
    {
        var admin = await factory.AdminClientAsync();
        var pm = await factory.CreateUserAsync(SystemRole.ProjectManager);
        var a = await admin.CreateProjectAsync(pm.Id);
        var b = await admin.CreateProjectAsync(pm.Id);

        Assert.NotEqual(a.Key, b.Key);
        Assert.Equal($"P{b.Id}", b.Key);
    }

    [Fact]
    public async Task CreateProject_ManagerMustBeActiveProjectManager_AndDescriptionMax500()
    {
        var admin = await factory.AdminClientAsync();
        var member = await factory.CreateUserAsync(SystemRole.Member);
        var pm = await factory.CreateUserAsync(SystemRole.ProjectManager);

        await admin.PostAsJsonAsync("/api/projects", new { name = "X", projectManagerId = member.Id })
            .ShouldBe(HttpStatusCode.BadRequest);
        await admin.PostAsJsonAsync("/api/projects", new { name = "X", description = new string('a', 501), projectManagerId = pm.Id })
            .ShouldBe(HttpStatusCode.BadRequest);
        await admin.PostAsJsonAsync("/api/projects", new { name = "X", description = new string('a', 500), projectManagerId = pm.Id })
            .ShouldBe(HttpStatusCode.Created);
    }

    // Scenario 5
    [Theory]
    [InlineData(SystemRole.ProjectManager)]
    [InlineData(SystemRole.TeamLeader)]
    [InlineData(SystemRole.Member)]
    public async Task NonAdmin_CannotCreateProjectsOrManageUsers(SystemRole role)
    {
        var admin = await factory.AdminClientAsync();
        var (_, client) = await factory.CreateUserClientAsync(role);
        var other = await factory.CreateUserAsync(SystemRole.Member);
        var pm = await factory.CreateUserAsync(SystemRole.ProjectManager);

        await client.PostAsJsonAsync("/api/projects", new { name = "X", projectManagerId = pm.Id })
            .ShouldBe(HttpStatusCode.Forbidden);
        await client.GetAsync("/api/users").ShouldBe(HttpStatusCode.Forbidden);
        await client.PostAsJsonAsync("/api/users", new { email = "x@tracker.test", firstName = "A", lastName = "B", role = "Admin" })
            .ShouldBe(HttpStatusCode.Forbidden);
        await client.PatchAsJsonAsync($"/api/users/{other.Id}/status", new { isActive = false }).ShouldBe(HttpStatusCode.Forbidden);
        await client.PutAsJsonAsync($"/api/users/{other.Id}", new { firstName = "A", lastName = "B", displayName = "AB", role = "Admin" })
            .ShouldBe(HttpStatusCode.Forbidden);
        Assert.NotNull(admin);
    }

    // Scenario 6
    [Fact]
    public async Task DeactivatedUser_CannotSignIn_AndExistingTokenIsRejected()
    {
        var admin = await factory.AdminClientAsync();
        var (user, client) = await factory.CreateUserClientAsync(SystemRole.Member);
        await client.GetAsync("/api/auth/me").ShouldBe(HttpStatusCode.OK);

        await admin.PatchAsJsonAsync($"/api/users/{user.Id}/status", new { isActive = false }).ShouldBe(HttpStatusCode.NoContent);

        await client.GetAsync("/api/auth/me").ShouldBe(HttpStatusCode.Unauthorized);
        var login = await factory.CreateClient().PostAsJsonAsync("/api/auth/login", new { email = user.Email, password = TestUsers.Password });
        Assert.Equal(HttpStatusCode.Unauthorized, login.StatusCode);

        await admin.PatchAsJsonAsync($"/api/users/{user.Id}/status", new { isActive = true }).ShouldBe(HttpStatusCode.NoContent);
        await factory.LoginAsync(user.Email!);
    }

    // Scenario 7
    [Fact]
    public async Task LastActiveAdmin_CannotBeDeactivatedOrDemoted()
    {
        // Own factory so no other test adds admins concurrently.
        using var isolated = new TrackerFactory();
        var admin = await isolated.AdminClientAsync();
        var me = await (await admin.GetAsync("/api/auth/me")).ReadAsync<UserResponse>();

        await admin.PatchAsJsonAsync($"/api/users/{me.Id}/status", new { isActive = false }).ShouldBe(HttpStatusCode.Conflict);
        await admin.PutAsJsonAsync($"/api/users/{me.Id}", new { firstName = "S", lastName = "A", displayName = "SA", role = "Member" })
            .ShouldBe(HttpStatusCode.Conflict);

        // With a second active admin, demotion is allowed.
        var second = await isolated.CreateUserAsync(SystemRole.Admin);
        var secondClient = await isolated.LoginAsync(second.Email!);
        await secondClient.PutAsJsonAsync($"/api/users/{me.Id}", new { firstName = "S", lastName = "A", displayName = "SA", role = "Member" })
            .ShouldBe(HttpStatusCode.OK);
        await secondClient.PatchAsJsonAsync($"/api/users/{second.Id}/status", new { isActive = false }).ShouldBe(HttpStatusCode.Conflict);
    }

    [Fact]
    public async Task UserList_FiltersAndPages()
    {
        var admin = await factory.AdminClientAsync();
        var tag = Guid.NewGuid().ToString("N")[..8];
        for (var i = 0; i < 3; i++) await factory.CreateUserAsync(SystemRole.TeamLeader, $"lead{tag}{i}");
        var inactive = await factory.CreateUserAsync(SystemRole.TeamLeader, $"lead{tag}x");
        await admin.PatchAsJsonAsync($"/api/users/{inactive.Id}/status", new { isActive = false }).ShouldBe(HttpStatusCode.NoContent);

        var page = await (await admin.GetAsync($"/api/users?search=lead{tag}&role=TeamLeader&isActive=true&pageSize=2").ShouldBe(HttpStatusCode.OK))
            .ReadAsync<PagedResult<UserResponse>>();
        Assert.Equal(3, page.TotalCount);
        Assert.Equal(2, page.Items.Count);
        Assert.All(page.Items, u => Assert.Equal(SystemRole.TeamLeader, u.Role));

        await admin.GetAsync("/api/users?pageSize=500").ShouldBe(HttpStatusCode.BadRequest);
    }

    [Fact]
    public async Task GetUser_VisibleToSelfAdminAndProjectMates_Only()
    {
        var admin = await factory.AdminClientAsync();
        var (project, pm, pmClient) = await factory.CreateProjectWithPmAsync(admin);
        var (stranger, strangerClient) = await factory.CreateUserClientAsync(SystemRole.Member);

        await admin.GetAsync($"/api/users/{pm.Id}").ShouldBe(HttpStatusCode.OK);
        await pmClient.GetAsync($"/api/users/{pm.Id}").ShouldBe(HttpStatusCode.OK);
        await strangerClient.GetAsync($"/api/users/{pm.Id}").ShouldBe(HttpStatusCode.NotFound);
        await pmClient.GetAsync($"/api/users/{stranger.Id}").ShouldBe(HttpStatusCode.NotFound);
        Assert.True(project.Id > 0);
    }

    [Fact]
    public async Task AdminActions_AreAudited()
    {
        var admin = await factory.AdminClientAsync();
        var created = await InviteAsync(admin, SystemRole.Member);
        await admin.PutAsJsonAsync($"/api/users/{created.Id}", new { firstName = "Ivy", lastName = "I", displayName = "Ivy", role = "TeamLeader" })
            .ShouldBe(HttpStatusCode.OK);
        await admin.PatchAsJsonAsync($"/api/users/{created.Id}/status", new { isActive = false }).ShouldBe(HttpStatusCode.NoContent);

        var actions = await factory.WithDbAsync(db => db.AuditLogs.Where(a => a.EntityId == created.Id).Select(a => a.Action).ToListAsync());
        Assert.Contains("user.created", actions);
        Assert.Contains("user.role_changed", actions);
        Assert.Contains("user.deactivated", actions);
    }

    [Fact]
    public async Task ProjectList_IsScoped_ManagerSeesOnlyOwn()
    {
        var admin = await factory.AdminClientAsync();
        var (mine, _, pmClient) = await factory.CreateProjectWithPmAsync(admin);
        var (other, _, _) = await factory.CreateProjectWithPmAsync(admin);

        var pmPage = await (await pmClient.GetAsync("/api/projects?pageSize=100")).ReadAsync<PagedResult<ProjectResponse>>();
        Assert.Contains(pmPage.Items, p => p.Id == mine.Id);
        Assert.DoesNotContain(pmPage.Items, p => p.Id == other.Id);
        await pmClient.GetAsync($"/api/projects/{other.Id}").ShouldBe(HttpStatusCode.NotFound);

        var adminPage = await (await admin.GetAsync($"/api/projects?search={mine.Key}")).ReadAsync<PagedResult<ProjectResponse>>();
        Assert.Single(adminPage.Items);
    }

    [Fact]
    public async Task Manager_UpdatesOwnProject_CannotChangeManager_StaleVersionConflicts()
    {
        var admin = await factory.AdminClientAsync();
        var (project, _, pmClient) = await factory.CreateProjectWithPmAsync(admin);
        var otherPm = await factory.CreateUserAsync(SystemRole.ProjectManager);

        var res = await pmClient.PutAsJsonAsync($"/api/projects/{project.Id}",
            new { name = "Renamed", version = project.Version }).ShouldBe(HttpStatusCode.OK);
        var updated = await res.ReadAsync<ProjectResponse>();
        Assert.Equal("Renamed", updated.Name);
        Assert.Equal(project.Version + 1, updated.Version);

        await pmClient.PutAsJsonAsync($"/api/projects/{project.Id}",
            new { name = "Again", version = project.Version }).ShouldBe(HttpStatusCode.Conflict);

        await pmClient.PutAsJsonAsync($"/api/projects/{project.Id}",
            new { name = "X", projectManagerId = otherPm.Id, version = updated.Version }).ShouldBe(HttpStatusCode.Forbidden);

        // Admin can reassign the manager.
        var reassigned = await (await admin.PutAsJsonAsync($"/api/projects/{project.Id}",
            new { name = "X", projectManagerId = otherPm.Id, version = updated.Version }).ShouldBe(HttpStatusCode.OK))
            .ReadAsync<ProjectResponse>();
        Assert.Equal(otherPm.Id, reassigned.ProjectManager?.Id);
    }

    [Fact]
    public async Task OtherManager_CannotUpdateProject()
    {
        var admin = await factory.AdminClientAsync();
        var (project, _, _) = await factory.CreateProjectWithPmAsync(admin);
        var (_, otherPmClient) = await factory.CreateUserClientAsync(SystemRole.ProjectManager);

        await otherPmClient.PutAsJsonAsync($"/api/projects/{project.Id}",
            new { name = "Hijack", version = project.Version }).ShouldBe(HttpStatusCode.NotFound);
    }

    [Fact]
    public async Task ProjectStatus_Workflow_AndArchive()
    {
        var admin = await factory.AdminClientAsync();
        var (project, pm, pmClient) = await factory.CreateProjectWithPmAsync(admin);

        var active = await (await pmClient.PatchAsJsonAsync($"/api/projects/{project.Id}/status",
            new { status = "Active", version = project.Version }).ShouldBe(HttpStatusCode.OK)).ReadAsync<ProjectResponse>();
        Assert.Equal(ProjectStatus.Active, active.Status);

        await pmClient.PatchAsJsonAsync($"/api/projects/{project.Id}/status",
            new { status = "New", version = active.Version }).ShouldBe(HttpStatusCode.Conflict);

        var closed = await (await pmClient.PatchAsJsonAsync($"/api/projects/{project.Id}/status",
            new { status = "Closed", version = active.Version }).ShouldBe(HttpStatusCode.OK)).ReadAsync<ProjectResponse>();
        Assert.NotNull(closed.CompletedAt);

        // Reopen is Admin-only.
        await pmClient.PatchAsJsonAsync($"/api/projects/{project.Id}/status",
            new { status = "Active", version = closed.Version }).ShouldBe(HttpStatusCode.Forbidden);

        await pmClient.PostAsync($"/api/projects/{project.Id}/archive", null).ShouldBe(HttpStatusCode.Forbidden);
        await admin.PostAsync($"/api/projects/{project.Id}/archive", null).ShouldBe(HttpStatusCode.NoContent);

        var archived = await (await admin.GetAsync($"/api/projects/{project.Id}")).ReadAsync<ProjectDetailResponse>();
        Assert.True(archived.IsArchived);
        Assert.Equal(ProjectStatus.Archived, archived.Status);
        await admin.PutAsJsonAsync($"/api/projects/{project.Id}", new { name = "Z", version = archived.Version })
            .ShouldBe(HttpStatusCode.Conflict);

        var listed = await (await admin.GetAsync($"/api/projects?search={project.Key}")).ReadAsync<PagedResult<ProjectResponse>>();
        Assert.Empty(listed.Items);
        listed = await (await admin.GetAsync($"/api/projects?search={project.Key}&includeArchived=true")).ReadAsync<PagedResult<ProjectResponse>>();
        Assert.Single(listed.Items);

        var audited = await factory.WithDbAsync(db => db.AuditLogs.CountAsync(a => a.EntityType == "Project" && a.EntityId == project.Id.ToString()));
        Assert.True(audited >= 4);
        Assert.NotNull(pm);
    }

    [Fact]
    public async Task ProjectCannotBecomeActive_WithoutActiveManager()
    {
        var admin = await factory.AdminClientAsync();
        var (project, pm, _) = await factory.CreateProjectWithPmAsync(admin);
        await admin.PatchAsJsonAsync($"/api/users/{pm.Id}/status", new { isActive = false }).ShouldBe(HttpStatusCode.NoContent);

        await admin.PatchAsJsonAsync($"/api/projects/{project.Id}/status", new { status = "Active", version = project.Version })
            .ShouldBe(HttpStatusCode.Conflict);
    }
}
