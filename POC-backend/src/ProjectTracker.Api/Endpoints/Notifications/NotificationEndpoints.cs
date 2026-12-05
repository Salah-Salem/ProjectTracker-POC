
namespace ProjectTracker.Api.Endpoints.Notifications;

public static class NotificationEndpoints
{
    public static IEndpointRouteBuilder MapNotificationEndpoints(this IEndpointRouteBuilder app)
    {
        var group = app.MapGroup("/api/notifications").WithTags("Notifications");

        group.MapGet("/", async ([AsParameters] NotificationQuery query, NotificationService notifications, ICurrentUser me, CancellationToken ct) =>
                TypedResults.Ok(await notifications.ListAsync(me.Id, query, ct)))
            .WithName("ListNotifications").WithSummary("The caller's notifications, newest first, with the unread count");

        group.MapGet("/unread-count", async (NotificationService notifications, ICurrentUser me, CancellationToken ct) =>
                TypedResults.Ok(await notifications.UnreadCountAsync(me.Id, ct)))
            .WithName("UnreadNotificationCount").WithSummary("Number of unread notifications");

        group.MapPatch("/{notificationId:long}/read", async (long notificationId, NotificationService notifications, ICurrentUser me, CancellationToken ct) =>
                (await notifications.MarkReadAsync(me.Id, notificationId, ct)).ToHttp())
            .WithName("MarkNotificationRead").WithSummary("Mark one of your notifications read");

        group.MapPatch("/read-all", async (NotificationService notifications, ICurrentUser me, CancellationToken ct) =>
            {
                await notifications.MarkAllReadAsync(me.Id, ct);
                return TypedResults.NoContent();
            })
            .WithName("MarkAllNotificationsRead").WithSummary("Mark all your notifications read");

        return app;
    }
}
