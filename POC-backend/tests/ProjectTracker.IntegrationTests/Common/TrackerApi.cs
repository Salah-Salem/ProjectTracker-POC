using System.Net;
using System.Net.Http.Json;

namespace ProjectTracker.IntegrationTests.Common;

/// <summary>Shortcuts for common API calls in tests.</summary>
public static class TrackerApi
{
    public static string NewKey(string prefix = "P") =>
        (prefix + Guid.NewGuid().ToString("N")[..(10 - prefix.Length)]).ToUpperInvariant().Replace('0', 'Z');

    public static async Task<ProjectResponse> CreateProjectAsync(this HttpClient admin, string pmId, string name = "Website")
    {
        var res = await admin.PostAsJsonAsync("/api/projects", new { name, projectManagerId = pmId })
            .ShouldBe(HttpStatusCode.Created);
        return await res.ReadAsync<ProjectResponse>();
    }

    /// <summary>Creates a PM + project; returns both and the PM's client.</summary>
    public static async Task<(ProjectResponse Project, AppUser Pm, HttpClient PmClient)> CreateProjectWithPmAsync(
        this TrackerFactory factory, HttpClient admin)
    {
        var (pm, pmClient) = await factory.CreateUserClientAsync(SystemRole.ProjectManager);
        var project = await admin.CreateProjectAsync(pm.Id);
        return (project, pm, pmClient);
    }
}
