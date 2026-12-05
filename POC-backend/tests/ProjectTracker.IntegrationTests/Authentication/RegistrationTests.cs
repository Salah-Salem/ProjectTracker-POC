using System.Net;
using System.Net.Http.Json;
using Microsoft.EntityFrameworkCore;

namespace ProjectTracker.IntegrationTests.Authentication;

/// <summary>Public self-registration with an emailed activation link (spec US7 scenario 9, FR-004).</summary>
public class RegistrationTests(TrackerFactory factory) : IClassFixture<TrackerFactory>
{
    private HttpClient Anonymous => factory.CreateClient();

    private static string NewEmail() => $"self-{Guid.NewGuid():N}@tracker.test";

    private async Task RegisterAsync(string email) =>
        await Anonymous.PostAsJsonAsync("/api/auth/register", new { email, firstName = "Sam", lastName = "Self" })
            .ShouldBe(HttpStatusCode.Accepted);

    private Task<HttpResponseMessage> ActivateAsync(string email, string token, string password = TestUsers.Password) =>
        Anonymous.PostAsJsonAsync("/api/auth/activate", new { email, token, newPassword = password });

    [Fact]
    public async Task Register_EmailsActivationPageLink_ActivationSetsPassword_ThenUserCanSignIn()
    {
        var email = NewEmail();
        await RegisterAsync(email);
        await factory.DispatchEmailsAsync();

        var message = Assert.Single(factory.Emails.To(email));
        Assert.Contains($"{TrackerFactory.AppBaseUrl}/activate?email=", WebUtility.HtmlDecode(message.HtmlBody));

        // Cannot sign in before activation.
        await Anonymous.PostAsJsonAsync("/api/auth/login", new { email, password = TestUsers.Password })
            .ShouldBe(HttpStatusCode.Unauthorized);

        var token = factory.TokenFromLatestEmail(email);
        await ActivateAsync(email, token).ShouldBe(HttpStatusCode.NoContent);

        var client = await factory.LoginAsync(email);
        var me = await (await client.GetAsync("/api/auth/me")).ReadAsync<UserResponse>();
        Assert.Equal(SystemRole.Member, me.Role);
        Assert.True(me.InvitationAccepted);
        Assert.Equal("Sam Self", me.DisplayName);

        // Single use.
        await ActivateAsync(email, token, "An0ther#Pass").ShouldBe(HttpStatusCode.BadRequest);
    }

    [Fact]
    public async Task Register_SameResponse_ForExistingEmail_NoDuplicateAccount_UnactivatedGetsFreshLink()
    {
        // An activated account: same 202, no email, no change.
        await RegisterAsync(TrackerFactory.AdminEmail);
        await factory.DispatchEmailsAsync();
        Assert.Empty(factory.Emails.To(TrackerFactory.AdminEmail));
        var admin = await factory.WithDbAsync(db => db.Users.SingleAsync(u => u.Email == TrackerFactory.AdminEmail));
        Assert.Equal(SystemRole.Admin, admin.Role);

        // Registering again before activating sends a new link and keeps one account.
        var email = NewEmail();
        await RegisterAsync(email);
        await RegisterAsync(email);
        await factory.DispatchEmailsAsync();
        Assert.Equal(2, factory.Emails.To(email).Count);
        Assert.Equal(1, await factory.WithDbAsync(db => db.Users.CountAsync(u => u.Email == email)));
    }

    [Fact]
    public async Task Register_Validates_AndRefusesRoleOrPasswordFields()
    {
        await Anonymous.PostAsJsonAsync("/api/auth/register", new { email = "not-an-email", firstName = "A", lastName = "B" })
            .ShouldBe(HttpStatusCode.BadRequest);
        await Anonymous.PostAsJsonAsync("/api/auth/register", new { email = NewEmail(), lastName = "B" })
            .ShouldBe(HttpStatusCode.BadRequest);
        await Anonymous.PostAsJsonAsync("/api/auth/register", new { email = NewEmail(), firstName = "A", lastName = "B", role = "Admin" })
            .ShouldBe(HttpStatusCode.BadRequest);
    }

    [Fact]
    public async Task ActivationLink_ExpiresAfter72Hours()
    {
        var email = NewEmail();
        await RegisterAsync(email);
        await factory.DispatchEmailsAsync();
        var token = factory.TokenFromLatestEmail(email);

        factory.Clock.Advance(TimeSpan.FromHours(73));
        await ActivateAsync(email, token).ShouldBe(HttpStatusCode.BadRequest);
    }

    [Theory]
    [InlineData("/activate", "/api/auth/activate")]
    [InlineData("/login", "/api/auth/login")]
    [InlineData("/register", "/api/auth/register")]
    public async Task Pages_AreServedAnonymously(string path, string apiCall)
    {
        var res = await Anonymous.GetAsync(path).ShouldBe(HttpStatusCode.OK);
        Assert.Equal("text/html", res.Content.Headers.ContentType?.MediaType);
        Assert.Contains(apiCall, await res.Content.ReadAsStringAsync());
    }
}
