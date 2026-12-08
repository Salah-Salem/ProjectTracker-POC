using Microsoft.Data.Sqlite;
using Microsoft.AspNetCore.Identity;
using Microsoft.AspNetCore.Identity.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore;

namespace ProjectTracker.Infrastructure.Persistence.Context;

public class AppDbContext(DbContextOptions<AppDbContext> options, TimeProvider clock)
    : IdentityDbContext<AppUser, IdentityRole, string>(options), IAppDbContext
{
    public const string VersionProperty = DbContextExtensions.VersionProperty;

    public DbSet<Notification> Notifications => Set<Notification>();
    public DbSet<EmailOutboxMessage> EmailOutbox => Set<EmailOutboxMessage>();
    public DbSet<EmailSettings> EmailSettings => Set<EmailSettings>();
    public DbSet<AuditLog> AuditLogs => Set<AuditLog>();
    public DbSet<Project> Projects => Set<Project>();
    public DbSet<ProjectMember> ProjectMembers => Set<ProjectMember>();
    public DbSet<Team> Teams => Set<Team>();
    public DbSet<TeamMember> TeamMembers => Set<TeamMember>();
    public DbSet<WorkTask> Tasks => Set<WorkTask>();
    public DbSet<TaskStatusHistory> TaskStatusHistory => Set<TaskStatusHistory>();
    public DbSet<TaskAssignmentHistory> TaskAssignmentHistory => Set<TaskAssignmentHistory>();
    public DbSet<TaskComment> TaskComments => Set<TaskComment>();
    public DbSet<TimeLog> TimeLogs => Set<TimeLog>();
    public DbSet<DueReminder> DueReminders => Set<DueReminder>();
    public DbSet<PasswordChangeCode> PasswordChangeCodes => Set<PasswordChangeCode>();

    public DateTime UtcNow => clock.GetUtcNow().UtcDateTime;

    protected override void ConfigureConventions(ModelConfigurationBuilder configurationBuilder)
    {
        // SQLite cannot compare DateTimeOffset in SQL, so all instants are UTC DateTime (research R7).
        configurationBuilder.Properties<DateTime>().HaveConversion<UtcDateTimeConverter>();
        configurationBuilder.Properties<DateTime?>().HaveConversion<NullableUtcDateTimeConverter>();
    }

    protected override void OnModelCreating(ModelBuilder builder)
    {
        base.OnModelCreating(builder);
        builder.ApplyConfigurationsFromAssembly(typeof(AppDbContext).Assembly);

        foreach (var entity in builder.Model.GetEntityTypes())
        {
            // Optimistic concurrency: an int "Version" token incremented on every update (FR-037).
            var version = entity.FindProperty(VersionProperty);
            if (version is not null && version.ClrType == typeof(int))
                version.IsConcurrencyToken = true;

            // Historical records must never cascade-delete (data-model.md conventions).
            if (entity.ClrType.Namespace?.StartsWith("ProjectTracker.Domain") == true
                && entity.ClrType != typeof(AppUser))
            {
                foreach (var fk in entity.GetForeignKeys())
                    fk.DeleteBehavior = DeleteBehavior.Restrict;
            }
        }
    }

    public override Task<int> SaveChangesAsync(bool acceptAllChangesOnSuccess, CancellationToken cancellationToken = default)
    {
        ApplyAuditFields();
        return base.SaveChangesAsync(acceptAllChangesOnSuccess, cancellationToken);
    }

    public override int SaveChanges(bool acceptAllChangesOnSuccess)
    {
        ApplyAuditFields();
        return base.SaveChanges(acceptAllChangesOnSuccess);
    }

    public async Task<Error?> TrySaveAsync(CancellationToken ct = default, string? uniqueViolationMessage = null)
    {
        try
        {
            await SaveChangesAsync(ct);
            return null;
        }
        catch (DbUpdateConcurrencyException)
        {
            return Errors.StaleVersion();
        }
        catch (DbUpdateException ex) when (ex.InnerException is SqliteException { SqliteErrorCode: 19 }) // SQLITE_CONSTRAINT
        {
            return Errors.Conflict(uniqueViolationMessage ?? "The change conflicts with existing data.");
        }
    }

    private void ApplyAuditFields()
    {
        var now = UtcNow;
        foreach (var entry in ChangeTracker.Entries())
        {
            if (entry.State == EntityState.Added && entry.Entity is ITimestamped added)
            {
                if (added.CreatedAt == default) added.CreatedAt = now;
                added.UpdatedAt = added.CreatedAt;
            }
            else if (entry.State == EntityState.Modified)
            {
                if (entry.Entity is ITimestamped modified) modified.UpdatedAt = now;

                var version = entry.Metadata.FindProperty(VersionProperty);
                if (version is not null && version.ClrType == typeof(int))
                {
                    var prop = entry.Property(VersionProperty);
                    prop.CurrentValue = (int)prop.OriginalValue! + 1;
                }
            }
        }
    }
}
