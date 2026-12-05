namespace ProjectTracker.Domain.Entities;

/// <summary>data-model.md TaskComment.</summary>
public class TaskComment : ITimestamped
{
    public const int ContentMaxLength = 5000;

    /// <summary>Authors may edit or delete while now − CreatedAt ≤ 15 minutes (FR-025).</summary>
    public static readonly TimeSpan EditWindow = TimeSpan.FromMinutes(15);

    public int Id { get; set; }
    public int TaskId { get; set; }
    public WorkTask? Task { get; set; }
    public required string AuthorId { get; set; }
    public AppUser? Author { get; set; }
    public required string Content { get; set; }
    public DateTime CreatedAt { get; set; }
    public DateTime UpdatedAt { get; set; }
    public bool IsDeleted { get; set; }
    public string? DeletedById { get; set; }
}
