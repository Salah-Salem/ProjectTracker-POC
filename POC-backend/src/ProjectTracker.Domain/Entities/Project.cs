namespace ProjectTracker.Domain.Entities;

/// <summary>data-model.md Project.</summary>
public class Project : ITimestamped
{
    public const int KeyMaxLength = 10;
    public const int NameMaxLength = 150;
    public const int DescriptionMaxLength = 500;

    public int Id { get; set; }

    /// <summary>Server-generated as "P{Id}" once the project is saved; prefixes task keys.</summary>
    public required string Key { get; set; }
    public required string Name { get; set; }
    public string? Description { get; set; }
    public ProjectStatus Status { get; set; } = ProjectStatus.New;
    public DateTime? CompletedAt { get; set; }

    public string? ProjectManagerId { get; set; }
    public AppUser? ProjectManager { get; set; }

    public required string CreatedById { get; set; }
    public int NextTaskNumber { get; set; } = 1;
    public bool IsArchived { get; set; }

    public DateTime CreatedAt { get; set; }
    public DateTime UpdatedAt { get; set; }
    public int Version { get; set; }

    public List<ProjectMember> Members { get; set; } = [];
}

/// <summary>data-model.md ProjectMember.</summary>
public class ProjectMember
{
    public int Id { get; set; }
    public int ProjectId { get; set; }
    public Project? Project { get; set; }
    public required string UserId { get; set; }
    public AppUser? User { get; set; }
    public required string AddedById { get; set; }
    public DateTime JoinedAt { get; set; }
    public bool IsActive { get; set; } = true;
}
