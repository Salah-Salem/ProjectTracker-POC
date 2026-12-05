namespace ProjectTracker.Domain.Common;

/// <summary>Entities whose CreatedAt/UpdatedAt are maintained by the persistence layer.</summary>
public interface ITimestamped
{
    DateTime CreatedAt { get; set; }
    DateTime UpdatedAt { get; set; }
}
