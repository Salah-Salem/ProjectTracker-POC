using System.Net;
using System.Net.Http.Json;
using System.Text.Json;
using Microsoft.EntityFrameworkCore;

namespace ProjectTracker.IntegrationTests.Infrastructure;

public class InfrastructureTests(TrackerFactory factory) : IClassFixture<TrackerFactory>
{
    [Fact]
    public async Task Health_IsAnonymousAndHealthy()
    {
        var res = await factory.CreateClient().GetAsync("/health").ShouldBe(HttpStatusCode.OK);
        Assert.Equal("Healthy", await res.Content.ReadAsStringAsync());
    }

    [Fact]
    public async Task ForeignKeys_AreEnforced()
    {
        var enabled = await factory.WithDbAsync(async db =>
        {
            await db.Database.OpenConnectionAsync();
            await using var cmd = db.Database.GetDbConnection().CreateCommand();
            cmd.CommandText = "PRAGMA foreign_keys;";
            return Convert.ToInt32(await cmd.ExecuteScalarAsync());
        });
        Assert.Equal(1, enabled);
    }

    [Fact]
    public async Task ProtectedEndpoint_WithoutToken_Returns401()
    {
        await factory.CreateClient().GetAsync("/api/auth/me").ShouldBe(HttpStatusCode.Unauthorized);
    }

    [Fact]
    public async Task Login_ReturnsTokens_AndMeReturnsCaller()
    {
        var res = await factory.CreateClient().PostAsJsonAsync("/api/auth/login",
            new { email = TrackerFactory.AdminEmail, password = TrackerFactory.AdminPassword }).ShouldBe(HttpStatusCode.OK);
        var tokens = await res.Content.ReadFromJsonAsync<JsonElement>();
        Assert.False(string.IsNullOrEmpty(tokens.GetProperty("accessToken").GetString()));
        Assert.False(string.IsNullOrEmpty(tokens.GetProperty("refreshToken").GetString()));

        var admin = await factory.AdminClientAsync();
        var me = await (await admin.GetAsync("/api/auth/me").ShouldBe(HttpStatusCode.OK)).ReadAsync<JsonElement>();
        Assert.Equal(TrackerFactory.AdminEmail, me.GetProperty("email").GetString());
        Assert.Equal(nameof(SystemRole.Admin), me.GetProperty("role").GetString());
    }

    [Fact]
    public async Task Login_BadPasswordAndUnknownEmail_ReturnIdenticalGeneric401()
    {
        var client = factory.CreateClient();
        var bad = await client.PostAsJsonAsync("/api/auth/login", new { email = TrackerFactory.AdminEmail, password = "wrong-password" })
            .ShouldBe(HttpStatusCode.Unauthorized);
        var unknown = await client.PostAsJsonAsync("/api/auth/login", new { email = "nobody@tracker.test", password = "wrong-password" })
            .ShouldBe(HttpStatusCode.Unauthorized);

        var a = await bad.Content.ReadFromJsonAsync<JsonElement>();
        var b = await unknown.Content.ReadFromJsonAsync<JsonElement>();
        Assert.Equal(a.GetProperty("detail").GetString(), b.GetProperty("detail").GetString());
        Assert.Equal(a.GetProperty("title").GetString(), b.GetProperty("title").GetString());
    }

    [Fact]
    public async Task Refresh_Works_AndLogoutInvalidatesRefreshToken()
    {
        var user = await factory.CreateUserAsync(SystemRole.Member);
        var client = factory.CreateClient();
        var login = await (await client.PostAsJsonAsync("/api/auth/login", new { email = user.Email, password = TestUsers.Password })
            .ShouldBe(HttpStatusCode.OK)).ReadAsync<JsonElement>();
        var refresh = login.GetProperty("refreshToken").GetString();

        var refreshed = await (await client.PostAsJsonAsync("/api/auth/refresh", new { refreshToken = refresh })
            .ShouldBe(HttpStatusCode.OK)).ReadAsync<JsonElement>();
        var access = refreshed.GetProperty("accessToken").GetString();

        client.DefaultRequestHeaders.Authorization = new("Bearer", access);
        await client.PostAsync("/api/auth/logout", null).ShouldBe(HttpStatusCode.NoContent);

        await factory.CreateClient().PostAsJsonAsync("/api/auth/refresh", new { refreshToken = refresh })
            .ShouldBe(HttpStatusCode.Unauthorized);
    }

    [Fact]
    public async Task OpenApiDocument_IsServed()
    {
        var res = await factory.CreateClient().GetAsync("/openapi/v1.json").ShouldBe(HttpStatusCode.OK);
        var doc = await res.Content.ReadFromJsonAsync<JsonElement>();
        Assert.True(doc.GetProperty("paths").TryGetProperty("/api/auth/login", out _));
    }

    /// <summary>Every path of contracts/project-tracker-api.yaml (except /health, which is not an API operation).</summary>
    private static readonly string[] ContractPaths =
    [
        "/api/auth/login", "/api/auth/refresh", "/api/auth/logout", "/api/auth/forgot-password", "/api/auth/reset-password",
        "/api/auth/register", "/api/auth/activate", "/api/auth/accept-invitation", "/api/auth/change-password", "/api/auth/change-password/code", "/api/auth/confirm-email", "/api/auth/me",
        "/api/users", "/api/users/{id}", "/api/users/{id}/status", "/api/users/{id}/invitation", "/api/users/{id}/photo",
        "/api/users/me/profile", "/api/users/me/email", "/api/users/me/photo",
        "/api/projects", "/api/projects/{projectId}", "/api/projects/{projectId}/status", "/api/projects/{projectId}/archive",
        "/api/projects/{projectId}/members", "/api/projects/{projectId}/members/{userId}", "/api/projects/{projectId}/time-summary",
        "/api/projects/{projectId}/teams", "/api/teams/{teamId}", "/api/teams/{teamId}/archive", "/api/teams/{teamId}/members",
        "/api/teams/{teamId}/members/{userId}", "/api/projects/{projectId}/tasks", "/api/tasks/available", "/api/tasks/mine",
        "/api/tasks/{taskId}", "/api/tasks/{taskId}/status", "/api/tasks/{taskId}/assignee", "/api/tasks/{taskId}/self-assign",
        "/api/tasks/{taskId}/archive", "/api/tasks/{taskId}/history", "/api/tasks/{taskId}/comments", "/api/comments/{commentId}",
        "/api/tasks/{taskId}/time-logs", "/api/time-logs", "/api/time-logs/{timeLogId}",
        "/api/notifications", "/api/notifications/unread-count", "/api/notifications/{notificationId}/read", "/api/notifications/read-all",
        "/api/dashboard/summary", "/api/dashboard/projects-by-status", "/api/dashboard/tasks-by-status", "/api/dashboard/tasks-by-priority",
        "/api/dashboard/workload", "/api/dashboard/effort", "/api/dashboard/overdue-by-project",
        "/api/dashboard/time-summary", "/api/admin/email-settings", "/api/admin/audit-logs",
    ];

    [Fact]
    public async Task OpenApiDocument_ContainsEveryContractPath_WithNamedSummarizedOperations()
    {
        var res = await factory.CreateClient().GetAsync("/openapi/v1.json").ShouldBe(HttpStatusCode.OK);
        var doc = await res.Content.ReadFromJsonAsync<JsonElement>();
        var paths = doc.GetProperty("paths").EnumerateObject().ToDictionary(p => p.Name.TrimEnd('/'), p => p.Value);

        var missing = ContractPaths.Where(p => !paths.ContainsKey(p)).ToList();
        Assert.True(missing.Count == 0, "Missing paths: " + string.Join(", ", missing));

        foreach (var (path, item) in paths)
        foreach (var operation in item.EnumerateObject().Where(o => o.Value.ValueKind == JsonValueKind.Object && o.Value.TryGetProperty("responses", out _)))
        {
            Assert.True(operation.Value.TryGetProperty("operationId", out _), $"{operation.Name.ToUpperInvariant()} {path} has no name");
            Assert.True(operation.Value.TryGetProperty("summary", out _), $"{operation.Name.ToUpperInvariant()} {path} has no summary");
            Assert.True(operation.Value.TryGetProperty("tags", out _), $"{operation.Name.ToUpperInvariant()} {path} has no tag");
        }
    }

    [Fact]
    public async Task ValidationErrors_UseCamelCaseFieldNames()
    {
        var res = await factory.CreateClient().PostAsJsonAsync("/api/auth/login", new { }).ShouldBe(HttpStatusCode.BadRequest);
        Assert.Equal("application/problem+json", res.Content.Headers.ContentType?.MediaType);
        var fields = await res.ErrorFieldsAsync();
        Assert.Contains("email", fields);
        Assert.Contains("password", fields);
    }
}
