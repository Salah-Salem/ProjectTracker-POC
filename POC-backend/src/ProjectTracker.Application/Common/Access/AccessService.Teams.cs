using Microsoft.EntityFrameworkCore;

namespace ProjectTracker.Application.Common.Access;

public sealed partial class AccessService
{
    private partial async Task<HashSet<int>> LedTeamIdsAsync(int projectId, string userId, CancellationToken ct) =>
        (await db.Teams.Where(t => t.ProjectId == projectId && t.TeamLeaderId == userId && !t.IsArchived)
            .Select(t => t.Id).ToListAsync(ct)).ToHashSet();

    /// <summary>Admins, the PM and the team's own leader manage a team's membership (FR-015).</summary>
    public static bool CanManageTeamMembers(ProjectContext ctx, int teamId) => ctx.CanManage || ctx.IsTeamLeaderOf(teamId);
}
