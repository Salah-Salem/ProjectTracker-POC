using System.Text.Json;
using Microsoft.EntityFrameworkCore;

namespace ProjectTracker.Application.Features.Admin;

/// <summary>Audit-log browsing for Admins (FR-036).</summary>
public sealed partial class AuditService
{
    public async Task<PagedResult<AuditEntryResponse>> ListAsync(AuditQuery query, CancellationToken ct)
    {
        var q = db.AuditLogs.AsNoTracking().AsQueryable();
        if (!string.IsNullOrWhiteSpace(query.EntityType)) q = q.Where(a => a.EntityType == query.EntityType);
        if (!string.IsNullOrWhiteSpace(query.EntityId)) q = q.Where(a => a.EntityId == query.EntityId);
        if (!string.IsNullOrWhiteSpace(query.ActorId)) q = q.Where(a => a.ActorId == query.ActorId);
        if (query.From is { } from) { var start = from.ToDateTime(TimeOnly.MinValue, DateTimeKind.Utc); q = q.Where(a => a.CreatedAt >= start); }
        if (query.To is { } to) { var end = to.AddDays(1).ToDateTime(TimeOnly.MinValue, DateTimeKind.Utc); q = q.Where(a => a.CreatedAt < end); }

        var page = await q.OrderByDescending(a => a.CreatedAt).ThenByDescending(a => a.Id).ToPageAsync(query, ct);
        var actorIds = page.Items.Select(a => a.ActorId).Distinct().ToList();
        var actors = await db.Users.AsNoTracking().Where(u => actorIds.Contains(u.Id)).ToDictionaryAsync(u => u.Id, ct);

        return page.Map(a => new AuditEntryResponse(a.Id, UserSummary.From(actors.GetValueOrDefault(a.ActorId)), a.Action,
            a.EntityType, a.EntityId, Parse(a.OldValues), Parse(a.NewValues), a.CreatedAt));
    }

    private static JsonElement? Parse(string? json) =>
        json is null ? null : JsonDocument.Parse(json).RootElement.Clone();
}
