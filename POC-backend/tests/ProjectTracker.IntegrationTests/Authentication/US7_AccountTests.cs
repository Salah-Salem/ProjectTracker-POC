using System.Net;
using System.Net.Http.Headers;
using System.Net.Http.Json;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using ProjectTracker.Infrastructure.BackgroundJobs;

namespace ProjectTracker.IntegrationTests.Authentication;

/// <summary>US7 — Manage my account and profile.</summary>
public class US7_AccountTests(TrackerFactory factory) : IClassFixture<TrackerFactory>
{
    private static readonly byte[] PngBytes =
    [
        0x89, 0x50, 0x4E, 0x47, 0x0D, 0x0A, 0x1A, 0x0A, 0x00, 0x00, 0x00, 0x0D, 0x49, 0x48, 0x44, 0x52,
        0x00, 0x00, 0x00, 0x01, 0x00, 0x00, 0x00, 0x01, 0x08, 0x06, 0x00, 0x00, 0x00, 0x1F, 0x15, 0xC4, 0x89,
    ];

    private HttpClient Anonymous => factory.CreateClient();

    private async Task<string> ResetTokenAsync(string email)
    {
        await Anonymous.PostAsJsonAsync("/api/auth/forgot-password", new { email }).ShouldBe(HttpStatusCode.Accepted);
        await factory.DispatchEmailsAsync();
        return factory.TokenFromLatestEmail(email);
    }

    private static MultipartFormDataContent PhotoContent(byte[] bytes, string fileName, string contentType)
    {
        var file = new ByteArrayContent(bytes);
        file.Headers.ContentType = new MediaTypeHeaderValue(contentType);
        return new MultipartFormDataContent { { file, "file", fileName } };
    }

    // Scenario 1
    [Fact]
    public async Task ForgotPassword_SameResponseForKnownAndUnknown_OnlyKnownGetsEmail()
    {
        var user = await factory.CreateUserAsync(SystemRole.Member);
        var known = await Anonymous.PostAsJsonAsync("/api/auth/forgot-password", new { email = user.Email }).ShouldBe(HttpStatusCode.Accepted);
        var unknown = await Anonymous.PostAsJsonAsync("/api/auth/forgot-password", new { email = "nobody@tracker.test" }).ShouldBe(HttpStatusCode.Accepted);
        Assert.Equal(await known.Content.ReadAsStringAsync(), await unknown.Content.ReadAsStringAsync());

        await factory.DispatchEmailsAsync();
        Assert.Single(factory.Emails.To(user.Email!));
        Assert.Empty(factory.Emails.To("nobody@tracker.test"));
    }

    // Scenario 2
    [Fact]
    public async Task ResetLink_WorksOnce_AndExpiresAfter60Minutes()
    {
        var user = await factory.CreateUserAsync(SystemRole.Member);
        var token = await ResetTokenAsync(user.Email!);

        await Anonymous.PostAsJsonAsync("/api/auth/reset-password", new { email = user.Email, token, newPassword = "NewPassw0rd!" })
            .ShouldBe(HttpStatusCode.NoContent);
        await factory.LoginAsync(user.Email!, "NewPassw0rd!");
        var reused = await Anonymous.PostAsJsonAsync("/api/auth/reset-password", new { email = user.Email, token, newPassword = "Another1!x" })
            .ShouldBe(HttpStatusCode.BadRequest);
        Assert.Contains("token", await reused.ErrorFieldsAsync());

        var late = await ResetTokenAsync(user.Email!);
        factory.Clock.Advance(TimeSpan.FromMinutes(61));
        await Anonymous.PostAsJsonAsync("/api/auth/reset-password", new { email = user.Email, token = late, newPassword = "Another1!x" })
            .ShouldBe(HttpStatusCode.BadRequest);

        // Reset tokens never reach the logs.
        Assert.DoesNotContain(factory.Logs.Messages, m => m.Contains(token) || m.Contains(late));
    }

    /// <summary>Step 1 of a password change: requests the emailed security code and returns it.</summary>
    private async Task<string> ChangeCodeAsync(HttpClient client, string email)
    {
        await client.PostAsJsonAsync("/api/auth/change-password/code", new { currentPassword = TestUsers.Password })
            .ShouldBe(HttpStatusCode.Accepted);
        await factory.DispatchEmailsAsync();
        return CodeFromLatestEmail(email);
    }

    private string CodeFromLatestEmail(string email)
    {
        var body = factory.Emails.To(email).Last().HtmlBody;
        var match = System.Text.RegularExpressions.Regex.Match(body, @">(\d{6})<");
        return match.Success ? match.Groups[1].Value : throw new InvalidOperationException("No security code in the email.");
    }

    private static Task<HttpResponseMessage> ChangeAsync(HttpClient client, string code, string currentPassword = TestUsers.Password) =>
        client.PostAsJsonAsync("/api/auth/change-password", new { currentPassword, newPassword = "Changed1!x", code });

    // Scenario 3
    [Fact]
    public async Task ChangePassword_RequiresCorrectCurrentPassword_AndEmailedCode()
    {
        var (user, client) = await factory.CreateUserClientAsync(SystemRole.Member);

        // Step 1 refuses a wrong current password and sends nothing.
        var wrong = await client.PostAsJsonAsync("/api/auth/change-password/code", new { currentPassword = "nope-nope" })
            .ShouldBe(HttpStatusCode.BadRequest);
        Assert.Contains("currentPassword", await wrong.ErrorFieldsAsync());
        await factory.DispatchEmailsAsync();
        Assert.Empty(factory.Emails.To(user.Email!));

        // Without a code the password cannot change.
        var noCode = await ChangeAsync(client, "123456").ShouldBe(HttpStatusCode.BadRequest);
        Assert.Contains("code", await noCode.ErrorFieldsAsync());

        var res = await client.PostAsJsonAsync("/api/auth/change-password/code", new { currentPassword = TestUsers.Password })
            .ShouldBe(HttpStatusCode.Accepted);
        var expiresAt = (await res.Content.ReadFromJsonAsync<System.Text.Json.JsonElement>()).GetProperty("expiresAt").GetDateTime();
        Assert.InRange(expiresAt - factory.Clock.GetUtcNow().UtcDateTime, TimeSpan.FromMinutes(4), TimeSpan.FromMinutes(6));
        await factory.DispatchEmailsAsync();
        var code = CodeFromLatestEmail(user.Email!);
        Assert.Matches(@"^\d{6}$", code);

        await ChangeAsync(client, code, currentPassword: "nope-nope").ShouldBe(HttpStatusCode.BadRequest);
        await ChangeAsync(client, code).ShouldBe(HttpStatusCode.NoContent);
        await factory.LoginAsync(user.Email!, "Changed1!x");
        await Anonymous.PostAsJsonAsync("/api/auth/login", new { email = user.Email, password = TestUsers.Password }).ShouldBe(HttpStatusCode.Unauthorized);

        // Codes are never logged.
        Assert.DoesNotContain(factory.Logs.Messages, m => m.Contains(code));
    }

    [Fact]
    public async Task ChangePasswordCode_ExpiresAfter5Minutes_AndCleanupJobDeletesIt()
    {
        var (user, client) = await factory.CreateUserClientAsync(SystemRole.Member);
        var code = await ChangeCodeAsync(client, user.Email!);

        factory.Clock.Advance(TimeSpan.FromMinutes(5).Add(TimeSpan.FromSeconds(1)));
        var late = await ChangeAsync(client, code).ShouldBe(HttpStatusCode.BadRequest);
        Assert.Contains("code", await late.ErrorFieldsAsync());

        var job = factory.Services.GetRequiredService<PasswordChangeCodeCleanupJob>();
        Assert.True(await job.RunOnceAsync() >= 1);
        Assert.False(await factory.WithDbAsync(db => db.PasswordChangeCodes.AnyAsync(c => c.UserId == user.Id)));
    }

    [Fact]
    public async Task ChangePasswordCode_IsSingleUse_ReplacedByNewRequest_AndLockedAfter5WrongGuesses()
    {
        var (user, client) = await factory.CreateUserClientAsync(SystemRole.Member);

        // A newer request replaces the earlier code.
        var first = await ChangeCodeAsync(client, user.Email!);
        var second = await ChangeCodeAsync(client, user.Email!);
        if (first != second) await ChangeAsync(client, first).ShouldBe(HttpStatusCode.BadRequest);

        // Five wrong guesses discard the code, even the right one fails afterwards.
        var wrongCode = second == "000000" ? "111111" : "000000";
        for (var i = 0; i < 5; i++) await ChangeAsync(client, wrongCode).ShouldBe(HttpStatusCode.BadRequest);
        await ChangeAsync(client, second).ShouldBe(HttpStatusCode.BadRequest);

        // A fresh code works once only.
        var fresh = await ChangeCodeAsync(client, user.Email!);
        await ChangeAsync(client, fresh).ShouldBe(HttpStatusCode.NoContent);
        var again = await factory.LoginAsync(user.Email!, "Changed1!x");
        await again.PostAsJsonAsync("/api/auth/change-password", new { currentPassword = "Changed1!x", newPassword = "Again1!xyz", code = fresh })
            .ShouldBe(HttpStatusCode.BadRequest);
    }

    // Scenario 4
    [Fact]
    public async Task FiveFailedSignIns_LockAccountFor15Minutes()
    {
        var user = await factory.CreateUserAsync(SystemRole.Member);
        for (var i = 0; i < 5; i++)
            await Anonymous.PostAsJsonAsync("/api/auth/login", new { email = user.Email, password = "wrong-password" }).ShouldBe(HttpStatusCode.Unauthorized);

        await Anonymous.PostAsJsonAsync("/api/auth/login", new { email = user.Email, password = TestUsers.Password }).ShouldBe(HttpStatusCode.Unauthorized);
        factory.Clock.Advance(TimeSpan.FromMinutes(16));
        await Anonymous.PostAsJsonAsync("/api/auth/login", new { email = user.Email, password = TestUsers.Password }).ShouldBe(HttpStatusCode.OK);
    }

    // Scenario 5
    [Fact]
    public async Task Profile_Update_SavesOwnFields_RejectsTimeZoneRoleOrStatusFields()
    {
        var (user, client) = await factory.CreateUserClientAsync(SystemRole.Member);
        var updated = await (await client.PutAsJsonAsync("/api/users/me/profile", new
        {
            firstName = "Mona", lastName = "Lisa", displayName = "Mona L", phoneNumber = "+20 100 000 0000", jobTitle = "Dev",
            preferredLanguage = "ar-EG",
            notificationPreferences = new Dictionary<string, bool> { ["DueDateReminder"] = false },
        }).ShouldBe(HttpStatusCode.OK)).ReadAsync<UserResponse>();
        Assert.Equal("Mona L", updated.DisplayName);
        Assert.False(updated.NotificationPreferences["DueDateReminder"]);
        Assert.True(updated.NotificationPreferences["ProjectMembership"]);

        var profile = await (await client.GetAsync("/api/users/me/profile")).ReadAsync<UserResponse>();
        Assert.Equal("+20 100 000 0000", profile.PhoneNumber);

        // timeZone no longer exists, so it is refused like any other unknown field.
        await client.PutAsJsonAsync("/api/users/me/profile", new { firstName = "M", lastName = "L", displayName = "M", timeZone = "Africa/Cairo" })
            .ShouldBe(HttpStatusCode.BadRequest);
        await client.PutAsJsonAsync("/api/users/me/profile", new
        {
            firstName = "M", lastName = "L", displayName = "M",
            notificationPreferences = new Dictionary<string, bool> { ["TaskAssignment"] = false },
        }).ShouldBe(HttpStatusCode.BadRequest);
        await client.PutAsJsonAsync("/api/users/me/profile", new { firstName = "M", lastName = "L", displayName = "M", role = "Admin" })
            .ShouldBe(HttpStatusCode.BadRequest);
        await client.PutAsJsonAsync("/api/users/me/profile", new { firstName = "M", lastName = "L", displayName = "M", isActive = false })
            .ShouldBe(HttpStatusCode.BadRequest);

        var stored = await factory.WithDbAsync(db => db.Users.SingleAsync(u => u.Id == user.Id));
        Assert.Equal(SystemRole.Member, stored.Role);
        Assert.True(stored.IsActive);
    }

    // Scenario 6
    [Fact]
    public async Task EmailChange_AppliesOnlyAfterConfirmation()
    {
        var (user, client) = await factory.CreateUserClientAsync(SystemRole.Member);
        var other = await factory.CreateUserAsync(SystemRole.Member);
        var newEmail = $"new-{Guid.NewGuid():N}@tracker.test";

        await client.PostAsJsonAsync("/api/users/me/email", new { newEmail = other.Email }).ShouldBe(HttpStatusCode.Conflict);
        await client.PostAsJsonAsync("/api/users/me/email", new { newEmail }).ShouldBe(HttpStatusCode.Accepted);

        var pending = await (await client.GetAsync("/api/users/me/profile")).ReadAsync<UserResponse>();
        Assert.Equal(user.Email, pending.Email);
        Assert.Equal(newEmail, pending.PendingEmail);
        await factory.LoginAsync(user.Email!); // old address still signs in

        await factory.DispatchEmailsAsync();
        var token = factory.TokenFromLatestEmail(newEmail);
        await Anonymous.PostAsJsonAsync("/api/auth/confirm-email", new { userId = user.Id, email = newEmail, token = "bogus" }).ShouldBe(HttpStatusCode.BadRequest);
        await Anonymous.PostAsJsonAsync("/api/auth/confirm-email", new { userId = user.Id, email = newEmail, token }).ShouldBe(HttpStatusCode.NoContent);

        var newClient = await factory.LoginAsync(newEmail);
        var confirmed = await (await newClient.GetAsync("/api/users/me/profile")).ReadAsync<UserResponse>();
        Assert.Equal(newEmail, confirmed.Email);
        Assert.Null(confirmed.PendingEmail);
        await Anonymous.PostAsJsonAsync("/api/auth/login", new { email = user.Email, password = TestUsers.Password }).ShouldBe(HttpStatusCode.Unauthorized);
        Assert.DoesNotContain(factory.Logs.Messages, m => m.Contains(token));
    }

    // Scenario 7
    [Fact]
    public async Task Photo_ValidImageAccepted_InvalidOrLargeRefused_VisibleOnlyToAllowedUsers()
    {
        var (user, client) = await factory.CreateUserClientAsync(SystemRole.Member);
        var (_, stranger) = await factory.CreateUserClientAsync(SystemRole.Member);

        await client.PutAsync("/api/users/me/photo", PhotoContent("not an image at all"u8.ToArray(), "evil.png", "image/png"))
            .ShouldBe(HttpStatusCode.BadRequest);
        var big = new byte[2 * 1024 * 1024 + 1];
        PngBytes.CopyTo(big, 0);
        await client.PutAsync("/api/users/me/photo", PhotoContent(big, "big.png", "image/png")).ShouldBe(HttpStatusCode.BadRequest);

        // A path-traversal name is never used as a path: the stored name is always {userId}.{ext}.
        await client.PutAsync("/api/users/me/photo", PhotoContent(PngBytes, "../../me.png", "text/plain")).ShouldBe(HttpStatusCode.NoContent);
        var me = await (await client.GetAsync("/api/users/me/profile")).ReadAsync<UserResponse>();
        Assert.True(me.HasPhoto);
        var stored = await factory.WithDbAsync(db => db.Users.Where(u => u.Id == user.Id).Select(u => u.PhotoFileName).SingleAsync());
        Assert.Equal($"{user.Id}.png", stored);

        var photo = await client.GetAsync($"/api/users/{user.Id}/photo").ShouldBe(HttpStatusCode.OK);
        Assert.Equal("image/png", photo.Content.Headers.ContentType?.MediaType);
        Assert.Equal(PngBytes, await photo.Content.ReadAsByteArrayAsync());
        await stranger.GetAsync($"/api/users/{user.Id}/photo").ShouldBe(HttpStatusCode.NotFound);
        var admin = await factory.AdminClientAsync();
        await admin.GetAsync($"/api/users/{user.Id}/photo").ShouldBe(HttpStatusCode.OK);

        await client.DeleteAsync("/api/users/me/photo").ShouldBe(HttpStatusCode.NoContent);
        await client.GetAsync($"/api/users/{user.Id}/photo").ShouldBe(HttpStatusCode.NotFound);
    }

    private static readonly byte[] JpegBytes = [0xFF, 0xD8, 0xFF, 0xE0, 0x00, 0x10, 0x4A, 0x46, 0x49, 0x46, 0x00, 0x01, 0x01, 0x00, 0x00, 0x01];
    private static readonly byte[] WebpBytes = [.. "RIFF"u8, 0x24, 0x00, 0x00, 0x00, .. "WEBPVP8 "u8];

    [Theory]
    [InlineData("me.png", "png")]
    [InlineData("ME.PNG", "png")]   // any case
    [InlineData("me.jpg", "jpg")]
    [InlineData("me.jpeg", "jpg")]  // .jpeg and .jpg are both JPEG; stored as .jpg
    [InlineData("me.webp", "webp")]
    public async Task Photo_AllowedExtension_WithMatchingContent_IsAccepted(string fileName, string storedExtension)
    {
        var (user, client) = await factory.CreateUserClientAsync(SystemRole.Member);
        var bytes = storedExtension switch { "png" => PngBytes, "jpg" => JpegBytes, _ => WebpBytes };

        await client.PutAsync("/api/users/me/photo", PhotoContent(bytes, fileName, "application/octet-stream")).ShouldBe(HttpStatusCode.NoContent);

        var stored = await factory.WithDbAsync(db => db.Users.Where(u => u.Id == user.Id).Select(u => u.PhotoFileName).SingleAsync());
        Assert.Equal($"{user.Id}.{storedExtension}", stored);
    }

    [Theory]
    [InlineData("me.txt", "Only .png, .jpg, .jpeg or .webp files are accepted.")]   // not an image extension, even with PNG bytes
    [InlineData("me.gif", "Only .png, .jpg, .jpeg or .webp files are accepted.")]   // an image, but not an allowed type
    [InlineData("me", "Only .png, .jpg, .jpeg or .webp files are accepted.")]       // no extension at all
    [InlineData("me.png.exe", "Only .png, .jpg, .jpeg or .webp files are accepted.")] // only the last extension counts
    [InlineData("me.jpg", "The file's content does not match its extension.")]   // PNG bytes named .jpg
    [InlineData("me.webp", "The file's content does not match its extension.")]
    public async Task Photo_DisallowedExtension_OrMismatchedContent_IsRefused(string fileName, string error)
    {
        var (user, client) = await factory.CreateUserClientAsync(SystemRole.Member);

        var res = await client.PutAsync("/api/users/me/photo", PhotoContent(PngBytes, fileName, "image/png")).ShouldBe(HttpStatusCode.BadRequest);

        Assert.Contains(error, await res.Content.ReadAsStringAsync());
        Assert.Null(await factory.WithDbAsync(db => db.Users.Where(u => u.Id == user.Id).Select(u => u.PhotoFileName).SingleAsync()));
    }

    [Fact]
    public async Task DeactivatedUser_ExistingTokenRejected()
    {
        var (user, client) = await factory.CreateUserClientAsync(SystemRole.Member);
        await client.GetAsync("/api/users/me/profile").ShouldBe(HttpStatusCode.OK);
        var admin = await factory.AdminClientAsync();
        await admin.PatchAsJsonAsync($"/api/users/{user.Id}/status", new { isActive = false }).ShouldBe(HttpStatusCode.NoContent);
        await client.GetAsync("/api/users/me/profile").ShouldBe(HttpStatusCode.Unauthorized);
    }
}
