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
        await JoinAsync(project, user, existing, ct);

        if (await db.TrySaveAsync(ct, "The user is already a member of this project.") is { } saveError) return saveError;
        logger.LogInformation("User {UserId} added to project {ProjectId} by {ActorId}", user.Id, projectId, access.CallerId);
        return (await LoadMembersAsync(projectId, user.Id, ct)).Single();
    }

    /// <summary>
    /// Makes an active user an active member of the project if they aren't one yet, without saving — the caller's
    /// save commits it together with its own change (assigning a task, joining a team). The caller must have
    /// checked <see cref="ProjectContext.CanManage"/>. Returns <c>true</c> when the user was added.
    /// </summary>
    public async Task<Result<bool>> EnsureMemberAsync(Project project, string userId, CancellationToken ct)
    {
        var existing = await db.ProjectMembers.FirstOrDefaultAsync(m => m.ProjectId == project.Id && m.UserId == userId, ct);
        if (existing is { IsActive: true }) return false;

        var user = await db.Users.FirstOrDefaultAsync(u => u.Id == userId, ct);
        if (user is not { IsActive: true }) return Errors.Validation("userId", "The user must be an existing, active user.");

        await JoinAsync(project, user, existing, ct);
        logger.LogInformation("User {UserId} joined project {ProjectId} through an assignment by {ActorId}", user.Id, project.Id, access.CallerId);
        return true;
    }

    /// <summary>Adds or reactivates the membership, notifies the user, queues the membership email and audits it.</summary>
    private async Task JoinAsync(Project project, AppUser user, ProjectMember? existing, CancellationToken ct)
    {
        if (existing is null)
            db.ProjectMembers.Add(new ProjectMember { ProjectId = project.Id, UserId = user.Id, AddedById = access.CallerId, JoinedAt = db.UtcNow });
        else
        {
            existing.IsActive = true;
            existing.AddedById = access.CallerId;
            existing.JoinedAt = db.UtcNow;
        }

        notifications.Notify(user.Id, access.CallerId, NotificationType.ProjectMemberAdded,
            $"Added to {project.Key}", $"You were added to project {project.Name}.", NotificationEntities.Project, project.Id,
            NotificationData.ForProject(project));
        var actor = await db.Users.FirstOrDefaultAsync(u => u.Id == access.CallerId, ct);
        await outbox.EnqueueAsync(EmailCategory.ProjectMembership, user, EmailTemplateKeys.ProjectMembership, new Dictionary<string, string>
        {
            ["projectName"] = project.Name,
            ["projectKey"] = project.Key,
            ["link"] = outbox.AppLink($"projects/{project.Id}"),
        }.WithName("actor", actor, "An administrator"), ct);
        audit.Record(access.CallerId, "project.member_added", Entity, project.Id, newValues: new { UserId = user.Id });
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

        var isMember = await db.ProjectMembers.AnyAsync(m => m.ProjectId == projectId && m.UserId == userId && m.IsActive, ct);
        if (!isMember) return Errors.NotFound("Member");

        if (await LeaveProjectAsync(project, userId, query.OpenTasks, ct) is { } leaveError) return leaveError;

        if (await db.TrySaveAsync(ct) is { } saveError) return saveError;
        logger.LogInformation("User {UserId} removed from project {ProjectId} by {ActorId}", userId, projectId, access.CallerId);
        return Result.Ok();
    }

    /// <summary>
    /// Takes the user out of the project without saving, so the caller's save commits it together with its own change
    /// (removing a project member, or removing a team member, which also leaves the project). Their open tasks are
    /// refused (409) unless <paramref name="openTasks"/> is "unassign"; their team memberships end and the teams they
    /// lead lose their leader. The caller must have checked <see cref="ProjectContext.CanManage"/> and that the user
    /// is not the project's manager.
    /// </summary>
    public async Task<Error?> LeaveProjectAsync(Project project, string userId, string? openTasks, CancellationToken ct)
    {
        if (await HandleOpenTasksAsync(project.Id, userId, openTasks, ct) is { } taskError) return taskError;

        var member = await db.ProjectMembers.FirstOrDefaultAsync(m => m.ProjectId == project.Id && m.UserId == userId && m.IsActive, ct);
        if (member is not null) member.IsActive = false;
        var teamMemberships = await db.TeamMembers
            .Where(tm => tm.UserId == userId && tm.IsActive && tm.Team!.ProjectId == project.Id).ToListAsync(ct);
        foreach (var tm in teamMemberships) tm.IsActive = false;
        var ledTeams = await db.Teams.Where(t => t.ProjectId == project.Id && t.TeamLeaderId == userId).ToListAsync(ct);
        foreach (var team in ledTeams) team.TeamLeaderId = null;

        notifications.Notify(userId, access.CallerId, NotificationType.ProjectMemberRemoved,
            $"Removed from {project.Key}", $"You were removed from project {project.Name}.", NotificationEntities.Project, project.Id,
            NotificationData.ForProject(project));
        audit.Record(access.CallerId, "project.member_removed", Entity, project.Id, new { UserId = userId });
        return null;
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
