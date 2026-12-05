using System.ComponentModel.DataAnnotations;

namespace ProjectTracker.Application.Features.TimeTracking.DTOs;

// Rules per data-model.md TimeLog; duration and future-date checks run in TimeLogRules so the field is always named.

public class TimeLogRequest
{
    [Required] public DateOnly? WorkDate { get; init; }
    [Required] public int? DurationMinutes { get; init; }
    [StringLength(TimeLog.DescriptionMaxLength)] public string? Description { get; init; }
}

public record TimeLogQuery(
    string? UserId = null,
    int? ProjectId = null,
    DateOnly? From = null,
    DateOnly? To = null,
    [property: Range(1, int.MaxValue)] int Page = 1,
    [property: Range(1, PagingExtensions.MaxPageSize)] int PageSize = PagingExtensions.DefaultPageSize) : IPaged;

public record TimeSummaryQuery(DateOnly? From = null, DateOnly? To = null);

public record TimeLogResponse(
    int Id, int TaskId, string TaskKey, UserSummary User, DateOnly WorkDate, int DurationMinutes, string? Description,
    DateTime CreatedAt, DateTime UpdatedAt)
{
    public static TimeLogResponse From(TimeLog l) => new(l.Id, l.TaskId, l.Task!.Key, UserSummary.From(l.User)!, l.WorkDate,
        l.DurationMinutes, l.Description, l.CreatedAt, l.UpdatedAt);
}

/// <summary>Contract TimeLogPage: a page plus the total minutes of every matching entry.</summary>
public record TimeLogPage(IReadOnlyList<TimeLogResponse> Items, int Page, int PageSize, int TotalCount, int TotalMinutes);

public record UserMinutes(UserSummary User, int Minutes);

public record TaskMinutes(int TaskId, string TaskKey, int? EstimatedMinutes, int LoggedMinutes);

public record TimeSummaryResponse(int TotalMinutes, IReadOnlyList<UserMinutes> ByUser, IReadOnlyList<TaskMinutes> ByTask);
