using Microsoft.EntityFrameworkCore;

namespace ProjectTracker.Application.Features.Teams;

/// <summary>Teams inside a project (US2, FR-015, FR-016).</summary>
public sealed partial class TeamService(
    IAppDbContext db,
    AccessService access,
    MembershipService membership,
    INotificationPublisher notifications,
    AuditService audit,
    ILogger<TeamService> logger)
{
    private const string Entity = "Team";
    private const string DuplicateName = "A team with this name already exists in the project.";

    public async Task<Result<IReadOnlyList<TeamResponse>>> ListAsync(int projectId, CancellationToken ct)
    {
        var ctx = await access.GetProjectContextAsync(projectId, ct);
        if (ctx is not { CanSee: true }) return Errors.NotFound("Project");

        var teams = await db.Teams.AsNoTracking()
            .Where(t => t.ProjectId == projectId && !t.IsArchived)
            .OrderBy(t => t.Name)
            .Select(t => new TeamResponse(t.Id, t.ProjectId, t.Name, t.Description,
                t.TeamLeader == null ? null : new UserSummary(t.TeamLeader.Id, t.TeamLeader.DisplayName, t.TeamLeader.Email!, t.TeamLeader.FirstName, t.TeamLeader.LastName, t.TeamLeader.PhotoFileName != null),
                t.Members.Count(m => m.IsActive), t.IsArchived, t.Version))
            .ToListAsync(ct);
        return teams;
    }

    public async Task<Result<TeamResponse>> CreateAsync(int projectId, TeamRequest request, CancellationToken ct)
    {
        var ctx = await access.GetProjectContextAsync(projectId, ct);
        if (ctx is not { CanSee: true }) return Errors.NotFound("Project");
        if (!ctx.CanManage) return Errors.Forbidden("Only an Admin or the project's manager can create teams.");
        if (ctx.Project.IsArchived) return Errors.Conflict("Archived projects are read-only.");

        var name = request.Name!.Trim();
        if (await NameTakenAsync(projectId, name, null, ct)) return Errors.Conflict(DuplicateName);
        if (request.TeamLeaderId is { } leaderId && await ValidateLeaderAsync(ctx.Project, leaderId, null, ct) is { } leaderError)
            return leaderError;

        var team = new Team { ProjectId = projectId, Name = name, Description = request.Description, TeamLeaderId = request.TeamLeaderId };
        db.Teams.Add(team);
        if (request.TeamLeaderId is { } leader) JoinTeam(team, leader);
        if (await db.TrySaveAsync(ct, DuplicateName) is { } saveError) return saveError;

        audit.Record(access.CallerId, "team.created", Entity, team.Id, newValues: new { team.ProjectId, team.Name, team.TeamLeaderId });
        await db.SaveChangesAsync(ct);
        logger.LogInformation("Team {TeamId} created in project {ProjectId} by {ActorId}", team.Id, projectId, access.CallerId);
        return await ToResponseAsync(team, ct);
    }

    public async Task<Result<TeamDetailResponse>> GetAsync(int teamId, CancellationToken ct)
    {
        var (team, ctx) = await LoadAsync(teamId, ct);
        if (team is null || ctx is not { CanSee: true }) return Errors.NotFound(Entity);

        var members = await db.TeamMembers.AsNoTracking()
            .Where(m => m.TeamId == teamId && m.IsActive)
            .Include(m => m.User)
            .OrderBy(m => m.User!.DisplayName)
            .ToListAsync(ct);
        var workload = await GetWorkloadAsync(team, members.Select(m => m.UserId).ToList(), ct);

        var summary = await ToResponseAsync(team, ct);
        return new TeamDetailResponse(summary.Id, summary.ProjectId, summary.Name, summary.Description, summary.TeamLeader,
            summary.MemberCount, summary.IsArchived, summary.Version,
            members.Select(m =>
            {
                var w = workload.GetValueOrDefault(m.UserId);
                return new TeamMemberWorkload(UserSummary.From(m.User)!, w.OpenTasks, w.EstimatedMinutes, w.LoggedMinutes);
            }).ToList());
    }

    public async Task<Result<TeamResponse>> UpdateAsync(int teamId, UpdateTeamRequest request, CancellationToken ct)
    {
        var (team, ctx) = await LoadAsync(teamId, ct);
        if (team is null || ctx is not { CanSee: true }) return Errors.NotFound(Entity);
        if (!ctx.CanManage) return Errors.Forbidden("Only an Admin or the project's manager can edit teams.");
        if (team.IsArchived || ctx.Project.IsArchived) return Errors.Conflict("Archived teams are read-only.");
        if (db.ExpectVersion(team, request.Version!.Value) is { } stale) return stale;

        var name = request.Name!.Trim();
        if (await NameTakenAsync(team.ProjectId, name, team.Id, ct)) return Errors.Conflict(DuplicateName);

        var oldLeader = team.TeamLeaderId;
        if (request.TeamLeaderId != oldLeader && request.TeamLeaderId is { } leaderId)
        {
            if (await ValidateLeaderAsync(ctx.Project, leaderId, team.Id, ct) is { } leaderError) return leaderError;
            await JoinTeamAsync(team, leaderId, ct);
        }

        team.Name = name;
        team.Description = request.Description;
        team.TeamLeaderId = request.TeamLeaderId;
        audit.Record(access.CallerId, "team.updated", Entity, team.Id,
            new { TeamLeaderId = oldLeader }, new { team.Name, team.TeamLeaderId });

        if (await db.TrySaveAsync(ct, DuplicateName) is { } saveError) return saveError;
        return await ToResponseAsync(team, ct);
    }

    public async Task<Result> ArchiveAsync(int teamId, CancellationToken ct)
    {
        var (team, ctx) = await LoadAsync(teamId, ct);
        if (team is null || ctx is not { CanSee: true }) return Errors.NotFound(Entity);
        if (!ctx.CanManage) return Errors.Forbidden("Only an Admin or the project's manager can archive teams.");
        if (team.IsArchived) return Result.Ok();

        team.IsArchived = true;
        audit.Record(access.CallerId, "team.archived", Entity, team.Id);
        logger.LogInformation("Team {TeamId} archived by {ActorId}", team.Id, access.CallerId);
        await db.SaveChangesAsync(ct);
        return Result.Ok();
    }

    public async Task<Result<MemberResponse>> AddMemberAsync(int teamId, UserRefRequest request, CancellationToken ct)
    {
        var (team, ctx) = await LoadAsync(teamId, ct);
        if (team is null || ctx is not { CanSee: true }) return Errors.NotFound(Entity);
        if (!AccessService.CanManageTeamMembers(ctx, teamId)) return Errors.Forbidden("Only an Admin, the PM or this team's leader can change its members.");
        if (team.IsArchived || ctx.Project.IsArchived) return Errors.Conflict("Archived teams are read-only.");

        var userId = request.UserId!;
        var existing = await db.TeamMembers.FirstOrDefaultAsync(m => m.TeamId == teamId && m.UserId == userId, ct);
        if (existing is { IsActive: true }) return Errors.Conflict("The user is already a member of this team.");
        if (await OtherTeamErrorAsync(team.ProjectId, userId, team.Id, ct) is { } otherTeam) return otherTeam;

        var projectMember = await db.ProjectMembers.AsNoTracking()
            .FirstOrDefaultAsync(m => m.ProjectId == team.ProjectId && m.UserId == userId && m.IsActive, ct);
        var joinedAt = projectMember?.JoinedAt ?? db.UtcNow;
        if (projectMember is null)
        {
            // Admins and the PM may add any active user: a non-member joins the project in the same save.
            // Team Leaders can't add project members (FR-014), so they keep the project-member rule.
            if (!ctx.CanManage) return Errors.Conflict("Team members must be active members of the project.");
            var joined = await membership.EnsureMemberAsync(ctx.Project, userId, ct);
            if (joined.Error is { } joinError) return joinError;
        }
        await JoinTeamAsync(team, userId, ct);

        notifications.Notify(userId, access.CallerId, NotificationType.TeamMemberAdded,
            $"Added to team {team.Name}", $"You were added to team {team.Name} in {ctx.Project.Key}.", NotificationEntities.Project, team.ProjectId,
            new(NotificationData.ForProject(ctx.Project)) { [NotificationData.TeamName] = team.Name });
        audit.Record(access.CallerId, "team.member_added", Entity, team.Id, newValues: new { UserId = userId });
        if (await db.TrySaveAsync(ct, "The user is already a member of this team.") is { } saveError) return saveError;

        var user = await db.Users.AsNoTracking().FirstAsync(u => u.Id == userId, ct);
        return new MemberResponse(UserSummary.From(user)!, user.Role, joinedAt, [new TeamRef(team.Id, team.Name)]);
    }

    /// <summary>
    /// Removing a team member also removes them from the team's project (Admin or the PM only, because it ends a
    /// project membership). Their open tasks in the project are refused (409) unless <c>openTasks=unassign</c>.
    /// The project's own manager only leaves the team: they can't be removed from the project they manage.
    /// </summary>
    public async Task<Result> RemoveMemberAsync(int teamId, string userId, RemoveMemberQuery query, CancellationToken ct)
    {
        var (team, ctx) = await LoadAsync(teamId, ct);
        if (team is null || ctx is not { CanSee: true }) return Errors.NotFound(Entity);
        if (!ctx.CanManage)
            return Errors.Forbidden("Only an Admin or the project's manager can remove team members, because it also removes them from the project.");
        if (team.IsArchived || ctx.Project.IsArchived) return Errors.Conflict("Archived teams are read-only.");

        var member = await db.TeamMembers.FirstOrDefaultAsync(m => m.TeamId == teamId && m.UserId == userId && m.IsActive, ct);
        if (member is null) return Errors.NotFound("Team member");

        if (ctx.Project.ProjectManagerId == userId)
        {
            member.IsActive = false;
            if (team.TeamLeaderId == userId) team.TeamLeaderId = null;
        }
        else if (await membership.LeaveProjectAsync(ctx.Project, userId, query.OpenTasks, ct) is { } leaveError)
            return leaveError; // also ends this team membership and clears the leader

        notifications.Notify(userId, access.CallerId, NotificationType.TeamMemberRemoved,
            $"Removed from team {team.Name}", $"You were removed from team {team.Name} in {ctx.Project.Key}.", NotificationEntities.Project, team.ProjectId,
            new(NotificationData.ForProject(ctx.Project)) { [NotificationData.TeamName] = team.Name });
        audit.Record(access.CallerId, "team.member_removed", Entity, team.Id, new { UserId = userId });
        if (await db.TrySaveAsync(ct) is { } saveError) return saveError;
        logger.LogInformation("User {UserId} removed from team {TeamId} by {ActorId}", userId, teamId, access.CallerId);
        return Result.Ok();
    }

    /// <summary>Per-member open tasks and estimated/logged minutes (filled by US3 and US5).</summary>
    private partial Task<Dictionary<string, (int OpenTasks, int EstimatedMinutes, int LoggedMinutes)>> GetWorkloadAsync(
        Team team, IReadOnlyCollection<string> userIds, CancellationToken ct);

    private async Task<(Team? Team, ProjectContext? Ctx)> LoadAsync(int teamId, CancellationToken ct)
    {
        var team = await db.Teams.FirstOrDefaultAsync(t => t.Id == teamId, ct);
        if (team is null) return (null, null);
        return (team, await access.GetProjectContextAsync(team.ProjectId, ct));
    }

    private Task<bool> NameTakenAsync(int projectId, string name, int? exceptId, CancellationToken ct)
    {
        var lower = name.ToLower();
        return db.Teams.AnyAsync(t => t.ProjectId == projectId && !t.IsArchived && t.Id != exceptId && t.Name.ToLower() == lower, ct);
    }

    /// <summary>
    /// The leader must be an active user with the TeamLeader role. Only Admins and the PM set leaders, so a leader
    /// outside the project joins it in the caller's save.
    /// </summary>
    private async Task<Error?> ValidateLeaderAsync(Project project, string userId, int? teamId, CancellationToken ct)
    {
        var ok = await db.Users.AnyAsync(u => u.Id == userId && u.IsActive && u.Role == SystemRole.TeamLeader, ct);
        if (!ok) return Errors.Conflict("The team leader must be an active user with the TeamLeader role.");
        // The leader joins the team, so the one-team-per-project rule applies to them too.
        if (await OtherTeamErrorAsync(project.Id, userId, teamId, ct) is { } otherTeam) return otherTeam;
        return (await membership.EnsureMemberAsync(project, userId, ct)).Error;
    }

    /// <summary>
    /// A user belongs to at most one team per project: a 409 naming the other active, non-archived team of the
    /// project they are in (other than <paramref name="exceptTeamId"/>), or null when they are free to join.
    /// </summary>
    private async Task<Error?> OtherTeamErrorAsync(int projectId, string userId, int? exceptTeamId, CancellationToken ct)
    {
        var other = await db.TeamMembers
            .Where(m => m.UserId == userId && m.IsActive && m.TeamId != exceptTeamId
                && m.Team!.ProjectId == projectId && !m.Team.IsArchived)
            .Select(m => m.Team!.Name)
            .FirstOrDefaultAsync(ct);
        return other is null ? null
            : Errors.Conflict($"The user is already a member of team \"{other}\" in this project. Remove them from that team first.");
    }

    private void JoinTeam(Team team, string userId) =>
        team.Members.Add(new TeamMember { UserId = userId, AddedById = access.CallerId, JoinedAt = db.UtcNow });

    private async Task JoinTeamAsync(Team team, string userId, CancellationToken ct)
    {
        var existing = await db.TeamMembers.FirstOrDefaultAsync(m => m.TeamId == team.Id && m.UserId == userId, ct);
        if (existing is null)
            db.TeamMembers.Add(new TeamMember { TeamId = team.Id, UserId = userId, AddedById = access.CallerId, JoinedAt = db.UtcNow });
        else if (!existing.IsActive)
        {
            existing.IsActive = true;
            existing.AddedById = access.CallerId;
            existing.JoinedAt = db.UtcNow;
        }
    }

    private async Task<TeamResponse> ToResponseAsync(Team team, CancellationToken ct)
    {
        var leader = team.TeamLeaderId is null ? null : await db.Users.AsNoTracking().FirstOrDefaultAsync(u => u.Id == team.TeamLeaderId, ct);
        var memberCount = await db.TeamMembers.CountAsync(m => m.TeamId == team.Id && m.IsActive, ct);
        return new TeamResponse(team.Id, team.ProjectId, team.Name, team.Description, UserSummary.From(leader),
            memberCount, team.IsArchived, team.Version);
    }
}
