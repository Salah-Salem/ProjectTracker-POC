using Microsoft.EntityFrameworkCore;

namespace ProjectTracker.Application.Features.Projects;

/// <summary>Project membership (US2, FR-014).</summary>
public sealed partial class MembershipService(
    IAppDbContext db,
    AccessService access,
    INotificationPublisher notifications,
    IEmailOutbox outbox,
    AuditService audit,
    ILogger<MembershipService> logger)
{
    private const string Entity = "Project";

    public async Task<Result<IReadOnlyList<MemberResponse>>> ListAsync(int projectId, CancellationToken ct)
    {
        var ctx = await access.GetProjectContextAsync(projectId, ct);
        if (ctx is not { CanSee: true }) return Errors.NotFound(Entity);
        return await LoadMembersAsync(projectId, null, ct);
    }

    public async Task<Result<MemberResponse>> AddAsync(int projectId, UserRefRequest request, CancellationToken ct)
    {
        var ctx = await access.GetProjectContextAsync(projectId, ct);
        if (ctx is not { CanSee: true }) return Errors.NotFound(Entity);
        if (!ctx.CanManage) return Errors.Forbidden("Only an Admin or the project's manager can add members.");
        var project = ctx.Project;
        if (project.IsArchived) return Errors.Conflict("Archived projects are read-only.");

        var user = await db.Users.FirstOrDefaultAsync(u => u.Id == request.UserId, ct);
        if (user is not { IsActive: true }) return Errors.Validation("userId", "The user must be an existing, active user.");

        var existing = await db.ProjectMembers.FirstOrDefaultAsync(m => m.ProjectId == projectId && m.UserId == user.Id, ct);
        if (existing is { IsActive: true }) return Errors.Conflict("The user is already a member of this project.");
        if (existing is null)
            db.ProjectMembers.Add(new ProjectMember { ProjectId = projectId, UserId = user.Id, AddedById = access.CallerId, JoinedAt = db.UtcNow });
        else
        {
            existing.IsActive = true;
            existing.AddedById = access.CallerId;
            existing.JoinedAt = db.UtcNow;
        }

        notifications.Notify(user.Id, access.CallerId, NotificationType.ProjectMemberAdded,
            $"Added to {project.Key}", $"You were added to project {project.Name}.", NotificationEntities.Project, projectId);
        var actor = await db.Users.Where(u => u.Id == access.CallerId).Select(u => u.DisplayName).FirstOrDefaultAsync(ct) ?? "An administrator";
        await outbox.EnqueueAsync(EmailCategory.ProjectMembership, user, EmailTemplateKeys.ProjectMembership, new()
        {
            ["actor"] = actor,
            ["projectName"] = project.Name,
            ["projectKey"] = project.Key,
            ["link"] = outbox.AppLink($"projects/{projectId}"),
        }, ct);
        audit.Record(access.CallerId, "project.member_added", Entity, projectId, newValues: new { UserId = user.Id });

        if (await db.TrySaveAsync(ct, "The user is already a member of this project.") is { } saveError) return saveError;
        logger.LogInformation("User {UserId} added to project {ProjectId} by {ActorId}", user.Id, projectId, access.CallerId);
        return (await LoadMembersAsync(projectId, user.Id, ct)).Single();
    }

    public async Task<Result> RemoveAsync(int projectId, string userId, RemoveMemberQuery query, CancellationToken ct)
    {
        var ctx = await access.GetProjectContextAsync(projectId, ct);
        if (ctx is not { CanSee: true }) return Errors.NotFound(Entity);
        if (!ctx.CanManage) return Errors.Forbidden("Only an Admin or the project's manager can remove members.");
        var project = ctx.Project;
        if (project.IsArchived) return Errors.Conflict("Archived projects are read-only.");
        if (project.ProjectManagerId == userId)
            return Errors.Conflict("The Project Manager cannot be removed; assign a different manager first.");

        var member = await db.ProjectMembers.FirstOrDefaultAsync(m => m.ProjectId == projectId && m.UserId == userId && m.IsActive, ct);
        if (member is null) return Errors.NotFound("Member");

        if (await HandleOpenTasksAsync(projectId, userId, query.OpenTasks, ct) is { } taskError) return taskError;

        member.IsActive = false;
        var teamMemberships = await db.TeamMembers
            .Where(tm => tm.UserId == userId && tm.IsActive && tm.Team!.ProjectId == projectId).ToListAsync(ct);
        foreach (var tm in teamMemberships) tm.IsActive = false;
        var ledTeams = await db.Teams.Where(t => t.ProjectId == projectId && t.TeamLeaderId == userId).ToListAsync(ct);
        foreach (var team in ledTeams) team.TeamLeaderId = null;

        notifications.Notify(userId, access.CallerId, NotificationType.ProjectMemberRemoved,
            $"Removed from {project.Key}", $"You were removed from project {project.Name}.", NotificationEntities.Project, projectId);
        audit.Record(access.CallerId, "project.member_removed", Entity, projectId, new { UserId = userId });

        if (await db.TrySaveAsync(ct) is { } saveError) return saveError;
        logger.LogInformation("User {UserId} removed from project {ProjectId} by {ActorId}", userId, projectId, access.CallerId);
        return Result.Ok();
    }

    /// <summary>Open-task handling on removal (filled by US3: 409 unless openTasks=unassign).</summary>
    private partial Task<Error?> HandleOpenTasksAsync(int projectId, string userId, string? openTasks, CancellationToken ct);

    private async Task<List<MemberResponse>> LoadMembersAsync(int projectId, string? onlyUserId, CancellationToken ct)
    {
        var membersQuery = db.ProjectMembers.AsNoTracking().Where(m => m.ProjectId == projectId && m.IsActive);
        if (onlyUserId is not null) membersQuery = membersQuery.Where(m => m.UserId == onlyUserId);
        var members = await membersQuery.Include(m => m.User).ToListAsync(ct);

        var userIds = members.Select(m => m.UserId).ToList();
        var teams = await db.TeamMembers.AsNoTracking()
            .Where(tm => tm.IsActive && userIds.Contains(tm.UserId) && tm.Team!.ProjectId == projectId && !tm.Team.IsArchived)
            .Select(tm => new { tm.UserId, tm.TeamId, tm.Team!.Name })
            .ToListAsync(ct);
        var teamsByUser = teams.ToLookup(t => t.UserId, t => new TeamRef(t.TeamId, t.Name));

        return members
            .OrderBy(m => m.User!.DisplayName)
            .Select(m => new MemberResponse(UserSummary.From(m.User)!, m.User!.Role, m.JoinedAt,
                teamsByUser[m.UserId].OrderBy(t => t.Name).ToList()))
            .ToList();
    }
}
