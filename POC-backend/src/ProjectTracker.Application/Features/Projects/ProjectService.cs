using Microsoft.EntityFrameworkCore;

namespace ProjectTracker.Application.Features.Projects;

/// <summary>Projects (US1, FR-010–FR-013).</summary>
public sealed partial class ProjectService(
    IAppDbContext db,
    AccessService access,
    INotificationPublisher notifications,
    AuditService audit,
    ILogger<ProjectService> logger)
{
    private const string Entity = "Project";

    public async Task<Result<ProjectResponse>> CreateAsync(CreateProjectRequest request, CancellationToken ct)
    {
        if (await ValidateManagerAsync(request.ProjectManagerId!, ct) is { } managerError) return managerError;

        var project = new Project
        {
            // Placeholder until the id is known; replaced by GenerateKeyAsync before the second save.
            Key = "~" + Guid.NewGuid().ToString("N")[..(Project.KeyMaxLength - 1)],
            Name = request.Name!.Trim(),
            Description = string.IsNullOrWhiteSpace(request.Description) ? null : request.Description.Trim(),
            ProjectManagerId = request.ProjectManagerId,
            CreatedById = access.CallerId,
        };
        db.Projects.Add(project);
        EnsureMember(project, request.ProjectManagerId!);
        if (await db.TrySaveAsync(ct) is { } saveError) return saveError;
        project.Key = await GenerateKeyAsync(project.Id, ct);

        notifications.Notify(project.ProjectManagerId, access.CallerId, NotificationType.ProjectManagerAssigned,
            $"You manage {project.Key}", $"You were assigned as Project Manager of {project.Name}.", NotificationEntities.Project, project.Id,
                NotificationData.ForProject(project));
        audit.Record(access.CallerId, "project.created", Entity, project.Id, newValues: new { project.Key, project.Name, project.ProjectManagerId });
        await db.SaveChangesAsync(ct);
        logger.LogInformation("Project {ProjectId} ({Key}) created by {ActorId}", project.Id, project.Key, access.CallerId);

        await db.Entry(project).Reference(p => p.ProjectManager).LoadAsync(ct);
        return ProjectResponse.From(project);
    }

    public async Task<PagedResult<ProjectResponse>> ListAsync(ProjectListQuery query, CancellationToken ct)
    {
        var q = access.VisibleProjects().AsNoTracking().Include(p => p.ProjectManager).AsQueryable();
        if (!(query.IncludeArchived && access.IsAdmin)) q = q.Where(p => !p.IsArchived);
        if (query.Status is { } status) q = q.Where(p => p.Status == status);
        if (!string.IsNullOrWhiteSpace(query.Search))
        {
            var term = query.Search.Trim();
            var upper = term.ToUpperInvariant();
            var lower = term.ToLowerInvariant();
            q = q.Where(p => p.Key.Contains(upper) || p.Name.ToLower().Contains(lower));
        }
        var page = await q.OrderBy(p => p.Key).ToPageAsync(query, ct);
        return page.Map(ProjectResponse.From);
    }

    public async Task<Result<ProjectDetailResponse>> GetAsync(int id, CancellationToken ct)
    {
        var ctx = await access.GetProjectContextAsync(id, ct);
        if (ctx is not { CanSee: true }) return Errors.NotFound(Entity);
        return await BuildDetailAsync(ctx.Project, ct);
    }

    public async Task<Result<ProjectResponse>> UpdateAsync(int id, UpdateProjectRequest request, CancellationToken ct)
    {
        var ctx = await access.GetProjectContextAsync(id, ct);
        if (ctx is not { CanSee: true }) return Errors.NotFound(Entity);
        if (!ctx.CanManage) return Errors.Forbidden("Only an Admin or the project's manager can edit it.");
        var project = ctx.Project;
        if (project.IsArchived) return Errors.Conflict("Archived projects are read-only.");
        if (db.ExpectVersion(project, request.Version!.Value) is { } stale) return stale;

        var managerChanged = request.ProjectManagerId is { } newPm && newPm != project.ProjectManagerId;
        if (managerChanged)
        {
            if (!ctx.IsAdmin) return Errors.Forbidden("Only an Admin can change the Project Manager.");
            if (await ValidateManagerAsync(request.ProjectManagerId!, ct) is { } managerError) return managerError;
        }

        project.Name = request.Name!.Trim();
        project.Description = string.IsNullOrWhiteSpace(request.Description) ? null : request.Description.Trim();

        if (managerChanged)
        {
            var oldPm = project.ProjectManagerId;
            project.ProjectManagerId = request.ProjectManagerId;
            await EnsureMemberAsync(project, request.ProjectManagerId!, ct);
            notifications.Notify(project.ProjectManagerId, access.CallerId, NotificationType.ProjectManagerAssigned,
                $"You manage {project.Key}", $"You were assigned as Project Manager of {project.Name}.", NotificationEntities.Project, project.Id,
                NotificationData.ForProject(project));
            audit.Record(access.CallerId, "project.manager_changed", Entity, project.Id,
                new { ProjectManagerId = oldPm }, new { project.ProjectManagerId });
        }
        audit.Record(access.CallerId, "project.updated", Entity, project.Id, newValues: new { project.Name });

        if (await db.TrySaveAsync(ct) is { } saveError) return saveError;
        await db.Entry(project).Reference(p => p.ProjectManager).LoadAsync(ct);
        return ProjectResponse.From(project);
    }

    public async Task<Result<ProjectResponse>> ChangeStatusAsync(int id, ProjectStatusRequest request, CancellationToken ct)
    {
        var ctx = await access.GetProjectContextAsync(id, ct);
        if (ctx is not { CanSee: true }) return Errors.NotFound(Entity);
        if (!ctx.CanManage) return Errors.Forbidden("Only an Admin or the project's manager can change its status.");
        var project = ctx.Project;
        if (project.IsArchived) return Errors.Conflict("Archived projects are read-only.");
        if (db.ExpectVersion(project, request.Version!.Value) is { } stale) return stale;

        var to = request.Status!.Value;
        var from = project.Status;
        var openTasks = to == ProjectStatus.Closed ? await CountOpenTasksAsync(project.Id, ct) : 0;
        var transition = new ProjectTransitionContext(ctx.IsAdmin, project.ProjectManager?.IsActive == true, openTasks, request.Override);
        if (ProjectWorkflow.Check(from, to, transition) is { } error)
        {
            if (to == ProjectStatus.Closed && openTasks > 0)
                return error with { Extensions = new Dictionary<string, object?> { ["openTaskCount"] = openTasks } };
            return error;
        }

        project.Status = to;
        if (to == ProjectStatus.Closed) project.CompletedAt = db.UtcNow;
        else if (from == ProjectStatus.Closed) project.CompletedAt = null;

        if (to is ProjectStatus.OnHold or ProjectStatus.Resolved or ProjectStatus.Closed)
        {
            var members = await db.ProjectMembers.Where(m => m.ProjectId == project.Id && m.IsActive).Select(m => m.UserId).ToListAsync(ct);
            notifications.Notify(members, access.CallerId, NotificationType.ProjectStatusChanged,
                $"{project.Key} is {to}", $"Project {project.Name} moved from {from} to {to}.", NotificationEntities.Project, project.Id,
                new(NotificationData.ForProject(project)) { [NotificationData.From] = from.ToString(), [NotificationData.To] = to.ToString() });
        }
        audit.Record(access.CallerId, "project.status_changed", Entity, project.Id,
            new { Status = from.ToString() }, new { Status = to.ToString(), request.Override });

        if (await db.TrySaveAsync(ct) is { } saveError) return saveError;
        logger.LogInformation("Project {ProjectId} status {From} -> {To} by {ActorId}", project.Id, from, to, access.CallerId);
        return ProjectResponse.From(project);
    }

    public async Task<Result> ArchiveAsync(int id, CancellationToken ct)
    {
        var project = await db.Projects.FirstOrDefaultAsync(p => p.Id == id, ct);
        if (project is null) return Errors.NotFound(Entity);
        if (project.IsArchived) return Result.Ok();

        var old = project.Status;
        project.IsArchived = true;
        project.Status = ProjectStatus.Archived;
        audit.Record(access.CallerId, "project.archived", Entity, project.Id, new { Status = old.ToString() });
        logger.LogInformation("Project {ProjectId} archived by {ActorId}", project.Id, access.CallerId);
        await db.SaveChangesAsync(ct);
        return Result.Ok();
    }

    private async Task<ProjectDetailResponse> BuildDetailAsync(Project p, CancellationToken ct)
    {
        var memberCount = await db.ProjectMembers.CountAsync(m => m.ProjectId == p.Id && m.IsActive, ct);
        var stats = await GetStatsAsync(p.Id, ct);
        return new ProjectDetailResponse(
            p.Id, p.Key, p.Name, p.Description, p.Status, p.CompletedAt,
            UserSummary.From(p.ProjectManager), p.IsArchived, p.CreatedAt, p.UpdatedAt, p.Version,
            stats.TaskCounts, memberCount, stats.TeamCount, stats.EstimatedMinutes, stats.LoggedMinutes);
    }

    private async Task<Error?> ValidateManagerAsync(string userId, CancellationToken ct)
    {
        var ok = await db.Users.AnyAsync(u => u.Id == userId && u.IsActive && u.Role == SystemRole.ProjectManager, ct);
        return ok ? null : Errors.Validation("projectManagerId", "The Project Manager must be an active user with the ProjectManager role.");
    }

    /// <summary>"P{id}", or "P{id}A", "P{id}B"... if a legacy hand-entered key already took it.</summary>
    private async Task<string> GenerateKeyAsync(int id, CancellationToken ct)
    {
        var baseKey = $"P{id}";
        var candidate = baseKey;
        for (var suffix = 'A'; await db.Projects.AnyAsync(p => p.Key == candidate && p.Id != id, ct); suffix++)
            candidate = baseKey + suffix;
        return candidate;
    }

    private void EnsureMember(Project project, string userId) =>
        project.Members.Add(new ProjectMember { UserId = userId, AddedById = access.CallerId, JoinedAt = db.UtcNow });

    private async Task EnsureMemberAsync(Project project, string userId, CancellationToken ct)
    {
        var existing = await db.ProjectMembers.FirstOrDefaultAsync(m => m.ProjectId == project.Id && m.UserId == userId, ct);
        if (existing is null)
            db.ProjectMembers.Add(new ProjectMember { ProjectId = project.Id, UserId = userId, AddedById = access.CallerId, JoinedAt = db.UtcNow });
        else if (!existing.IsActive)
        {
            existing.IsActive = true;
            existing.JoinedAt = db.UtcNow;
        }
    }
}
