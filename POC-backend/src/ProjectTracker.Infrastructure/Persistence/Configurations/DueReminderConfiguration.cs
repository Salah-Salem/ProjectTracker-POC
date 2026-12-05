using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Metadata.Builders;

namespace ProjectTracker.Infrastructure.Persistence.Configurations;

public class DueReminderConfiguration : IEntityTypeConfiguration<DueReminder>
{
    public void Configure(EntityTypeBuilder<DueReminder> b)
    {
        b.HasKey(r => new { r.TaskId, r.ReminderDate });
        b.HasOne(r => r.Task).WithMany().HasForeignKey(r => r.TaskId);
    }
}
