using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Metadata.Builders;

namespace ProjectTracker.Infrastructure.Persistence.Configurations;

public class TaskCommentConfiguration : IEntityTypeConfiguration<TaskComment>
{
    public void Configure(EntityTypeBuilder<TaskComment> b)
    {
        b.Property(c => c.Content).IsRequired().HasMaxLength(TaskComment.ContentMaxLength);
        b.HasIndex(c => new { c.TaskId, c.CreatedAt });
        b.HasOne(c => c.Task).WithMany().HasForeignKey(c => c.TaskId);
        b.HasOne(c => c.Author).WithMany().HasForeignKey(c => c.AuthorId);
        b.HasOne<AppUser>().WithMany().HasForeignKey(c => c.DeletedById);
    }
}
