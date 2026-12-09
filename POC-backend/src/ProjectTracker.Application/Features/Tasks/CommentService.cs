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
        var snippet = Snippet(content);
        var mentioned = await MentionableAsync(task.ProjectId, CommentMentions.UserIds(content), ct);
        NotifyMentioned(task, author, mentioned, snippet);
        var commentData = NotificationData.ForTask(task).WithName(NotificationData.Actor, author);
        commentData[NotificationData.Snippet] = snippet;
        var leaderIds = await TeamLeadersToNotifyAsync(task, access.CallerId, ct);
        string?[] watchers = [task.AssigneeId, task.ReporterId, .. leaderIds];
        // Someone both watching the task and mentioned gets only the (more specific) mention.
        notifications.Notify(watchers.Where(id => id is null || !mentioned.Contains(id)), access.CallerId, NotificationType.TaskCommented,
            $"New comment on {task.Key}", $"{author.DisplayName} commented on {task.Key}: {snippet}", NotificationEntities.Task, task.Id, commentData);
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
        var before = CommentMentions.UserIds(comment.Content);
        comment.Content = content;
        await db.Entry(comment).Reference(c => c.Author).LoadAsync(ct);
        // Only people newly mentioned by the edit are notified; those already mentioned were told when it was posted.
        var added = await MentionableAsync(comment.Task!.ProjectId, CommentMentions.UserIds(content).Except(before), ct);
        NotifyMentioned(comment.Task, comment.Author!, added, Snippet(content));
        await db.SaveChangesAsync(ct);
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

    private static string Snippet(string content)
    {
        var text = CommentMentions.ToPlainText(content);
        return text.Length <= SnippetLength ? text : text[..SnippetLength] + "…";
    }

    private void NotifyMentioned(WorkTask task, AppUser author, IReadOnlySet<string> mentioned, string snippet) =>
        notifications.Notify(mentioned, access.CallerId, NotificationType.TaskMentioned,
            $"You were mentioned on {task.Key}", $"{author.DisplayName} mentioned you on {task.Key}: {snippet}", NotificationEntities.Task, task.Id,
            new(NotificationData.ForTask(task).WithName(NotificationData.Actor, author)) { [NotificationData.Snippet] = snippet });

    /// <summary>
    /// The mentioned users who can see the task — active users who are active members of its project or its
    /// manager — so a mention never notifies (or reveals the task to) someone outside the project.
    /// </summary>
    private async Task<IReadOnlySet<string>> MentionableAsync(int projectId, IEnumerable<string> userIds, CancellationToken ct)
    {
        var ids = userIds.ToList();
        if (ids.Count == 0) return new HashSet<string>();
        var visible = await db.Users.AsNoTracking()
            .Where(u => ids.Contains(u.Id) && u.IsActive
                && (db.ProjectMembers.Any(m => m.ProjectId == projectId && m.UserId == u.Id && m.IsActive)
                    || db.Projects.Any(p => p.Id == projectId && p.ProjectManagerId == u.Id)))
            .Select(u => u.Id)
            .ToListAsync(ct);
        return visible.ToHashSet(StringComparer.Ordinal);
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
