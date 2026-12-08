using Microsoft.EntityFrameworkCore;

namespace ProjectTracker.Application.Features.Users;

public sealed partial class UserService
{
    /// <summary>
    /// Deletes a user who never accepted their invitation and is not referenced anywhere (a
    /// mistaken invite). Everyone else is deactivated instead, so their history keeps its author
    /// (FR-003). Removes the user's notifications and cancels emails still queued for them.
    /// </summary>
    public async Task<Result> DeleteAsync(string id, CancellationToken ct)
    {
        var user = await users.FindByIdAsync(id);
        if (user is null) return Errors.NotFound("User");
        if (user.EmailConfirmed)
            return Errors.Conflict("Only users who have not accepted their invitation can be deleted. Deactivate this user instead.");
        if (await IsReferencedAsync(id, ct))
            return Errors.Conflict("This user is already part of projects or tasks. Deactivate this user instead.");

        await db.Notifications.Where(n => n.RecipientId == id).ExecuteDeleteAsync(ct);
        await db.PasswordChangeCodes.Where(c => c.UserId == id).ExecuteDeleteAsync(ct);
        await db.EmailOutbox.Where(m => m.Recipient == user.Email && m.Status == EmailStatus.Pending).ExecuteDeleteAsync(ct);

        var deleted = await users.DeleteAsync(user);
        if (!deleted.Succeeded) return IdentityErrors(deleted, "id");
        cache.Remove(UserCacheKeys.ActiveUser(id));
        audit.Record(access.CallerId, "user.deleted", "User", id, new { user.Email, Role = user.Role.ToString() });
        await db.SaveChangesAsync(ct);
        logger.LogInformation("User {UserId} deleted by {ActorId}", id, access.CallerId);
        return Result.Ok();
    }

    private async Task<bool> IsReferencedAsync(string id, CancellationToken ct) =>
        await db.Projects.AnyAsync(p => p.ProjectManagerId == id || p.CreatedById == id, ct)
        || await db.ProjectMembers.AnyAsync(m => m.UserId == id || m.AddedById == id, ct)
        || await db.Teams.AnyAsync(t => t.TeamLeaderId == id, ct)
        || await db.TeamMembers.AnyAsync(m => m.UserId == id || m.AddedById == id, ct)
        || await db.Tasks.AnyAsync(t => t.AssigneeId == id || t.ReporterId == id, ct)
        || await db.TaskStatusHistory.AnyAsync(h => h.ChangedById == id, ct)
        || await db.TaskAssignmentHistory.AnyAsync(h => h.OldAssigneeId == id || h.NewAssigneeId == id || h.ChangedById == id, ct)
        || await db.TaskComments.AnyAsync(c => c.AuthorId == id || c.DeletedById == id, ct)
        || await db.TimeLogs.AnyAsync(l => l.UserId == id, ct);
}
