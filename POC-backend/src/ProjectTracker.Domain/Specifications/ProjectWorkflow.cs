using static ProjectTracker.Domain.Enums.ProjectStatus;

namespace ProjectTracker.Domain.Specifications;

public sealed record ProjectTransitionContext(bool IsAdmin, bool HasActiveManager, int OpenTaskCount, bool Override);

/// <summary>Project status rules (data-model.md "Project status transitions", FR-011).</summary>
public static class ProjectWorkflow
{
    private static readonly Dictionary<ProjectStatus, ProjectStatus[]> Allowed = new()
    {
        [New] = [Active, OnHold],
        [Active] = [OnHold, Resolved, Closed],
        [OnHold] = [Active],
        [Resolved] = [Closed, Active],
        [Closed] = [Active], // Admin-only reopen
        [Archived] = [],
    };

    /// <summary>Returns null when the transition is allowed, otherwise the reason.</summary>
    public static Error? Check(ProjectStatus from, ProjectStatus to, ProjectTransitionContext ctx)
    {
        if (to == Archived)
            return Errors.Conflict("Use the archive action to archive a project.");
        if (!Allowed[from].Contains(to))
            return Errors.Conflict($"A project cannot move from {from} to {to}.");
        if (from == Closed && !ctx.IsAdmin)
            return Errors.Forbidden("Only an Admin can reopen a closed project.");
        if (to == Active && !ctx.HasActiveManager)
            return Errors.Conflict("A project needs an active Project Manager before it can become Active.");
        if (to == Closed && ctx.OpenTaskCount > 0 && !(ctx.Override && ctx.IsAdmin))
            return Errors.Conflict($"The project still has {ctx.OpenTaskCount} open task(s). Resolve or close them first, or ask an Admin to override.");
        return null;
    }
}
