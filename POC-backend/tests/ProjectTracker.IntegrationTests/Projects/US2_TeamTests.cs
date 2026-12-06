using System.Net;
using System.Net.Http.Json;
using Microsoft.EntityFrameworkCore;

namespace ProjectTracker.IntegrationTests.Projects;

/// <summary>US2 — Project Manager builds the project team.</summary>
public class US2_TeamTests(TrackerFactory factory) : IClassFixture<TrackerFactory>
{
    private async Task<(ProjectResponse Project, AppUser Pm, HttpClient PmClient)> SetupAsync()
    {
        var admin = await factory.AdminClientAsync();
        return await factory.CreateProjectWithPmAsync(admin);
    }

    // Scenario 1
    [Fact]
    public async Task Manager_AddsActiveUser_AsMember_AndUserIsNotified()
    {
        var (project, _, pmClient) = await SetupAsync();
        var user = await factory.CreateUserAsync(SystemRole.Member);

        var res = await pmClient.PostAsJsonAsync($"/api/projects/{project.Id}/members", new { userId = user.Id })
            .ShouldBe(HttpStatusCode.Created);
        var member = await res.ReadAsync<MemberResponse>();
        Assert.Equal(user.Id, member.User.Id);

        var members = await (await pmClient.GetAsync($"/api/projects/{project.Id}/members")).ReadAsync<List<MemberResponse>>();
        Assert.Contains(members, m => m.User.Id == user.Id);

        Assert.True(await factory.WithDbAsync(db => db.Notifications.AnyAsync(n =>
            n.RecipientId == user.Id && n.Type == NotificationType.ProjectMemberAdded && n.RelatedEntityId == project.Id)));

        // The new member can now see the project.
        var memberClient = await factory.LoginAsync(user.Email!);
        await memberClient.GetAsync($"/api/projects/{project.Id}").ShouldBe(HttpStatusCode.OK);
    }

    [Fact]
    public async Task AddMember_InactiveUser_Refused_DuplicateConflicts()
    {
        var admin = await factory.AdminClientAsync();
        var (project, _, pmClient) = await SetupAsync();
        var user = await factory.CreateUserAsync(SystemRole.Member);
        var inactive = await factory.CreateUserAsync(SystemRole.Member);
        await admin.PatchAsJsonAsync($"/api/users/{inactive.Id}/status", new { isActive = false }).ShouldBe(HttpStatusCode.NoContent);

        await pmClient.PostAsJsonAsync($"/api/projects/{project.Id}/members", new { userId = inactive.Id }).ShouldBe(HttpStatusCode.BadRequest);
        await pmClient.PostAsJsonAsync($"/api/projects/{project.Id}/members", new { userId = user.Id }).ShouldBe(HttpStatusCode.Created);
        await pmClient.PostAsJsonAsync($"/api/projects/{project.Id}/members", new { userId = user.Id }).ShouldBe(HttpStatusCode.Conflict);
    }

    // Scenario 2
    [Fact]
    public async Task Manager_CreatesTeam_WithLeader_WhoAutoJoins()
    {
        var (project, _, pmClient) = await SetupAsync();
        var leader = await factory.CreateUserAsync(SystemRole.TeamLeader);
        await pmClient.PostAsJsonAsync($"/api/projects/{project.Id}/members", new { userId = leader.Id }).ShouldBe(HttpStatusCode.Created);

        var team = await (await pmClient.PostAsJsonAsync($"/api/projects/{project.Id}/teams",
            new { name = "Frontend", description = "UI", teamLeaderId = leader.Id }).ShouldBe(HttpStatusCode.Created)).ReadAsync<TeamResponse>();

        Assert.Equal("Frontend", team.Name);
        Assert.Equal(leader.Id, team.TeamLeader?.Id);
        Assert.Equal(1, team.MemberCount);

        var detail = await (await pmClient.GetAsync($"/api/teams/{team.Id}").ShouldBe(HttpStatusCode.OK)).ReadAsync<TeamDetailResponse>();
        Assert.Contains(detail.Members, m => m.User.Id == leader.Id);

        var teams = await (await pmClient.GetAsync($"/api/projects/{project.Id}/teams")).ReadAsync<List<TeamResponse>>();
        Assert.Single(teams);

        var projectDetail = await (await pmClient.GetAsync($"/api/projects/{project.Id}")).ReadAsync<ProjectDetailResponse>();
        Assert.Equal(1, projectDetail.TeamCount);

        var members = await (await pmClient.GetAsync($"/api/projects/{project.Id}/members")).ReadAsync<List<MemberResponse>>();
        Assert.Contains(members.Single(m => m.User.Id == leader.Id).Teams, t => t.Id == team.Id);
    }

    [Fact]
    public async Task TeamLeader_MustBeActiveWithTeamLeaderRole_AndJoinsProjectIfOutside()
    {
        var admin = await factory.AdminClientAsync();
        var (project, _, pmClient) = await SetupAsync();
        var plainMember = await factory.CreateUserAsync(SystemRole.Member);
        var outsiderLeader = await factory.CreateUserAsync(SystemRole.TeamLeader);
        var secondLeader = await factory.CreateUserAsync(SystemRole.TeamLeader);
        var inactiveLeader = await factory.CreateUserAsync(SystemRole.TeamLeader);
        await admin.PatchAsJsonAsync($"/api/users/{inactiveLeader.Id}/status", new { isActive = false }).ShouldBe(HttpStatusCode.NoContent);
        await pmClient.PostAsJsonAsync($"/api/projects/{project.Id}/members", new { userId = plainMember.Id }).ShouldBe(HttpStatusCode.Created);

        await pmClient.PostAsJsonAsync($"/api/projects/{project.Id}/teams", new { name = "A", teamLeaderId = plainMember.Id })
            .ShouldBe(HttpStatusCode.Conflict);
        await pmClient.PostAsJsonAsync($"/api/projects/{project.Id}/teams", new { name = "A", teamLeaderId = inactiveLeader.Id })
            .ShouldBe(HttpStatusCode.Conflict);

        // A Team Leader outside the project joins it (and the team) on create...
        var team = await (await pmClient.PostAsJsonAsync($"/api/projects/{project.Id}/teams", new { name = "B", teamLeaderId = outsiderLeader.Id })
            .ShouldBe(HttpStatusCode.Created)).ReadAsync<TeamResponse>();
        Assert.Equal(outsiderLeader.Id, team.TeamLeader?.Id);
        var members = await (await pmClient.GetAsync($"/api/projects/{project.Id}/members")).ReadAsync<List<MemberResponse>>();
        Assert.Contains(members.Single(m => m.User.Id == outsiderLeader.Id).Teams, t => t.Id == team.Id);

        // ...and on edit.
        var updated = await (await pmClient.PutAsJsonAsync($"/api/teams/{team.Id}", new { name = "B", teamLeaderId = secondLeader.Id, version = team.Version })
            .ShouldBe(HttpStatusCode.OK)).ReadAsync<TeamResponse>();
        Assert.Equal(secondLeader.Id, updated.TeamLeader?.Id);
        Assert.True(await factory.WithDbAsync(db => db.ProjectMembers.AnyAsync(m => m.ProjectId == project.Id && m.UserId == secondLeader.Id && m.IsActive)));
        Assert.True(await factory.WithDbAsync(db => db.TeamMembers.AnyAsync(m => m.TeamId == team.Id && m.UserId == secondLeader.Id && m.IsActive)));
    }

    // Scenario 3 and 4
    [Fact]
    public async Task TeamMembers_FromOutsideProject_JoinIt_WhenAddedByManager()
    {
        var admin = await factory.AdminClientAsync();
        var (project, _, pmClient) = await SetupAsync();
        var outsider = await factory.CreateUserAsync(SystemRole.Member);
        var inactive = await factory.CreateUserAsync(SystemRole.Member);
        await admin.PatchAsJsonAsync($"/api/users/{inactive.Id}/status", new { isActive = false }).ShouldBe(HttpStatusCode.NoContent);
        var team = await (await pmClient.PostAsJsonAsync($"/api/projects/{project.Id}/teams", new { name = "Backend" })).ReadAsync<TeamResponse>();

        await pmClient.PostAsJsonAsync($"/api/teams/{team.Id}/members", new { userId = inactive.Id }).ShouldBe(HttpStatusCode.BadRequest);
        var added = await (await pmClient.PostAsJsonAsync($"/api/teams/{team.Id}/members", new { userId = outsider.Id })
            .ShouldBe(HttpStatusCode.Created)).ReadAsync<MemberResponse>();
        Assert.Equal(outsider.Id, added.User.Id);

        var members = await (await pmClient.GetAsync($"/api/projects/{project.Id}/members")).ReadAsync<List<MemberResponse>>();
        var joined = Assert.Single(members, m => m.User.Id == outsider.Id);
        Assert.Contains(joined.Teams, t => t.Id == team.Id);
        Assert.True(await factory.WithDbAsync(db => db.Notifications.AnyAsync(n => n.RecipientId == outsider.Id && n.Type == NotificationType.ProjectMemberAdded)));
    }

    [Fact]
    public async Task TeamLeader_CannotAddUserOutsideProject()
    {
        var (project, _, pmClient) = await SetupAsync();
        var (leader, leaderClient) = await factory.CreateUserClientAsync(SystemRole.TeamLeader);
        var outsider = await factory.CreateUserAsync(SystemRole.Member);
        await pmClient.PostAsJsonAsync($"/api/projects/{project.Id}/members", new { userId = leader.Id }).ShouldBe(HttpStatusCode.Created);
        var team = await (await pmClient.PostAsJsonAsync($"/api/projects/{project.Id}/teams", new { name = "Mobile", teamLeaderId = leader.Id }))
            .ReadAsync<TeamResponse>();

        await leaderClient.PostAsJsonAsync($"/api/teams/{team.Id}/members", new { userId = outsider.Id }).ShouldBe(HttpStatusCode.Conflict);
        Assert.False(await factory.WithDbAsync(db => db.ProjectMembers.AnyAsync(m => m.ProjectId == project.Id && m.UserId == outsider.Id)));
    }

    [Fact]
    public async Task AssignableUsers_AreActiveNonAdmins_ForAdminsAndManagersOnly()
    {
        var admin = await factory.AdminClientAsync();
        var (_, _, pmClient) = await SetupAsync();
        var member = await factory.CreateUserAsync(SystemRole.Member);
        var otherAdmin = await factory.CreateUserAsync(SystemRole.Admin);
        var inactive = await factory.CreateUserAsync(SystemRole.Member);
        await admin.PatchAsJsonAsync($"/api/users/{inactive.Id}/status", new { isActive = false }).ShouldBe(HttpStatusCode.NoContent);

        foreach (var client in new[] { admin, pmClient })
        {
            var users = await (await client.GetAsync("/api/users/assignable").ShouldBe(HttpStatusCode.OK)).ReadAsync<List<AssignableUserResponse>>();
            Assert.Contains(users, u => u.User.Id == member.Id && u.Role == SystemRole.Member);
            Assert.DoesNotContain(users, u => u.User.Id == otherAdmin.Id || u.User.Id == inactive.Id);
            Assert.DoesNotContain(users, u => u.Role == SystemRole.Admin);
        }

        var (_, leaderClient) = await factory.CreateUserClientAsync(SystemRole.TeamLeader);
        var (_, memberClient) = await factory.CreateUserClientAsync(SystemRole.Member);
        await leaderClient.GetAsync("/api/users/assignable").ShouldBe(HttpStatusCode.Forbidden);
        await memberClient.GetAsync("/api/users/assignable").ShouldBe(HttpStatusCode.Forbidden);
    }

    [Fact]
    public async Task TeamMembers_AreUnique()
    {
        var (project, _, pmClient) = await SetupAsync();
        var member = await factory.CreateUserAsync(SystemRole.Member);
        await pmClient.PostAsJsonAsync($"/api/projects/{project.Id}/members", new { userId = member.Id }).ShouldBe(HttpStatusCode.Created);
        var team = await (await pmClient.PostAsJsonAsync($"/api/projects/{project.Id}/teams", new { name = "Backend" })).ReadAsync<TeamResponse>();

        await pmClient.PostAsJsonAsync($"/api/teams/{team.Id}/members", new { userId = member.Id }).ShouldBe(HttpStatusCode.Created);
        await pmClient.PostAsJsonAsync($"/api/teams/{team.Id}/members", new { userId = member.Id }).ShouldBe(HttpStatusCode.Conflict);

        Assert.True(await factory.WithDbAsync(db => db.Notifications.AnyAsync(n => n.RecipientId == member.Id && n.Type == NotificationType.TeamMemberAdded)));
    }

    [Fact]
    public async Task TeamName_IsUniquePerProject_AndUpdateUsesVersion()
    {
        var (project, _, pmClient) = await SetupAsync();
        var team = await (await pmClient.PostAsJsonAsync($"/api/projects/{project.Id}/teams", new { name = "QA" })
            .ShouldBe(HttpStatusCode.Created)).ReadAsync<TeamResponse>();
        await pmClient.PostAsJsonAsync($"/api/projects/{project.Id}/teams", new { name = "qa" }).ShouldBe(HttpStatusCode.Conflict);

        var renamed = await (await pmClient.PutAsJsonAsync($"/api/teams/{team.Id}", new { name = "Quality", version = team.Version })
            .ShouldBe(HttpStatusCode.OK)).ReadAsync<TeamResponse>();
        Assert.Equal("Quality", renamed.Name);
        await pmClient.PutAsJsonAsync($"/api/teams/{team.Id}", new { name = "Stale", version = team.Version }).ShouldBe(HttpStatusCode.Conflict);

        await pmClient.PostAsync($"/api/teams/{team.Id}/archive", null).ShouldBe(HttpStatusCode.NoContent);
        var teams = await (await pmClient.GetAsync($"/api/projects/{project.Id}/teams")).ReadAsync<List<TeamResponse>>();
        Assert.DoesNotContain(teams, t => t.Id == team.Id);
        // Name can be reused after archiving.
        await pmClient.PostAsJsonAsync($"/api/projects/{project.Id}/teams", new { name = "Quality" }).ShouldBe(HttpStatusCode.Created);
    }

    // Scenario 5
    [Fact]
    public async Task OtherManager_CannotModifyMembersOrTeams()
    {
        var (project, _, pmClient) = await SetupAsync();
        var (_, otherPmClient) = await factory.CreateUserClientAsync(SystemRole.ProjectManager);
        var user = await factory.CreateUserAsync(SystemRole.Member);
        var team = await (await pmClient.PostAsJsonAsync($"/api/projects/{project.Id}/teams", new { name = "Ops" })).ReadAsync<TeamResponse>();

        await otherPmClient.PostAsJsonAsync($"/api/projects/{project.Id}/members", new { userId = user.Id }).ShouldBe(HttpStatusCode.NotFound);
        await otherPmClient.PostAsJsonAsync($"/api/projects/{project.Id}/teams", new { name = "Hijack" }).ShouldBe(HttpStatusCode.NotFound);
        await otherPmClient.PutAsJsonAsync($"/api/teams/{team.Id}", new { name = "Hijack", version = team.Version }).ShouldBe(HttpStatusCode.NotFound);
        await otherPmClient.GetAsync($"/api/projects/{project.Id}/members").ShouldBe(HttpStatusCode.NotFound);
    }

    [Fact]
    public async Task Member_CannotManageProjectMembersOrTeams()
    {
        var (project, _, pmClient) = await SetupAsync();
        var (member, memberClient) = await factory.CreateUserClientAsync(SystemRole.Member);
        var other = await factory.CreateUserAsync(SystemRole.Member);
        await pmClient.PostAsJsonAsync($"/api/projects/{project.Id}/members", new { userId = member.Id }).ShouldBe(HttpStatusCode.Created);

        await memberClient.PostAsJsonAsync($"/api/projects/{project.Id}/members", new { userId = other.Id }).ShouldBe(HttpStatusCode.Forbidden);
        await memberClient.PostAsJsonAsync($"/api/projects/{project.Id}/teams", new { name = "Mine" }).ShouldBe(HttpStatusCode.Forbidden);
        await memberClient.GetAsync($"/api/projects/{project.Id}/members").ShouldBe(HttpStatusCode.OK);
    }

    // Scenario 7
    [Fact]
    public async Task TeamLeader_ManagesOwnTeamOnly()
    {
        var (project, _, pmClient) = await SetupAsync();
        var (leader, leaderClient) = await factory.CreateUserClientAsync(SystemRole.TeamLeader);
        var worker = await factory.CreateUserAsync(SystemRole.Member);
        foreach (var id in new[] { leader.Id, worker.Id })
            await pmClient.PostAsJsonAsync($"/api/projects/{project.Id}/members", new { userId = id }).ShouldBe(HttpStatusCode.Created);

        var mine = await (await pmClient.PostAsJsonAsync($"/api/projects/{project.Id}/teams", new { name = "Mine", teamLeaderId = leader.Id })).ReadAsync<TeamResponse>();
        var other = await (await pmClient.PostAsJsonAsync($"/api/projects/{project.Id}/teams", new { name = "Other" })).ReadAsync<TeamResponse>();

        await leaderClient.PostAsJsonAsync($"/api/teams/{mine.Id}/members", new { userId = worker.Id }).ShouldBe(HttpStatusCode.Created);
        await leaderClient.DeleteAsync($"/api/teams/{mine.Id}/members/{worker.Id}").ShouldBe(HttpStatusCode.NoContent);
        await leaderClient.PostAsJsonAsync($"/api/teams/{other.Id}/members", new { userId = worker.Id }).ShouldBe(HttpStatusCode.Forbidden);
        await leaderClient.PutAsJsonAsync($"/api/teams/{mine.Id}", new { name = "Renamed", version = mine.Version }).ShouldBe(HttpStatusCode.Forbidden);

        Assert.True(await factory.WithDbAsync(db => db.Notifications.AnyAsync(n => n.RecipientId == worker.Id && n.Type == NotificationType.TeamMemberRemoved)));
    }

    [Fact]
    public async Task RemovingMember_DeactivatesTeamMemberships_KeepsHistory_AndReAddReactivates()
    {
        var (project, _, pmClient) = await SetupAsync();
        var leader = await factory.CreateUserAsync(SystemRole.TeamLeader);
        await pmClient.PostAsJsonAsync($"/api/projects/{project.Id}/members", new { userId = leader.Id }).ShouldBe(HttpStatusCode.Created);
        var team = await (await pmClient.PostAsJsonAsync($"/api/projects/{project.Id}/teams", new { name = "Core", teamLeaderId = leader.Id })).ReadAsync<TeamResponse>();

        await pmClient.DeleteAsync($"/api/projects/{project.Id}/members/{leader.Id}").ShouldBe(HttpStatusCode.NoContent);

        var detail = await (await pmClient.GetAsync($"/api/teams/{team.Id}")).ReadAsync<TeamDetailResponse>();
        Assert.Null(detail.TeamLeader);
        Assert.Empty(detail.Members);
        Assert.True(await factory.WithDbAsync(db => db.ProjectMembers.AnyAsync(m => m.ProjectId == project.Id && m.UserId == leader.Id && !m.IsActive)));
        Assert.True(await factory.WithDbAsync(db => db.AuditLogs.AnyAsync(a => a.Action == "project.member_removed" && a.EntityId == project.Id.ToString())));
        Assert.True(await factory.WithDbAsync(db => db.Notifications.AnyAsync(n => n.RecipientId == leader.Id && n.Type == NotificationType.ProjectMemberRemoved)));

        await pmClient.PostAsJsonAsync($"/api/projects/{project.Id}/members", new { userId = leader.Id }).ShouldBe(HttpStatusCode.Created);
        Assert.Equal(1, await factory.WithDbAsync(db => db.ProjectMembers.CountAsync(m => m.ProjectId == project.Id && m.UserId == leader.Id)));
    }

    [Fact]
    public async Task ProjectManager_CannotBeRemovedFromOwnProject()
    {
        var (project, pm, pmClient) = await SetupAsync();
        await pmClient.DeleteAsync($"/api/projects/{project.Id}/members/{pm.Id}").ShouldBe(HttpStatusCode.Conflict);
    }
}
