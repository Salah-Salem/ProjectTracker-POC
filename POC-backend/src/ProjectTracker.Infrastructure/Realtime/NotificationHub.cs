using System.Security.Claims;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.SignalR;
using Microsoft.EntityFrameworkCore;
using ProjectTracker.Application.Common.Access;
using ProjectTracker.Application.Features.Notifications.DTOs;

namespace ProjectTracker.Infrastructure.Realtime;

/// <summary>Methods the server calls on a connected browser.</summary>
public interface INotificationClient
{
    /// <summary>A notification was just stored for the connected user.</summary>
    Task NotificationReceived(NotificationResponse notification);

    /// <summary>
    /// A comment on a task this connection watches was added, edited or deleted. Only the task id is
    /// sent: the browser refetches the comments over the REST API, which applies the caller's own
    /// rights (e.g. "can edit") — so a push never carries data the receiver could not read.
    /// </summary>
    Task CommentsChanged(int taskId);
}

/// <summary>
/// The app's real-time channel (one WebSocket per browser tab).
/// <list type="bullet">
///   <item>Notifications: addressed by user id (the NameIdentifier claim), so every tab of the recipient gets them.</item>
///   <item>Task pages: a tab showing a task calls <see cref="WatchTask"/> and joins that task's group, so
///   comments posted by anyone appear immediately for everyone looking at the task.</item>
/// </list>
/// </summary>
[Authorize]
public sealed class NotificationHub(IAppDbContext db) : Hub<INotificationClient>
{
    public const string Path = "/hubs/notifications";

    /// <summary>The SignalR group of everyone currently looking at one task.</summary>
    public static string TaskGroup(int taskId) => $"task:{taskId}";

    /// <summary>
    /// Starts receiving <see cref="INotificationClient.CommentsChanged"/> for a task. Uses the same rule as
    /// reading its comments (Admin, the project's PM or an active project member); returns false, and joins
    /// nothing, when the task does not exist or the caller may not see it.
    /// </summary>
    public async Task<bool> WatchTask(int taskId)
    {
        var projectId = await db.Tasks.AsNoTracking().Where(t => t.Id == taskId)
            .Select(t => (int?)t.ProjectId).FirstOrDefaultAsync(Context.ConnectionAborted);
        if (projectId is null) return false;

        // The connection's user, with the database role ActiveUserMiddleware set on the connect request.
        var access = new AccessService(db, new PrincipalCurrentUser(Context.User!));
        var ctx = await access.GetProjectContextAsync(projectId.Value, Context.ConnectionAborted);
        if (ctx is not { CanSee: true }) return false;

        await Groups.AddToGroupAsync(Context.ConnectionId, TaskGroup(taskId), Context.ConnectionAborted);
        return true;
    }

    /// <summary>Stops receiving comment changes for a task (also implicit when the connection closes).</summary>
    public Task UnwatchTask(int taskId) =>
        Groups.RemoveFromGroupAsync(Context.ConnectionId, TaskGroup(taskId), Context.ConnectionAborted);
}

/// <summary>The hub connection's user as an <see cref="ICurrentUser"/>, so hub methods reuse <see cref="AccessService"/>.</summary>
internal sealed class PrincipalCurrentUser(ClaimsPrincipal principal) : ICurrentUser
{
    public string Id => principal.FindFirstValue(ClaimTypes.NameIdentifier)
        ?? throw new InvalidOperationException("Caller is not authenticated.");

    public SystemRole Role => Enum.TryParse<SystemRole>(principal.FindFirstValue(ClaimTypes.Role), out var r) ? r : SystemRole.Member;

    public bool IsAdmin => Role == SystemRole.Admin;
}
