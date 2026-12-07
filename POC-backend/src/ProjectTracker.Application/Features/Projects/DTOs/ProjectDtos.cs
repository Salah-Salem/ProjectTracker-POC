using System.ComponentModel.DataAnnotations;

namespace ProjectTracker.Application.Features.Projects.DTOs;

// Field limits per data-model.md Project.

public class CreateProjectRequest
{
    [Required, StringLength(Project.NameMaxLength, MinimumLength = 1)] public string? Name { get; init; }

    [StringLength(Project.DescriptionMaxLength, ErrorMessage = "The description must be at most 500 characters.")]
    public string? Description { get; init; }

    [Required] public string? ProjectManagerId { get; init; }
}

public class UpdateProjectRequest
{
    [Required, StringLength(Project.NameMaxLength, MinimumLength = 1)] public string? Name { get; init; }

    [StringLength(Project.DescriptionMaxLength, ErrorMessage = "The description must be at most 500 characters.")]
    public string? Description { get; init; }

    public string? ProjectManagerId { get; init; }
    [Required] public int? Version { get; init; }
}

public class ProjectStatusRequest
{
    [Required] public ProjectStatus? Status { get; init; }
    public bool Override { get; init; }
    [Required] public int? Version { get; init; }
}

public record ProjectListQuery(
    ProjectStatus? Status = null,
    string? Search = null,
    bool IncludeArchived = false,
    [property: Range(1, int.MaxValue)] int Page = 1,
    [property: Range(1, PagingExtensions.MaxPageSize)] int PageSize = PagingExtensions.DefaultPageSize) : IPaged;

public record ProjectResponse(
    int Id,
    string Key,
    string Name,
    string? Description,
    ProjectStatus Status,
    DateTime? CompletedAt,
    UserSummary? ProjectManager,
    bool IsArchived,
    DateTime CreatedAt,
    DateTime UpdatedAt,
    int Version)
{
    public static ProjectResponse From(Project p) => new(
        p.Id, p.Key, p.Name, p.Description, p.Status, p.CompletedAt,
        UserSummary.From(p.ProjectManager), p.IsArchived, p.CreatedAt, p.UpdatedAt, p.Version);
}

/// <summary>Task counts per status (workflow order), plus overdue.</summary>
public record TaskCounts(int New, int ToDo, int Active, int Resolved, int Closed, int Overdue)
{
    public static readonly TaskCounts Empty = new(0, 0, 0, 0, 0, 0);
}

public record ProjectDetailResponse(
    int Id,
    string Key,
    string Name,
    string? Description,
    ProjectStatus Status,
    DateTime? CompletedAt,
    UserSummary? ProjectManager,
    bool IsArchived,
    DateTime CreatedAt,
    DateTime UpdatedAt,
    int Version,
    TaskCounts TaskCounts,
    int MemberCount,
    int TeamCount,
    int EstimatedMinutes,
    int LoggedMinutes);

public class RemoveMemberQuery
{
    /// <summary>Pass "unassign" to unassign the member's open tasks instead of refusing (US3).</summary>
    public string? OpenTasks { get; init; }
}
