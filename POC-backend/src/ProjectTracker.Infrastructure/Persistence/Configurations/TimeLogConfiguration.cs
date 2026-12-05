using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Metadata.Builders;

namespace ProjectTracker.Infrastructure.Persistence.Configurations;

public class TimeLogConfiguration : IEntityTypeConfiguration<TimeLog>
{
    public void Configure(EntityTypeBuilder<TimeLog> b)
    {
        b.Property(l => l.Description).HasMaxLength(TimeLog.DescriptionMaxLength);
        b.HasIndex(l => l.TaskId);
        b.HasIndex(l => l.UserId);
        b.HasIndex(l => l.WorkDate);
        b.HasOne(l => l.Task).WithMany().HasForeignKey(l => l.TaskId);
        b.HasOne(l => l.User).WithMany().HasForeignKey(l => l.UserId);
    }
}
