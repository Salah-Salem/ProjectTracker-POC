using ErrorFactory = ProjectTracker.Domain.Common.Errors;

namespace ProjectTracker.Application.Common.Access;

/// <summary>Task rules from data-model.md "Derived rules" (FR-008, FR-018–FR-022).</summary>
public sealed partial class AccessService
{
    /// <summary>Admin/PM anywhere in the project; a Team Leader only with TeamId = one of their teams.</summary>
    public static bool CanCreateTask(ProjectContext ctx, int? teamId) => ctx.CanManage || ctx.IsTeamLeaderOf(teamId);

    /// <summary>Admin/PM, or the Team Leader of the task's team.</summary>
    public static bool CanEditTask(ProjectContext ctx, WorkTask task) => ctx.CanManage || ctx.IsTeamLeaderOf(task.TeamId);

    /// <summary>
    /// Admin/PM may assign to any active project member; a Team Leader only to active members of
    /// the task's team (which must be theirs). Null assignee means unassign.
    /// </summary>
    public static Error? CanAssign(ProjectContext ctx, WorkTask task, string? assigneeId, bool assigneeIsActiveMember, bool assigneeInTaskTeam)
    {
        if (!CanEditTask(ctx, task)) return ErrorFactory.Forbidden("You cannot assign this task.");
        if (assigneeId is null) return null;
        if (!assigneeIsActiveMember) return ErrorFactory.Validation("assigneeId", "The assignee must be an active member of the task's project.");
        if (!ctx.CanManage && !assigneeInTaskTeam) return ErrorFactory.Forbidden("Team Leaders can only assign tasks to members of their own team.");
        return null;
    }

    /// <summary>Admin/PM, the Team Leader of the task's team, or the assignee (own tasks only).</summary>
    public static bool CanChangeStatus(ProjectContext ctx, WorkTask task, string callerId) =>
        CanEditTask(ctx, task) || (ctx.IsMember && task.AssigneeId == callerId);

    /// <summary>Only Admins and the project's Project Manager may close from any status.</summary>
    public static bool CanOverrideStatus(ProjectContext ctx) => ctx.CanManage;
}
