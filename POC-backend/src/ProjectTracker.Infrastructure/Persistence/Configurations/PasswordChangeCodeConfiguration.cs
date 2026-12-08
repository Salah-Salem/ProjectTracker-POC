using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Metadata.Builders;

namespace ProjectTracker.Infrastructure.Persistence.Configurations;

public class PasswordChangeCodeConfiguration : IEntityTypeConfiguration<PasswordChangeCode>
{
    public void Configure(EntityTypeBuilder<PasswordChangeCode> b)
    {
        b.Property(c => c.CodeHash).IsRequired().HasMaxLength(200);
        b.HasOne<AppUser>().WithMany().HasForeignKey(c => c.UserId);
        b.HasIndex(c => c.UserId);
        b.HasIndex(c => c.ExpiresAt); // the cleanup job deletes by expiry
    }
}
