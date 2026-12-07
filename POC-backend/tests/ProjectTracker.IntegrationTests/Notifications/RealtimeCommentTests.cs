using System.Net;
using System.Net.Http.Json;
using System.Threading.Channels;
using Microsoft.AspNetCore.Http.Connections;
using Microsoft.AspNetCore.SignalR.Client;

namespace ProjectTracker.IntegrationTests.Notifications;

/// <summary>Live comments: everyone looking at a task sees comment changes immediately.</summary>
public class RealtimeCommentTests(TrackerFactory factory) : IClassFixture<TrackerFactory>
{
    private static readonly TimeSpan Wait = TimeSpan.FromSeconds(10);
    private static readonly TimeSpan Quiet = TimeSpan.FromMilliseconds(700);

    private sealed record Watcher(HubConnection Hub, ChannelReader<int> Changes) : IAsyncDisposable
    {
        public ValueTask DisposeAsync() => Hub.DisposeAsync();
    }

    /// <summary>Opens a hub connection as the client's user; every CommentsChanged task id lands in the channel.</summary>
    private async Task<Watcher> ConnectAsync(HttpClient client)
    {
        var token = client.DefaultRequestHeaders.Authorization!.Parameter!;
        var hub = new HubConnectionBuilder()
            .WithUrl(new Uri(factory.Server.BaseAddress, "hubs/notifications"), o =>
            {
                o.Transports = HttpTransportType.LongPolling; // the TestServer has no WebSockets
                o.HttpMessageHandlerFactory = _ => factory.Server.CreateHandler();
                o.AccessTokenProvider = () => Task.FromResult<string?>(token);
            })
            .Build();
        var channel = Channel.CreateUnbounded<int>();
        hub.On<int>("CommentsChanged", id => channel.Writer.TryWrite(id));
        await hub.StartAsync();
        return new Watcher(hub, channel.Reader);
    }

    private static async Task<int> NextAsync(ChannelReader<int> changes)
    {
        using var cts = new CancellationTokenSource(Wait);
        return await changes.ReadAsync(cts.Token);
    }

    /// <summary>Nothing arrives within a short window (pushes are sent right after the commit).</summary>
    private static async Task AssertNothingAsync(ChannelReader<int> changes)
    {
        using var cts = new CancellationTokenSource(Quiet);
        try
        {
            var id = await changes.ReadAsync(cts.Token);
            Assert.Fail($"Unexpected CommentsChanged for task {id}.");
        }
        catch (OperationCanceledException) { }
    }

    private async Task<(int ProjectId, HttpClient Pm, HttpClient Member, TaskResponse Task)> SetupAsync()
    {
        var admin = await factory.AdminClientAsync();
        var (project, _, pm) = await factory.CreateProjectWithPmAsync(admin);
        var (member, memberClient) = await factory.CreateUserClientAsync(SystemRole.Member);
        await pm.PostAsJsonAsync($"/api/projects/{project.Id}/members", new { userId = member.Id }).ShouldBe(HttpStatusCode.Created);
        var task = await (await pm.PostAsJsonAsync($"/api/projects/{project.Id}/tasks", new { title = "Live", assigneeId = member.Id })
            .ShouldBe(HttpStatusCode.Created)).ReadAsync<TaskResponse>();
        return (project.Id, pm, memberClient, task);
    }

    [Fact]
    public async Task Watchers_SeeCommentsAddedEditedAndDeleted_ByAnotherUser()
    {
        var (_, pm, member, task) = await SetupAsync();
        await using var pmPage = await ConnectAsync(pm);
        Assert.True(await pmPage.Hub.InvokeAsync<bool>("WatchTask", task.Id));

        // The member posts: the PM's open task page is told at once.
        var comment = await (await member.PostAsJsonAsync($"/api/tasks/{task.Id}/comments", new { content = "On it" })
            .ShouldBe(HttpStatusCode.Created)).ReadAsync<CommentResponse>();
        Assert.Equal(task.Id, await NextAsync(pmPage.Changes));

        await member.PutAsJsonAsync($"/api/comments/{comment.Id}", new { content = "On it, ETA Friday" }).ShouldBe(HttpStatusCode.OK);
        Assert.Equal(task.Id, await NextAsync(pmPage.Changes));

        await member.DeleteAsync($"/api/comments/{comment.Id}").ShouldBe(HttpStatusCode.NoContent);
        Assert.Equal(task.Id, await NextAsync(pmPage.Changes));
    }

    [Fact]
    public async Task OnlyWatchersOfThatTask_AreTold_AndUnwatchStopsIt()
    {
        var (projectId, pm, member, task) = await SetupAsync();
        var other = await (await pm.PostAsJsonAsync($"/api/projects/{projectId}/tasks", new { title = "Other" })
            .ShouldBe(HttpStatusCode.Created)).ReadAsync<TaskResponse>();
        await using var otherPage = await ConnectAsync(pm);
        Assert.True(await otherPage.Hub.InvokeAsync<bool>("WatchTask", other.Id));
        await using var memberPage = await ConnectAsync(member);
        Assert.True(await memberPage.Hub.InvokeAsync<bool>("WatchTask", task.Id));

        await pm.PostAsJsonAsync($"/api/tasks/{task.Id}/comments", new { content = "First" }).ShouldBe(HttpStatusCode.Created);
        Assert.Equal(task.Id, await NextAsync(memberPage.Changes));
        await AssertNothingAsync(otherPage.Changes);

        await memberPage.Hub.InvokeAsync("UnwatchTask", task.Id);
        await pm.PostAsJsonAsync($"/api/tasks/{task.Id}/comments", new { content = "Second" }).ShouldBe(HttpStatusCode.Created);
        await AssertNothingAsync(memberPage.Changes);
    }

    [Fact]
    public async Task WatchTask_IsRefused_ForUnknownTasks_AndUsersOutsideTheProject()
    {
        var (_, pm, _, task) = await SetupAsync();
        var (_, outsiderClient) = await factory.CreateUserClientAsync(SystemRole.Member);
        await using var outsider = await ConnectAsync(outsiderClient);

        Assert.False(await outsider.Hub.InvokeAsync<bool>("WatchTask", task.Id));
        Assert.False(await outsider.Hub.InvokeAsync<bool>("WatchTask", 999_999));

        await pm.PostAsJsonAsync($"/api/tasks/{task.Id}/comments", new { content = "Private" }).ShouldBe(HttpStatusCode.Created);
        await AssertNothingAsync(outsider.Changes);
    }
}
