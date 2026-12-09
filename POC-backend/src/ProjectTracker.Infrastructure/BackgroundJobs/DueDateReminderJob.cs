using Microsoft.EntityFrameworkCore;

namespace ProjectTracker.Infrastructure.BackgroundJobs;

/// <summary>
/// Hourly job: open, assigned tasks due today (UTC end of due date within 24 h) get <c>TaskDueSoon</c>,
/// overdue ones <c>TaskOverdue</c>; at most once per task per UTC day via the DueReminder key (research R9).
/// </summary>
public sealed class DueDateReminderJob(IServiceScopeFactory scopes, TimeProvider clock, ILogger<DueDateReminderJob> logger)
    : BackgroundService
{
    private static readonly TimeSpan Interval = TimeSpan.FromHours(1);

    protected override async Task ExecuteAsync(CancellationToken stoppingToken)
    {
        using var timer = new PeriodicTimer(Interval, clock);
        do
        {
            try { await RunOnceAsync(stoppingToken); }
            catch (Exception ex) when (ex is not OperationCanceledException)
            {
                logger.LogError(ex, "Due-date reminder run failed");
            }
        } while (await timer.WaitForNextTickAsync(stoppingToken));
    }

    /// <summary>Creates today's reminders. Returns the number of reminders created.</summary>
    public async Task<int> RunOnceAsync(CancellationToken ct = default)
    {
        using var scope = scopes.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
        var notifications = scope.ServiceProvider.GetRequiredService<INotificationPublisher>();
        var outbox = scope.ServiceProvider.GetRequiredService<IEmailOutbox>();
        var today = DateOnly.FromDateTime(clock.GetUtcNow().UtcDateTime);

        var due = await db.Tasks.AsNoTracking()
            .Where(t => t.AssigneeId != null && t.DueDate != null && t.DueDate <= today && !t.IsArchived && !t.Project!.IsArchived
                && TaskWorkflow.OpenStatuses.Contains(t.Status)
                && !db.DueReminders.Any(r => r.TaskId == t.Id && r.ReminderDate == today))
            .Include(t => t.Assignee).Include(t => t.Project)
            .ToListAsync(ct);

        var created = 0;
        foreach (var task in due)
        {
            var overdue = task.DueDate < today;
            db.DueReminders.Add(new DueReminder { TaskId = task.Id, ReminderDate = today });
            notifications.Notify(task.AssigneeId, actorId: null, overdue ? NotificationType.TaskOverdue : NotificationType.TaskDueSoon,
                overdue ? $"{task.Key} is overdue" : $"{task.Key} is due today",
                $"{task.Key} \"{task.Title}\" {(overdue ? "was" : "is")} due on {task.DueDate:yyyy-MM-dd}.",
                NotificationEntities.Task, task.Id,
                new(NotificationData.ForTask(task)) { [NotificationData.DueDate] = NotificationData.IsoDate(task.DueDate) });
            await outbox.EnqueueAsync(EmailCategory.DueDateReminder, task.Assignee!, EmailTemplateKeys.DueDateReminder, new()
            {
                ["projectName"] = task.Project!.Name,
                ["taskKey"] = task.Key,
                ["taskTitle"] = task.Title,
                ["dueDate"] = NotificationData.IsoDate(task.DueDate),
                ["dueState"] = overdue ? "overdue" : "dueToday",
                ["link"] = outbox.AppLink($"tasks/{task.Id}"),
            }, ct);

            try
            {
                await db.SaveChangesAsync(ct);
                created++;
            }
            catch (DbUpdateException)
            {
                // Another run already reminded this task today: drop this attempt and carry on.
                db.ChangeTracker.Clear();
            }
        }

        if (created > 0) logger.LogInformation("Created {Count} due-date reminders for {Date}", created, today);
        return created;
    }
}
