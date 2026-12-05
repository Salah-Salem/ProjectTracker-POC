
namespace ProjectTracker.Domain.Specifications;

/// <summary>Time-log rules (data-model.md TimeLog, FR-026, FR-028, research R15).</summary>
public static class TimeLogRules
{
    /// <summary>Owners may edit or delete their entries while now − CreatedAt ≤ 7 days.</summary>
    public static readonly TimeSpan CorrectionWindow = TimeSpan.FromDays(7);

    public static Error? Validate(DateOnly workDate, int durationMinutes, DateOnly ownerToday)
    {
        var errors = new Dictionary<string, string[]>();
        if (durationMinutes is < TimeLog.MinDurationMinutes or > TimeLog.MaxDurationMinutes)
            errors["durationMinutes"] = [$"Duration must be between {TimeLog.MinDurationMinutes} and {TimeLog.MaxDurationMinutes} minutes."];
        if (workDate > ownerToday)
            errors["workDate"] = ["The work date cannot be in the future."];
        return errors.Count == 0 ? null : Errors.Validation(errors);
    }

    /// <summary>"Today" for the future-date check: the UTC calendar date.</summary>
    public static DateOnly Today(DateTime utcNow) => DateOnly.FromDateTime(utcNow);

    /// <summary>The owner within the correction window, or an Admin at any time.</summary>
    public static bool CanModify(TimeLog log, string callerId, bool isAdmin, DateTime utcNow) =>
        isAdmin || (log.UserId == callerId && utcNow - log.CreatedAt <= CorrectionWindow);
}
