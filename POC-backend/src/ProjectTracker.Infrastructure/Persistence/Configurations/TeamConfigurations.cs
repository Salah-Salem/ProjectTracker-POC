using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Metadata.Builders;

namespace ProjectTracker.Infrastructure.Persistence.Configurations;

public class TeamConfiguration : IEntityTypeConfiguration<Team>
{
    public void Configure(EntityTypeBuilder<Team> b)
    {
        // Name is unique per project among non-archived teams, ignoring case (data-model.md Team.Name).
        b.Property(t => t.Name).IsRequired().HasMaxLength(Team.NameMaxLength).UseCollation("NOCASE");
        b.Property(t => t.Description).HasMaxLength(Team.DescriptionMaxLength);
        b.HasIndex(t => new { t.ProjectId, t.Name }).IsUnique().HasFilter("\"IsArchived\" = 0");
        b.HasOne(t => t.Project).WithMany().HasForeignKey(t => t.ProjectId);
        b.HasOne(t => t.TeamLeader).WithMany().HasForeignKey(t => t.TeamLeaderId);
    }
}

public class TeamMemberConfiguration : IEntityTypeConfiguration<TeamMember>
{
    public void Configure(EntityTypeBuilder<TeamMember> b)
    {
        b.HasIndex(m => new { m.TeamId, m.UserId }).IsUnique();
        b.HasOne(m => m.Team).WithMany(t => t.Members).HasForeignKey(m => m.TeamId);
        b.HasOne(m => m.User).WithMany().HasForeignKey(m => m.UserId);
        b.HasOne<AppUser>().WithMany().HasForeignKey(m => m.AddedById);
    }
}
