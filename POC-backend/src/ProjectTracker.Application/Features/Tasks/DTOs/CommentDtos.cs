using System.ComponentModel.DataAnnotations;

namespace ProjectTracker.Application.Features.Tasks.DTOs;

public class CommentRequest
{
    [Required, StringLength(TaskComment.ContentMaxLength, MinimumLength = 1)] public string? Content { get; init; }
}

public record CommentListQuery(
    [property: Range(1, int.MaxValue)] int Page = 1,
    [property: Range(1, PagingExtensions.MaxPageSize)] int PageSize = PagingExtensions.DefaultPageSize) : IPaged;

/// <summary>Contract Comment; <c>canEdit</c> is true for the author while the edit window is open.</summary>
public record CommentResponse(int Id, int TaskId, UserSummary Author, string Content, DateTime CreatedAt, DateTime UpdatedAt, bool CanEdit);
