using static ProjectTracker.Domain.Enums.WorkTaskStatus;

namespace ProjectTracker.Domain.Specifications;

public enum StatusGroup { New, Active, Resolved, Closed }

/// <summary>Grouping used by every count and chart (spec US8 scenario 6). Blocked is also reported separately.</summary>
public static class StatusGroups
{
    public static readonly WorkTaskStatus[] NewStatuses = [New, ToDo];
    public static readonly WorkTaskStatus[] ActiveStatuses = [InProgress, InReview, Blocked, Reopened];

    public static StatusGroup Of(WorkTaskStatus status) => status switch
    {
        New or ToDo => StatusGroup.New,
        InProgress or InReview or Blocked or Reopened => StatusGroup.Active,
        Resolved => StatusGroup.Resolved,
        Closed => StatusGroup.Closed,
        _ => throw new ArgumentOutOfRangeException(nameof(status)),
    };
}
