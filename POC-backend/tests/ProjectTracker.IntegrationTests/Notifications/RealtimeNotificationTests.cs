using System.Net;
using System.Net.Http.Json;
using System.Threading.Channels;
using Microsoft.AspNetCore.Http.Connections;
using Microsoft.AspNetCore.SignalR.Client;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;

namespace ProjectTracker.IntegrationTests.Notifications;

/// <summary>Real-time push over SignalR and the team-leader comment rule.</summary>
public class RealtimeNotificationTests(TrackerFactory factory) : IClassFixture<TrackerFactory>
{
    private static readonly TimeSpan Wait = TimeSpan.FromSeconds(10);

    private async Task<(ProjectResponse Project, HttpClient Pm)> ProjectAsync()
    {
        var admin = await factory.AdminClientAsync();
        var (project, _, pmClient) = await factory.CreateProjectWithPmAsync(admin);
        return (project, pmClient);
    }

    private async Task<(AppUser User, HttpClient Client)> MemberAsync(HttpClient pm, int projectId, SystemRole role = SystemRole.Member)
    {
        var (user, client) = await factory.CreateUserClientAsync(role);
        await pm.PostAsJsonAsync($"/api/projects/{projectId}/members", new { userId = user.Id }).ShouldBe(HttpStatusCode.Created);
        return (user, client);
    }

    private async Task<TeamResponse> TeamAsync(HttpClient pm, int projectId, string leaderId, params string[] memberIds)
    {
        var team = await (await pm.PostAsJsonAsync($"/api/projects/{projectId}/teams", new { name = $"T{Guid.NewGuid():N}"[..10], teamLeaderId = leaderId })
            .ShouldBe(HttpStatusCode.Created)).ReadAsync<TeamResponse>();
        foreach (var id in memberIds)
            await pm.PostAsJsonAsync($"/api/teams/{team.Id}/members", new { userId = id }).ShouldBe(HttpStatusCode.Created);
        return team;
    }

    private static async Task<TaskResponse> CreateTaskAsync(HttpClient client, int projectId, object body) =>
        await (await client.PostAsJsonAsync($"/api/projects/{projectId}/tasks", body).ShouldBe(HttpStatusCode.Created)).ReadAsync<TaskResponse>();

    /// <summary>Opens a hub connection as the client's user; pushes land in the returned channel.</summary>
    private async Task<(HubConnection Hub, ChannelReader<NotificationResponse> Pushes)> ConnectAsync(HttpClient client)
    {
        var token = client.DefaultRequestHeaders.Authorization!.Parameter!;
        var hub = new HubConnectionBuilder()
            .WithUrl(new Uri(factory.Server.BaseAddress, "hubs/notifications"), o =>
            {
                o.Transports = HttpTransportType.LongPolling; // the TestServer has no WebSockets
                o.HttpMessageHandlerFactory = _ => factory.Server.CreateHandler();
                o.AccessTokenProvider = () => Task.FromResult<string?>(token);
            })
            .AddJsonProtocol(o => o.PayloadSerializerOptions.Converters.Add(new System.Text.Json.Serialization.JsonStringEnumConverter()))
            .Build();
        var channel = Channel.CreateUnbounded<NotificationResponse>();
        hub.On<NotificationResponse>("NotificationReceived", n => channel.Writer.TryWrite(n));
        await hub.StartAsync();
        return (hub, channel.Reader);
    }

    private static async Task<NotificationResponse> NextAsync(ChannelReader<NotificationResponse> pushes, NotificationType type)
    {
        using var cts = new CancellationTokenSource(Wait);
        while (true)
        {
            var n = await pushes.ReadAsync(cts.Token);
            if (n.Type == type) return n;
        }
    }

    [Fact]
    public async Task Hub_RejectsAnonymousConnections()
    {
        var anonymous = factory.CreateClient();
        var res = await anonymous.PostAsync("/hubs/notifications/negotiate?negotiateVersion=1", null);
        Assert.Equal(HttpStatusCode.Unauthorized, res.StatusCode);
    }

    private static HttpRequestMessage CookieRequest(string path, string token, string? origin)
    {
        var req = new HttpRequestMessage(HttpMethod.Post, path);
        req.Headers.Add("Cookie", $"pt_at={token}");
        if (origin is not null) req.Headers.Add("Origin", origin);
        return req;
    }

    [Fact]
    public async Task SessionCookie_AuthenticatesHub_OnlyFromTheWebAppOrigin_AndOnlyOnHubPaths()
    {
        var (_, client) = await factory.CreateUserClientAsync(SystemRole.Member);
        var token = client.DefaultRequestHeaders.Authorization!.Parameter!;
        var raw = factory.CreateClient();
        const string negotiate = "/hubs/notifications/negotiate?negotiateVersion=1";

        Assert.Equal(HttpStatusCode.OK, (await raw.SendAsync(CookieRequest(negotiate, token, TrackerFactory.AppBaseUrl))).StatusCode);
        // Cross-site WebSocket hijacking: a foreign or missing Origin gets no identity from the cookie.
        Assert.Equal(HttpStatusCode.Unauthorized, (await raw.SendAsync(CookieRequest(negotiate, token, "https://evil.test"))).StatusCode);
        Assert.Equal(HttpStatusCode.Unauthorized, (await raw.SendAsync(CookieRequest(negotiate, token, null))).StatusCode);
        // The REST API still requires the Authorization header.
        var api = CookieRequest("/api/notifications/read-all", token, TrackerFactory.AppBaseUrl);
        api.Method = HttpMethod.Patch;
        Assert.Equal(HttpStatusCode.Unauthorized, (await raw.SendAsync(api)).StatusCode);
    }

    /// <summary>The browser's exact path: WebSocket only, no negotiate, identity from the cookie.</summary>
    [Fact]
    public async Task BrowserStyleWebSocket_WithSessionCookie_ReceivesPush()
    {
        var (project, pm) = await ProjectAsync();
        var (member, memberClient) = await MemberAsync(pm, project.Id);
        var token = memberClient.DefaultRequestHeaders.Authorization!.Parameter!;

        var hub = new HubConnectionBuilder()
            .WithUrl(new Uri(factory.Server.BaseAddress, "hubs/notifications"), o =>
            {
                o.Transports = HttpTransportType.WebSockets;
                o.SkipNegotiation = true;
                o.WebSocketFactory = async (ctx, ct) =>
                {
                    var ws = factory.Server.CreateWebSocketClient();
                    ws.ConfigureRequest = r =>
                    {
                        r.Headers.Cookie = $"pt_at={token}";
                        r.Headers.Origin = TrackerFactory.AppBaseUrl;
                    };
                    return await ws.ConnectAsync(ctx.Uri, ct);
                };
            })
            .AddJsonProtocol(o => o.PayloadSerializerOptions.Converters.Add(new System.Text.Json.Serialization.JsonStringEnumConverter()))
            .Build();
        var channel = Channel.CreateUnbounded<NotificationResponse>();
        hub.On<NotificationResponse>("NotificationReceived", n => channel.Writer.TryWrite(n));
        await hub.StartAsync();
        await using var _ = hub;

        var task = await CreateTaskAsync(pm, project.Id, new { title = "Over WS", assigneeId = member.Id });
        Assert.Equal(task.Id, (await NextAsync(channel.Reader, NotificationType.TaskAssigned)).RelatedEntityId);
    }

    [Fact]
    public async Task AssignedUser_ReceivesPush_WithStoredNotification()
    {
        var (project, pm) = await ProjectAsync();
        var (member, memberClient) = await MemberAsync(pm, project.Id);
        var (hub, pushes) = await ConnectAsync(memberClient);
        await using var _ = hub;

        var task = await CreateTaskAsync(pm, project.Id, new { title = "Realtime", assigneeId = member.Id });

        var pushed = await NextAsync(pushes, NotificationType.TaskAssigned);
        Assert.Equal(task.Id, pushed.RelatedEntityId);
        Assert.Equal($"/tasks/{task.Id}", pushed.ActionRoute);
        Assert.Null(pushed.ReadAt);
        // The push carries the committed row's id, so the client can mark it read.
        Assert.True(await factory.WithDbAsync(db => db.Notifications.AnyAsync(n => n.Id == pushed.Id && n.RecipientId == member.Id)));
    }

    [Fact]
    public async Task MemberComment_NotifiesLeaderOfTaskTeam_AndOfCommentersTeam_InRealTime()
    {
        var (project, pm) = await ProjectAsync();
        var (taskLeader, taskLeaderClient) = await MemberAsync(pm, project.Id, SystemRole.TeamLeader);
        var (ownLeader, _) = await MemberAsync(pm, project.Id, SystemRole.TeamLeader);
        var (otherLeader, _) = await MemberAsync(pm, project.Id, SystemRole.TeamLeader);
        var (commenter, commenterClient) = await MemberAsync(pm, project.Id);
        var (bystander, _) = await MemberAsync(pm, project.Id);

        var taskTeam = await TeamAsync(pm, project.Id, taskLeader.Id);
        await TeamAsync(pm, project.Id, ownLeader.Id, commenter.Id);   // the commenter's own team
        await TeamAsync(pm, project.Id, otherLeader.Id, bystander.Id); // unrelated team: not notified

        var task = await CreateTaskAsync(pm, project.Id, new { title = "Discuss", teamId = taskTeam.Id });
        var (hub, pushes) = await ConnectAsync(taskLeaderClient);
        await using var _ = hub;

        await commenterClient.PostAsJsonAsync($"/api/tasks/{task.Id}/comments", new { content = "Ready for review" }).ShouldBe(HttpStatusCode.Created);

        var pushed = await NextAsync(pushes, NotificationType.TaskCommented);
        Assert.Equal(task.Id, pushed.RelatedEntityId);
        Assert.Contains("Ready for review", pushed.Message);

        var recipients = await factory.WithDbAsync(db => db.Notifications
            .Where(n => n.Type == NotificationType.TaskCommented && n.RelatedEntityId == task.Id).Select(n => n.RecipientId).ToListAsync());
        Assert.Contains(taskLeader.Id, recipients);
        Assert.Contains(ownLeader.Id, recipients);
        Assert.DoesNotContain(otherLeader.Id, recipients);
        Assert.DoesNotContain(commenter.Id, recipients);
    }

    [Fact]
    public async Task LeaderCommenting_IsNotNotifiedAboutOwnComment()
    {
        var (project, pm) = await ProjectAsync();
        var (leader, leaderClient) = await MemberAsync(pm, project.Id, SystemRole.TeamLeader);
        var team = await TeamAsync(pm, project.Id, leader.Id);
        var task = await CreateTaskAsync(pm, project.Id, new { title = "Own", teamId = team.Id });

        await leaderClient.PostAsJsonAsync($"/api/tasks/{task.Id}/comments", new { content = "mine" }).ShouldBe(HttpStatusCode.Created);

        Assert.False(await factory.WithDbAsync(db => db.Notifications
            .AnyAsync(n => n.Type == NotificationType.TaskCommented && n.RelatedEntityId == task.Id && n.RecipientId == leader.Id)));
    }
}
