using System.ComponentModel.DataAnnotations;
using System.Text.Json;

namespace ProjectTracker.Application.Features.Notifications.DTOs;

public record NotificationQuery(
    bool UnreadOnly = false,
    [property: Range(1, int.MaxValue)] int Page = 1,
    [property: Range(1, PagingExtensions.MaxPageSize)] int PageSize = PagingExtensions.DefaultPageSize) : IPaged;

/// <summary>
/// Contract Notification; <c>actionRoute</c> is derived from the related entity. <c>title</c>/<c>message</c> are an
/// English copy; <c>data</c> holds the values the web app needs to show it in the reader's language (null for old rows).
/// </summary>
public record NotificationResponse(
    long Id, NotificationType Type, string Title, string Message, string RelatedEntityType, int RelatedEntityId,
    string ActionRoute, DateTime CreatedAt, DateTime? ReadAt, IReadOnlyDictionary<string, string>? Data)
{
    public static string RouteFor(string entityType, int id) => entityType switch
    {
        NotificationEntities.Task => $"/tasks/{id}",
        NotificationEntities.Project => $"/projects/{id}",
        _ => "/",
    };

    public static NotificationResponse From(Notification n) => new(n.Id, n.Type, n.Title, n.Message, n.RelatedEntityType,
        n.RelatedEntityId, RouteFor(n.RelatedEntityType, n.RelatedEntityId), n.CreatedAt, n.ReadAt, ParseData(n.Data));

    private static Dictionary<string, string>? ParseData(string? json)
    {
        if (string.IsNullOrEmpty(json)) return null;
        try { return JsonSerializer.Deserialize<Dictionary<string, string>>(json); }
        catch (JsonException) { return null; }
    }
}

/// <summary>Contract NotificationPage: a page plus the caller's unread count.</summary>
public record NotificationPage(IReadOnlyList<NotificationResponse> Items, int Page, int PageSize, int TotalCount, int UnreadCount);

public record UnreadCountResponse(int Count);
