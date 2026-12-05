using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Metadata.Builders;

namespace ProjectTracker.Infrastructure.Persistence.Configurations;

public class ProjectConfiguration : IEntityTypeConfiguration<Project>
{
    public void Configure(EntityTypeBuilder<Project> b)
    {
        b.Property(p => p.Key).IsRequired().HasMaxLength(Project.KeyMaxLength);
        b.HasIndex(p => p.Key).IsUnique();
        b.Property(p => p.Name).IsRequired().HasMaxLength(Project.NameMaxLength);
        b.Property(p => p.Description).HasMaxLength(Project.DescriptionMaxLength);
        b.HasOne(p => p.ProjectManager).WithMany().HasForeignKey(p => p.ProjectManagerId);
        b.HasOne<AppUser>().WithMany().HasForeignKey(p => p.CreatedById);
        b.HasIndex(p => p.Status);
    }
}

public class ProjectMemberConfiguration : IEntityTypeConfiguration<ProjectMember>
{
    public void Configure(EntityTypeBuilder<ProjectMember> b)
    {
        b.HasIndex(m => new { m.ProjectId, m.UserId }).IsUnique();
        b.HasOne(m => m.Project).WithMany(p => p.Members).HasForeignKey(m => m.ProjectId);
        b.HasOne(m => m.User).WithMany().HasForeignKey(m => m.UserId);
        b.HasOne<AppUser>().WithMany().HasForeignKey(m => m.AddedById);
    }
}
