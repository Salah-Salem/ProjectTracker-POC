using Microsoft.AspNetCore.SignalR;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Diagnostics;
using ProjectTracker.Application.Features.Notifications.DTOs;

namespace ProjectTracker.Infrastructure.Realtime;

/// <summary>
/// Pushes every notification over SignalR once it has been committed, so a push never announces
/// something that was rolled back. The stored row stays the source of truth: a push that fails or
/// finds no open connection is only logged, and the browser catches up from the inbox API.
/// </summary>
public sealed class RealtimeNotificationInterceptor(
    IHubContext<NotificationHub, INotificationClient> hub,
    ILogger<RealtimeNotificationInterceptor> logger) : SaveChangesInterceptor
{
    private readonly List<Notification> pending = [];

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

    public override void SaveChangesFailed(DbContextErrorEventData eventData) => pending.Clear();

    public override Task SaveChangesFailedAsync(DbContextErrorEventData eventData, CancellationToken cancellationToken = default)
    {
        pending.Clear();
        return Task.CompletedTask;
    }

    private void Capture(DbContext? context)
    {
        if (context is null) return;
        pending.AddRange(context.ChangeTracker.Entries<Notification>()
            .Where(e => e.State == EntityState.Added)
            .Select(e => e.Entity));
    }

    private async Task PushPendingAsync()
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
