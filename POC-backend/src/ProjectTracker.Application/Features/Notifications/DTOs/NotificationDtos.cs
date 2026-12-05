using System.ComponentModel.DataAnnotations;

namespace ProjectTracker.Application.Features.Notifications.DTOs;

public record NotificationQuery(
    bool UnreadOnly = false,
    [property: Range(1, int.MaxValue)] int Page = 1,
    [property: Range(1, PagingExtensions.MaxPageSize)] int PageSize = PagingExtensions.DefaultPageSize) : IPaged;

/// <summary>Contract Notification; <c>actionRoute</c> is derived from the related entity.</summary>
public record NotificationResponse(
    long Id, NotificationType Type, string Title, string Message, string RelatedEntityType, int RelatedEntityId,
    string ActionRoute, DateTime CreatedAt, DateTime? ReadAt)
{
    public static string RouteFor(string entityType, int id) => entityType switch
    {
        NotificationEntities.Task => $"/tasks/{id}",
        NotificationEntities.Project => $"/projects/{id}",
        _ => "/",
    };

    public static NotificationResponse From(Notification n) => new(n.Id, n.Type, n.Title, n.Message, n.RelatedEntityType,
        n.RelatedEntityId, RouteFor(n.RelatedEntityType, n.RelatedEntityId), n.CreatedAt, n.ReadAt);
}

/// <summary>Contract NotificationPage: a page plus the caller's unread count.</summary>
public record NotificationPage(IReadOnlyList<NotificationResponse> Items, int Page, int PageSize, int TotalCount, int UnreadCount);

public record UnreadCountResponse(int Count);
