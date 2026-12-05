namespace ProjectTracker.Domain.Entities;

/// <summary>data-model.md TimeLog.</summary>
public class TimeLog : ITimestamped
{
    public const int MinDurationMinutes = 1;
    public const int MaxDurationMinutes = 1440;
    public const int DescriptionMaxLength = 1000;

    public int Id { get; set; }
    public int TaskId { get; set; }
    public WorkTask? Task { get; set; }
    public required string UserId { get; set; }
    public AppUser? User { get; set; }
    public DateOnly WorkDate { get; set; }
    public int DurationMinutes { get; set; }
    public string? Description { get; set; }
    public DateTime CreatedAt { get; set; }
    public DateTime UpdatedAt { get; set; }
    public bool IsDeleted { get; set; }
}
