using System.Net;
using System.Net.Http.Headers;
using System.Net.Http.Json;
using System.Text.Json;
using System.Text.Json.Serialization;
using System.Text.RegularExpressions;
using Microsoft.AspNetCore.Identity;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;

namespace ProjectTracker.IntegrationTests.Common;

public static partial class TestUsers
{
    public const string Password = "Passw0rd!x";

    /// <summary>Creates a confirmed, active user directly through UserManager.</summary>
    public static async Task<AppUser> CreateUserAsync(this TrackerFactory factory, SystemRole role, string? name = null)
    {
        using var scope = factory.Services.CreateScope();
        var users = scope.ServiceProvider.GetRequiredService<UserManager<AppUser>>();
        var label = name ?? role.ToString();
        var email = $"{label.ToLowerInvariant().Replace(' ', '.')}-{Guid.NewGuid():N}"[..Math.Min(40, label.Length + 33)] + "@tracker.test";
        var user = new AppUser
        {
            UserName = email,
            Email = email,
            EmailConfirmed = true,
            FirstName = label,
            LastName = "Tester",
            DisplayName = $"{label} Tester",
            Role = role,
        };
        var result = await users.CreateAsync(user, Password);
        if (!result.Succeeded) throw new InvalidOperationException(string.Join("; ", result.Errors.Select(e => e.Description)));
        await users.AddToRoleAsync(user, role.ToString());
        return user;
    }

    public static async Task<string> GetAccessTokenAsync(this TrackerFactory factory, string email, string password = Password)
    {
        var res = await factory.CreateClient().PostAsJsonAsync("/api/auth/login", new { email, password });
        if (res.StatusCode != HttpStatusCode.OK)
            throw new InvalidOperationException($"Login for {email} failed: {(int)res.StatusCode} {await res.Content.ReadAsStringAsync()}");
        var tokens = await res.Content.ReadFromJsonAsync<JsonElement>();
        return tokens.GetProperty("accessToken").GetString()!;
    }

    public static async Task<HttpClient> LoginAsync(this TrackerFactory factory, string email, string password = Password)
    {
        var client = factory.CreateClient();
        client.DefaultRequestHeaders.Authorization =
            new AuthenticationHeaderValue("Bearer", await factory.GetAccessTokenAsync(email, password));
        return client;
    }

    public static Task<HttpClient> AdminClientAsync(this TrackerFactory factory) =>
        factory.LoginAsync(TrackerFactory.AdminEmail, TrackerFactory.AdminPassword);

    public static async Task<(AppUser User, HttpClient Client)> CreateUserClientAsync(
        this TrackerFactory factory, SystemRole role, string? name = null)
    {
        var user = await factory.CreateUserAsync(role, name);
        return (user, await factory.LoginAsync(user.Email!));
    }

    public static async Task WithDbAsync(this TrackerFactory factory, Func<AppDbContext, Task> action)
    {
        using var scope = factory.Services.CreateScope();
        await action(scope.ServiceProvider.GetRequiredService<AppDbContext>());
    }

    public static async Task<T> WithDbAsync<T>(this TrackerFactory factory, Func<AppDbContext, Task<T>> action)
    {
        using var scope = factory.Services.CreateScope();
        return await action(scope.ServiceProvider.GetRequiredService<AppDbContext>());
    }

    /// <summary>Moves a task's due date into the past directly in the database (the API refuses past dates on create).</summary>
    public static Task BackdateDueDateAsync(this TrackerFactory factory, int taskId, DateOnly dueDate) =>
        factory.WithDbAsync(async db =>
        {
            var task = await db.Tasks.SingleAsync(t => t.Id == taskId);
            task.DueDate = dueDate;
            await db.SaveChangesAsync();
        });

    /// <summary>Extracts the token query value from the link in the latest email to <paramref name="email"/>.</summary>
    public static string TokenFromLatestEmail(this TrackerFactory factory, string email)
    {
        var message = factory.Emails.To(email).LastOrDefault()
            ?? throw new InvalidOperationException($"No email sent to {email}.");
        var match = TokenRegex().Match(WebUtility.HtmlDecode(message.HtmlBody));
        if (!match.Success) throw new InvalidOperationException("No token link in email.");
        return Uri.UnescapeDataString(match.Groups[1].Value);
    }

    [GeneratedRegex(@"[?&]token=([^&""]+)")]
    private static partial Regex TokenRegex();
}

public static class TestJson
{
    public static readonly JsonSerializerOptions Options = new(JsonSerializerDefaults.Web)
    {
        Converters = { new JsonStringEnumConverter() },
    };

    public static async Task<T> ReadAsync<T>(this HttpResponseMessage res)
    {
        var body = await res.Content.ReadAsStringAsync();
        try { return JsonSerializer.Deserialize<T>(body, Options)!; }
        catch (JsonException ex) { throw new InvalidOperationException($"Could not read {typeof(T).Name} from {(int)res.StatusCode}: {body}", ex); }
    }

    public static Task<HttpResponseMessage> PatchAsJsonAsync<T>(this HttpClient client, string url, T body) =>
        client.SendAsync(new HttpRequestMessage(HttpMethod.Patch, url) { Content = JsonContent.Create(body, options: Options) });

    /// <summary>Validation error keys exactly as returned (must match JSON field names).</summary>
    public static async Task<HashSet<string>> ErrorFieldsAsync(this HttpResponseMessage res)
    {
        var doc = await res.Content.ReadFromJsonAsync<JsonElement>();
        var fields = new HashSet<string>(StringComparer.Ordinal);
        if (doc.TryGetProperty("errors", out var errors))
            foreach (var p in errors.EnumerateObject()) fields.Add(p.Name);
        return fields;
    }

    /// <summary>Asserts a status code, showing the body on failure.</summary>
    public static async Task<HttpResponseMessage> ShouldBe(this Task<HttpResponseMessage> call, HttpStatusCode expected)
    {
        var res = await call;
        if (res.StatusCode != expected)
            Assert.Fail($"Expected {(int)expected} {expected} but got {(int)res.StatusCode}: {await res.Content.ReadAsStringAsync()}");
        return res;
    }
}
