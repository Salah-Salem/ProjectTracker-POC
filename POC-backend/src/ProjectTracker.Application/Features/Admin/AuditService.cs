using System.Text.Json;
using System.Text.Json.Nodes;

namespace ProjectTracker.Application.Features.Admin;

/// <summary>Writes audit entries into the current DbContext (FR-036). Secret-looking fields are stripped.</summary>
public sealed partial class AuditService(IAppDbContext db)
{
    private static readonly string[] SecretMarkers = ["password", "token", "secret", "hash", "stamp"];

    public void Record(string actorId, string action, string entityType, object entityId,
        object? oldValues = null, object? newValues = null)
    {
        db.AuditLogs.Add(new AuditLog
        {
            ActorId = actorId,
            Action = action,
            EntityType = entityType,
            EntityId = entityId.ToString()!,
            OldValues = Serialize(oldValues),
            NewValues = Serialize(newValues),
            CreatedAt = db.UtcNow,
        });
    }

    private static string? Serialize(object? values)
    {
        if (values is null) return null;
        var node = JsonSerializer.SerializeToNode(values, JsonSerializerOptions.Web);
        if (node is JsonObject obj)
        {
            foreach (var key in obj.Select(p => p.Key).ToList())
            {
                if (SecretMarkers.Any(m => key.Contains(m, StringComparison.OrdinalIgnoreCase)))
                    obj.Remove(key);
            }
        }
        return node?.ToJsonString();
    }
}
