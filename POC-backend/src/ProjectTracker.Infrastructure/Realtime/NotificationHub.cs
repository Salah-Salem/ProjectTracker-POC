using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.SignalR;
using ProjectTracker.Application.Features.Notifications.DTOs;

namespace ProjectTracker.Infrastructure.Realtime;

/// <summary>Methods the server calls on a connected browser.</summary>
public interface INotificationClient
{
    /// <summary>A notification was just stored for the connected user.</summary>
    Task NotificationReceived(NotificationResponse notification);
}

/// <summary>
/// Real-time channel for in-app notifications. Server → client only: each connection is addressed
/// by its user id (the NameIdentifier claim), so every tab of the recipient gets the push.
/// </summary>
[Authorize]
public sealed class NotificationHub : Hub<INotificationClient>
{
    public const string Path = "/hubs/notifications";
}
