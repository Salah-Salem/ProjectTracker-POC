using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.ChangeTracking;

namespace ProjectTracker.Application.Abstractions.Persistence;

/// <summary>
/// The unit of work the feature services use. Implemented by the EF Core context in Infrastructure;
/// every scoped service shares one instance, so notifications, audit entries and outbox emails
/// commit together with the business change.
/// </summary>
public interface IAppDbContext
{
    DbSet<AppUser> Users { get; }
    DbSet<Notification> Notifications { get; }
    DbSet<EmailOutboxMessage> EmailOutbox { get; }
    DbSet<EmailSettings> EmailSettings { get; }
    DbSet<AuditLog> AuditLogs { get; }
    DbSet<Project> Projects { get; }
    DbSet<ProjectMember> ProjectMembers { get; }
    DbSet<Team> Teams { get; }
    DbSet<TeamMember> TeamMembers { get; }
    DbSet<WorkTask> Tasks { get; }
    DbSet<TaskStatusHistory> TaskStatusHistory { get; }
    DbSet<TaskAssignmentHistory> TaskAssignmentHistory { get; }
    DbSet<TaskComment> TaskComments { get; }
    DbSet<TimeLog> TimeLogs { get; }
    DbSet<DueReminder> DueReminders { get; }
    DbSet<PasswordChangeCode> PasswordChangeCodes { get; }

    /// <summary>The current UTC instant from the injected clock.</summary>
    DateTime UtcNow { get; }

    EntityEntry<TEntity> Entry<TEntity>(TEntity entity) where TEntity : class;

    Task<int> SaveChangesAsync(CancellationToken cancellationToken = default);

    /// <summary>Saves, mapping concurrency and unique-constraint violations to a 409 <see cref="Error"/>.</summary>
    Task<Error?> TrySaveAsync(CancellationToken ct = default, string? uniqueViolationMessage = null);
}
