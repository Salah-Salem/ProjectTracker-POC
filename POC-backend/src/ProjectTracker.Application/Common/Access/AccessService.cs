using Microsoft.EntityFrameworkCore;

namespace ProjectTracker.Application.Common.Access;

/// <summary>The caller's relationship to one project (research R6).</summary>
public sealed record ProjectContext(
    Project Project,
    bool IsAdmin,
    bool IsProjectManager,
    bool IsMember,
    IReadOnlySet<int> LedTeamIds)
{
    /// <summary>Admins, the project's PM and active members can see the project (FR-024).</summary>
    public bool CanSee => IsAdmin || IsProjectManager || IsMember;

    /// <summary>Admins and the project's PM manage details, members and teams (FR-012).</summary>
    public bool CanManage => IsAdmin || IsProjectManager;

    public bool IsTeamLeaderOf(int? teamId) => teamId is { } id && LedTeamIds.Contains(id);
}

/// <summary>
/// Single home for resource-level authorization (research R6, data-model.md "Derived rules").
/// A user's system role caps what project membership grants.
/// </summary>
public sealed partial class AccessService(IAppDbContext db, ICurrentUser caller)
{
    public string CallerId => caller.Id;
    public SystemRole CallerRole => caller.Role;
    public bool IsAdmin => caller.IsAdmin;

    /// <summary>Loads the (tracked) project and the caller's rights on it; null when it does not exist.</summary>
    public async Task<ProjectContext?> GetProjectContextAsync(int projectId, CancellationToken ct = default)
    {
        var project = await db.Projects.Include(p => p.ProjectManager).FirstOrDefaultAsync(p => p.Id == projectId, ct);
        if (project is null) return null;

        var me = caller.Id;
        var isPm = project.ProjectManagerId == me && caller.Role is SystemRole.ProjectManager or SystemRole.Admin;
        var isMember = await db.ProjectMembers.AnyAsync(m => m.ProjectId == projectId && m.UserId == me && m.IsActive, ct);
        var ledTeams = caller.Role == SystemRole.TeamLeader && isMember
            ? await LedTeamIdsAsync(projectId, me, ct)
            : new HashSet<int>();

        return new ProjectContext(project, caller.IsAdmin, isPm, isMember, ledTeams);
    }

    /// <summary>Projects the caller may see: all for Admins; otherwise managed or active-member projects.</summary>
    public IQueryable<Project> VisibleProjects()
    {
        if (caller.IsAdmin) return db.Projects;
        var me = caller.Id;
        return db.Projects.Where(p => p.ProjectManagerId == me || p.Members.Any(m => m.UserId == me && m.IsActive));
    }

    /// <summary>True when the caller and <paramref name="otherUserId"/> are active members of a common project.</summary>
    public Task<bool> SharesProjectWithAsync(string otherUserId, CancellationToken ct = default)
    {
        var me = caller.Id;
        return db.ProjectMembers.AnyAsync(m => m.UserId == me && m.IsActive &&
            db.ProjectMembers.Any(o => o.ProjectId == m.ProjectId && o.UserId == otherUserId && o.IsActive), ct);
    }

    /// <summary>Teams in the project led by the user (filled by US2).</summary>
    private partial Task<HashSet<int>> LedTeamIdsAsync(int projectId, string userId, CancellationToken ct);
}
