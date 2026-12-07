using Microsoft.AspNetCore.SignalR;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Diagnostics;
using ProjectTracker.Application.Features.Notifications.DTOs;

namespace ProjectTracker.Infrastructure.Realtime;

/// <summary>
/// Sends real-time pushes once a change has been committed, so a push never announces something that
/// was rolled back:
/// <list type="bullet">
///   <item>every new notification, to its recipient;</item>
///   <item>"comments changed" for every task whose comments were added, edited or deleted (soft delete
///   is an update), to the connections watching that task (<see cref="NotificationHub.WatchTask"/>).</item>
/// </list>
/// Catching this at SaveChanges means every write path is covered without the services knowing about
/// SignalR. The stored rows stay the source of truth: a push that fails or finds no open connection is
/// only logged, and the browser catches up over the REST API.
/// </summary>
public sealed class RealtimeInterceptor(
    IHubContext<NotificationHub, INotificationClient> hub,
    ILogger<RealtimeInterceptor> logger) : SaveChangesInterceptor
{
    private readonly List<Notification> pending = [];
    private readonly HashSet<int> changedCommentTasks = [];

    public override InterceptionResult<int> SavingChanges(DbContextEventData eventData, InterceptionResult<int> result)
    {
        Capture(eventData.Context);
        return result;
    }

    public override ValueTask<InterceptionResult<int>> SavingChangesAsync(DbContextEventData eventData,
        InterceptionResult<int> result, CancellationToken cancellationToken = default)
    {
        Capture(eventData.Context);
        return ValueTask.FromResult(result);
    }

    public override int SavedChanges(SaveChangesCompletedEventData eventData, int result)
    {
        PushPendingAsync().GetAwaiter().GetResult();
        return result;
    }

    public override async ValueTask<int> SavedChangesAsync(SaveChangesCompletedEventData eventData, int result,
        CancellationToken cancellationToken = default)
    {
        await PushPendingAsync();
        return result;
    }

    public override void SaveChangesFailed(DbContextErrorEventData eventData) => Discard();

    public override Task SaveChangesFailedAsync(DbContextErrorEventData eventData, CancellationToken cancellationToken = default)
    {
        Discard();
        return Task.CompletedTask;
    }

    private void Discard()
    {
        pending.Clear();
        changedCommentTasks.Clear();
    }

    private void Capture(DbContext? context)
    {
        if (context is null) return;
        pending.AddRange(context.ChangeTracker.Entries<Notification>()
            .Where(e => e.State == EntityState.Added)
            .Select(e => e.Entity));
        foreach (var entry in context.ChangeTracker.Entries<TaskComment>())
            if (entry.State is EntityState.Added or EntityState.Modified or EntityState.Deleted)
                changedCommentTasks.Add(entry.Entity.TaskId);
    }

    private async Task PushPendingAsync()
    {
        await PushNotificationsAsync();
        await PushCommentChangesAsync();
    }

    private async Task PushCommentChangesAsync()
    {
        if (changedCommentTasks.Count == 0) return;
        var taskIds = changedCommentTasks.ToList();
        changedCommentTasks.Clear();
        foreach (var taskId in taskIds)
        {
            try
            {
                await hub.Clients.Group(NotificationHub.TaskGroup(taskId)).CommentsChanged(taskId);
            }
            catch (Exception ex)
            {
                logger.LogWarning(ex, "Real-time push of comment changes on task {TaskId} failed", taskId);
            }
        }
    }

    private async Task PushNotificationsAsync()
    {
        if (pending.Count == 0) return;
        var batch = pending.ToList();
        pending.Clear();
        foreach (var n in batch)
        {
            try
            {
                // Not tied to the request's token: the business change is already committed.
                await hub.Clients.User(n.RecipientId).NotificationReceived(NotificationResponse.From(n));
            }
            catch (Exception ex)
            {
                logger.LogWarning(ex, "Real-time push of notification {NotificationId} failed", n.Id);
            }
        }
    }
}
