using System.ComponentModel.DataAnnotations;

namespace ProjectTracker.Application.Features.Teams.DTOs;

// Field limits per data-model.md Team.

public class TeamRequest
{
    [Required, StringLength(Team.NameMaxLength, MinimumLength = 1)] public string? Name { get; init; }
    [StringLength(Team.DescriptionMaxLength)] public string? Description { get; init; }
    public string? TeamLeaderId { get; init; }
}

public class UpdateTeamRequest : TeamRequest
{
    [Required] public int? Version { get; init; }
}

public class UserRefRequest
{
    [Required] public string? UserId { get; init; }
}

public record TeamResponse(
    int Id,
    int ProjectId,
    string Name,
    string? Description,
    UserSummary? TeamLeader,
    int MemberCount,
    bool IsArchived,
    int Version);

public record TeamMemberWorkload(UserSummary User, int OpenTasks, int EstimatedMinutes, int LoggedMinutes);

public record TeamDetailResponse(
    int Id,
    int ProjectId,
    string Name,
    string? Description,
    UserSummary? TeamLeader,
    int MemberCount,
    bool IsArchived,
    int Version,
    IReadOnlyList<TeamMemberWorkload> Members);

public record TeamRef(int Id, string Name);

/// <summary>A project member (contract Member).</summary>
public record MemberResponse(UserSummary User, SystemRole Role, DateTime JoinedAt, IReadOnlyList<TeamRef> Teams);
