using Microsoft.EntityFrameworkCore;

namespace ProjectTracker.Application.Features.Notifications;

/// <summary>The caller's in-app inbox (US6, FR-030, FR-031).</summary>
public sealed class NotificationService(IAppDbContext db)
{
    public async Task<NotificationPage> ListAsync(string userId, NotificationQuery query, CancellationToken ct)
    {
        var mine = db.Notifications.AsNoTracking().Where(n => n.RecipientId == userId);
        var unread = await mine.CountAsync(n => n.ReadAt == null, ct);
        var q = query.UnreadOnly ? mine.Where(n => n.ReadAt == null) : mine;
        var page = await q.OrderByDescending(n => n.CreatedAt).ThenByDescending(n => n.Id).ToPageAsync(query, ct);
        return new NotificationPage(page.Items.Select(NotificationResponse.From).ToList(), page.Page, page.PageSize, page.TotalCount, unread);
    }

    public async Task<UnreadCountResponse> UnreadCountAsync(string userId, CancellationToken ct) =>
        new(await db.Notifications.CountAsync(n => n.RecipientId == userId && n.ReadAt == null, ct));

    public async Task<Result> MarkReadAsync(string userId, long id, CancellationToken ct)
    {
        var notification = await db.Notifications.FirstOrDefaultAsync(n => n.Id == id && n.RecipientId == userId, ct);
        if (notification is null) return Errors.NotFound("Notification");
        notification.ReadAt ??= db.UtcNow;
        await db.SaveChangesAsync(ct);
        return Result.Ok();
    }

    public async Task MarkAllReadAsync(string userId, CancellationToken ct)
    {
        var now = db.UtcNow;
        await db.Notifications.Where(n => n.RecipientId == userId && n.ReadAt == null)
            .ExecuteUpdateAsync(u => u.SetProperty(n => n.ReadAt, now), ct);
    }
}
