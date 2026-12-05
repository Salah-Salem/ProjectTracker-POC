namespace ProjectTracker.Domain.Entities;

/// <summary>data-model.md Team.</summary>
public class Team : ITimestamped
{
    public const int NameMaxLength = 100;
    public const int DescriptionMaxLength = 1000;

    public int Id { get; set; }
    public int ProjectId { get; set; }
    public Project? Project { get; set; }
    public required string Name { get; set; }
    public string? Description { get; set; }
    public string? TeamLeaderId { get; set; }
    public AppUser? TeamLeader { get; set; }
    public bool IsArchived { get; set; }
    public DateTime CreatedAt { get; set; }
    public DateTime UpdatedAt { get; set; }
    public int Version { get; set; }

    public List<TeamMember> Members { get; set; } = [];
}

/// <summary>data-model.md TeamMember.</summary>
public class TeamMember
{
    public int Id { get; set; }
    public int TeamId { get; set; }
    public Team? Team { get; set; }
    public required string UserId { get; set; }
    public AppUser? User { get; set; }
    public required string AddedById { get; set; }
    public DateTime JoinedAt { get; set; }
    public bool IsActive { get; set; } = true;
}
