using System.ComponentModel.DataAnnotations;
using System.Text.Json;

namespace ProjectTracker.Application.Features.Admin.DTOs;

public class EmailSettingsRequest
{
    [Required] public List<EmailCategory>? DisabledCategories { get; init; }
}

/// <summary>Contract EmailSettings; only non-essential categories can appear (data-model.md EmailSettings.DisabledCategories).</summary>
public record EmailSettingsResponse(IReadOnlyList<EmailCategory> DisabledCategories);

public record AuditQuery(
    string? EntityType = null,
    string? EntityId = null,
    string? ActorId = null,
    DateOnly? From = null,
    DateOnly? To = null,
    [property: Range(1, int.MaxValue)] int Page = 1,
    [property: Range(1, PagingExtensions.MaxPageSize)] int PageSize = PagingExtensions.DefaultPageSize) : IPaged;

public record AuditEntryResponse(
    long Id, UserSummary? Actor, string Action, string EntityType, string EntityId,
    JsonElement? OldValues, JsonElement? NewValues, DateTime CreatedAt);
