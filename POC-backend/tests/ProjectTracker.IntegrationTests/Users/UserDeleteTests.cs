using System.Net;
using System.Net.Http.Json;
using Microsoft.EntityFrameworkCore;

namespace ProjectTracker.IntegrationTests.Users;

/// <summary>DELETE /api/users/{id}: only a pending, unreferenced invitation can be deleted.</summary>
public class UserDeleteTests(TrackerFactory factory) : IClassFixture<TrackerFactory>
{
    private static async Task<UserResponse> InviteAsync(HttpClient admin, string? email = null)
    {
        email ??= $"pending-{Guid.NewGuid():N}@tracker.test";
        var res = await admin.PostAsJsonAsync("/api/users",
            new { email, firstName = "Pat", lastName = "Pending", role = "Member" }).ShouldBe(HttpStatusCode.Created);
        return await res.ReadAsync<UserResponse>();
    }

    [Fact]
    public async Task PendingInvitation_IsDeleted_QueuedEmailCancelled_AndEmailCanBeInvitedAgain()
    {
        var admin = await factory.AdminClientAsync();
        var pending = await InviteAsync(admin);

        await admin.DeleteAsync($"/api/users/{pending.Id}").ShouldBe(HttpStatusCode.NoContent);

        await admin.GetAsync($"/api/users/{pending.Id}").ShouldBe(HttpStatusCode.NotFound);
        var queued = await factory.WithDbAsync(db => db.EmailOutbox.CountAsync(m => m.Recipient == pending.Email && m.Status == EmailStatus.Pending));
        Assert.Equal(0, queued);
        var audited = await factory.WithDbAsync(db => db.AuditLogs.AnyAsync(a => a.Action == "user.deleted" && a.EntityId == pending.Id));
        Assert.True(audited);

        await InviteAsync(admin, pending.Email);
    }

    [Fact]
    public async Task AcceptedUser_CannotBeDeleted()
    {
        var admin = await factory.AdminClientAsync();
        var user = await factory.CreateUserAsync(SystemRole.Member);

        var res = await admin.DeleteAsync($"/api/users/{user.Id}");

        Assert.Equal(HttpStatusCode.Conflict, res.StatusCode);
        await admin.GetAsync($"/api/users/{user.Id}").ShouldBe(HttpStatusCode.OK);
    }

    [Fact]
    public async Task PendingUser_AlreadyOnAProject_CannotBeDeleted()
    {
        var admin = await factory.AdminClientAsync();
        var pm = await factory.CreateUserAsync(SystemRole.ProjectManager);
        var project = await admin.CreateProjectAsync(pm.Id);
        var pending = await InviteAsync(admin);
        await admin.PostAsJsonAsync($"/api/projects/{project.Id}/members", new { userId = pending.Id }).ShouldBe(HttpStatusCode.Created);

        await admin.DeleteAsync($"/api/users/{pending.Id}").ShouldBe(HttpStatusCode.Conflict);
    }

    [Fact]
    public async Task UnknownUser_Returns404()
    {
        var admin = await factory.AdminClientAsync();
        await admin.DeleteAsync($"/api/users/{Guid.NewGuid()}").ShouldBe(HttpStatusCode.NotFound);
    }

    [Theory]
    [InlineData(SystemRole.ProjectManager)]
    [InlineData(SystemRole.Member)]
    public async Task NonAdmin_CannotDelete(SystemRole role)
    {
        var admin = await factory.AdminClientAsync();
        var pending = await InviteAsync(admin);
        var (_, client) = await factory.CreateUserClientAsync(role);

        await client.DeleteAsync($"/api/users/{pending.Id}").ShouldBe(HttpStatusCode.Forbidden);
    }
}
