using System.Text.Json;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.ChangeTracking;
using Microsoft.EntityFrameworkCore.Metadata.Builders;

namespace ProjectTracker.Infrastructure.Persistence.Configurations;

public class WorkTaskConfiguration : IEntityTypeConfiguration<WorkTask>
{
    public void Configure(EntityTypeBuilder<WorkTask> b)
    {
        b.ToTable("Tasks");
        b.Property(t => t.Key).IsRequired().HasMaxLength(Project.KeyMaxLength + 12);
        b.HasIndex(t => t.Key).IsUnique();
        b.Property(t => t.Title).IsRequired().HasMaxLength(WorkTask.TitleMaxLength);
        b.Property(t => t.Description).HasMaxLength(WorkTask.DescriptionMaxLength);
        b.Property(t => t.Labels)
            .HasConversion(
                v => JsonSerializer.Serialize(v, JsonSerializerOptions.Default),
                v => JsonSerializer.Deserialize<List<string>>(v, JsonSerializerOptions.Default) ?? new())
            .Metadata.SetValueComparer(new ValueComparer<List<string>>(
                (a, c) => a!.SequenceEqual(c!),
                v => v.Aggregate(0, (h, s) => HashCode.Combine(h, s.GetHashCode())),
                v => v.ToList()));
        b.HasIndex(t => new { t.ProjectId, t.Status });
        b.HasIndex(t => t.AssigneeId);
        b.HasIndex(t => t.DueDate);
        b.HasIndex(t => t.CreatedAt);
        b.HasOne(t => t.Project).WithMany().HasForeignKey(t => t.ProjectId);
        b.HasOne(t => t.Team).WithMany().HasForeignKey(t => t.TeamId);
        b.HasOne(t => t.Assignee).WithMany().HasForeignKey(t => t.AssigneeId);
        b.HasOne(t => t.Reporter).WithMany().HasForeignKey(t => t.ReporterId);
    }
}

public class TaskStatusHistoryConfiguration : IEntityTypeConfiguration<TaskStatusHistory>
{
    public void Configure(EntityTypeBuilder<TaskStatusHistory> b)
    {
        b.Property(h => h.Note).HasMaxLength(TaskStatusHistory.NoteMaxLength);
        b.HasIndex(h => h.TaskId);
        b.HasOne(h => h.Task).WithMany().HasForeignKey(h => h.TaskId);
        b.HasOne(h => h.ChangedBy).WithMany().HasForeignKey(h => h.ChangedById);
    }
}

public class TaskAssignmentHistoryConfiguration : IEntityTypeConfiguration<TaskAssignmentHistory>
{
    public void Configure(EntityTypeBuilder<TaskAssignmentHistory> b)
    {
        b.HasIndex(h => h.TaskId);
        b.HasOne(h => h.Task).WithMany().HasForeignKey(h => h.TaskId);
        b.HasOne(h => h.OldAssignee).WithMany().HasForeignKey(h => h.OldAssigneeId);
        b.HasOne(h => h.NewAssignee).WithMany().HasForeignKey(h => h.NewAssigneeId);
        b.HasOne(h => h.ChangedBy).WithMany().HasForeignKey(h => h.ChangedById);
    }
}
