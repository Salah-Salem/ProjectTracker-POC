using Microsoft.EntityFrameworkCore;

namespace ProjectTracker.Application.Features.Tasks;

/// <summary>Task comments (US4, FR-025).</summary>
public sealed class CommentService(IAppDbContext db, AccessService access, INotificationPublisher notifications, AuditService audit)
{
    private const string Entity = "Comment";
    private const int SnippetLength = 120;

    public async Task<Result<PagedResult<CommentResponse>>> ListAsync(int taskId, CommentListQuery query, CancellationToken ct)
    {
        var (task, ctx) = await LoadTaskAsync(taskId, ct);
        if (task is null || ctx is not { CanSee: true }) return Errors.NotFound("Task");

        var page = await db.TaskComments.AsNoTracking()
            .Where(c => c.TaskId == taskId && !c.IsDeleted)
            .Include(c => c.Author)
            .OrderBy(c => c.CreatedAt).ThenBy(c => c.Id)
            .ToPageAsync(query, ct);
        return page.Map(ToResponse);
    }

    public async Task<Result<CommentResponse>> CreateAsync(int taskId, CommentRequest request, CancellationToken ct)
    {
        var (task, ctx) = await LoadTaskAsync(taskId, ct);
        if (task is null || ctx is not { CanSee: true }) return Errors.NotFound("Task");
        if (task.IsArchived || ctx.Project.IsArchived) return Errors.Conflict("Archived tasks are read-only.");

        var content = request.Content!.Trim();
        if (content.Length == 0) return Errors.Validation("content", "The comment cannot be empty.");
        var comment = new TaskComment { TaskId = taskId, AuthorId = access.CallerId, Content = content };
        db.TaskComments.Add(comment);
        await db.SaveChangesAsync(ct);

        var author = await db.Users.FirstAsync(u => u.Id == access.CallerId, ct);
        var snippet = content.Length <= SnippetLength ? content : content[..SnippetLength] + "…";
        var leaderIds = await TeamLeadersToNotifyAsync(task, access.CallerId, ct);
        notifications.Notify([task.AssigneeId, task.ReporterId, .. leaderIds], access.CallerId, NotificationType.TaskCommented,
            $"New comment on {task.Key}", $"{author.DisplayName} commented on {task.Key}: {snippet}", NotificationEntities.Task, task.Id);
        await db.SaveChangesAsync(ct);

        comment.Author = author;
        return ToResponse(comment);
    }

    public async Task<Result<CommentResponse>> UpdateAsync(int commentId, CommentRequest request, CancellationToken ct)
    {
        var (comment, ctx) = await LoadCommentAsync(commentId, ct);
        if (comment is null || ctx is not { CanSee: true }) return Errors.NotFound(Entity);
        if (!IsEditableByCaller(comment)) return Errors.Forbidden("Only the author can edit a comment, within 15 minutes of posting it.");

        var content = request.Content!.Trim();
        if (content.Length == 0) return Errors.Validation("content", "The comment cannot be empty.");
        comment.Content = content;
        await db.SaveChangesAsync(ct);
        await db.Entry(comment).Reference(c => c.Author).LoadAsync(ct);
        return ToResponse(comment);
    }

    public async Task<Result> DeleteAsync(int commentId, CancellationToken ct)
    {
        var (comment, ctx) = await LoadCommentAsync(commentId, ct);
        if (comment is null || ctx is not { CanSee: true }) return Errors.NotFound(Entity);
        var ownWithinWindow = IsEditableByCaller(comment);
        if (!ownWithinWindow && !ctx.CanManage)
            return Errors.Forbidden("Only the author (within 15 minutes), an Admin or the project's manager can delete a comment.");

        comment.IsDeleted = true;
        comment.DeletedById = access.CallerId;
        if (!ownWithinWindow)
            audit.Record(access.CallerId, "comment.moderated", Entity, comment.Id, new { comment.AuthorId, comment.TaskId });
        await db.SaveChangesAsync(ct);
        return Result.Ok();
    }

    /// <summary>
    /// Leaders of the project's active teams that either own the task or have the commenter as an
    /// active member. The publisher drops the commenter, so a leader commenting is never self-notified.
    /// </summary>
    private async Task<List<string?>> TeamLeadersToNotifyAsync(WorkTask task, string commenterId, CancellationToken ct) =>
        await db.Teams.AsNoTracking()
            .Where(t => t.ProjectId == task.ProjectId && !t.IsArchived && t.TeamLeaderId != null
                && (t.Id == task.TeamId || t.Members.Any(m => m.UserId == commenterId && m.IsActive)))
            .Select(t => t.TeamLeaderId)
            .ToListAsync(ct);

    private bool IsEditableByCaller(TaskComment c) =>
        !c.IsDeleted && c.AuthorId == access.CallerId && db.UtcNow - c.CreatedAt <= TaskComment.EditWindow;

    private CommentResponse ToResponse(TaskComment c) =>
        new(c.Id, c.TaskId, UserSummary.From(c.Author)!, c.Content, c.CreatedAt, c.UpdatedAt, IsEditableByCaller(c));

    private async Task<(WorkTask? Task, ProjectContext? Ctx)> LoadTaskAsync(int taskId, CancellationToken ct)
    {
        var task = await db.Tasks.AsNoTracking().FirstOrDefaultAsync(t => t.Id == taskId, ct);
        if (task is null) return (null, null);
        return (task, await access.GetProjectContextAsync(task.ProjectId, ct));
    }

    private async Task<(TaskComment? Comment, ProjectContext? Ctx)> LoadCommentAsync(int commentId, CancellationToken ct)
    {
        var comment = await db.TaskComments.Include(c => c.Task).FirstOrDefaultAsync(c => c.Id == commentId && !c.IsDeleted, ct);
        if (comment is null) return (null, null);
        return (comment, await access.GetProjectContextAsync(comment.Task!.ProjectId, ct));
    }
}
