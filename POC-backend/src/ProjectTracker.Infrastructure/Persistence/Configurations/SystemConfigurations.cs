using System.Text.Json;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.ChangeTracking;
using Microsoft.EntityFrameworkCore.Metadata.Builders;

namespace ProjectTracker.Infrastructure.Persistence.Configurations;

public class AppUserConfiguration : IEntityTypeConfiguration<AppUser>
{
    public void Configure(EntityTypeBuilder<AppUser> b)
    {
        b.Property(u => u.FirstName).IsRequired().HasMaxLength(AppUser.NameMaxLength);
        b.Property(u => u.LastName).IsRequired().HasMaxLength(AppUser.NameMaxLength);
        b.Property(u => u.FirstNameAr).HasMaxLength(AppUser.NameMaxLength);
        b.Property(u => u.LastNameAr).HasMaxLength(AppUser.NameMaxLength);
        b.Property(u => u.DisplayName).IsRequired().HasMaxLength(AppUser.NameMaxLength);
        b.Property(u => u.JobTitle).HasMaxLength(AppUser.NameMaxLength);
        b.Property(u => u.PhoneNumber).HasMaxLength(AppUser.PhoneMaxLength);
        b.Property(u => u.PreferredLanguage).HasMaxLength(AppUser.LanguageMaxLength);
        b.Property(u => u.PhotoFileName).HasMaxLength(100);
        b.Property(u => u.PendingEmail).HasMaxLength(256);
        b.HasIndex(u => u.Role);

        b.Property(u => u.NotificationPreferences)
            .HasConversion(
                v => JsonSerializer.Serialize(v, JsonSerializerOptions.Default),
                v => JsonSerializer.Deserialize<Dictionary<string, bool>>(v, JsonSerializerOptions.Default) ?? new())
            .Metadata.SetValueComparer(new ValueComparer<Dictionary<string, bool>>(
                (a, c) => JsonSerializer.Serialize(a, JsonSerializerOptions.Default) == JsonSerializer.Serialize(c, JsonSerializerOptions.Default),
                v => JsonSerializer.Serialize(v, JsonSerializerOptions.Default).GetHashCode(),
                v => new Dictionary<string, bool>(v)));
    }
}

public class NotificationConfiguration : IEntityTypeConfiguration<Notification>
{
    public void Configure(EntityTypeBuilder<Notification> b)
    {
        b.Property(n => n.Title).HasMaxLength(Notification.TitleMaxLength);
        b.Property(n => n.Message).HasMaxLength(Notification.MessageMaxLength);
        b.Property(n => n.RelatedEntityType).HasMaxLength(20);
        b.Property(n => n.Data).HasMaxLength(Notification.DataMaxLength);
        b.HasOne<AppUser>().WithMany().HasForeignKey(n => n.RecipientId);
        b.HasIndex(n => new { n.RecipientId, n.ReadAt, n.CreatedAt });
    }
}

public class EmailOutboxConfiguration : IEntityTypeConfiguration<EmailOutboxMessage>
{
    public void Configure(EntityTypeBuilder<EmailOutboxMessage> b)
    {
        b.ToTable("EmailOutbox");
        b.Property(m => m.Recipient).HasMaxLength(256);
        b.Property(m => m.TemplateKey).HasMaxLength(50);
        b.Property(m => m.Language).HasMaxLength(AppUser.LanguageMaxLength).HasDefaultValue(AppLanguages.Default);
        b.Property(m => m.LastError).HasMaxLength(EmailOutboxMessage.LastErrorMaxLength);
        b.HasIndex(m => new { m.Status, m.NextAttemptAt });
    }
}

public class EmailSettingsConfiguration : IEntityTypeConfiguration<EmailSettings>
{
    public void Configure(EntityTypeBuilder<EmailSettings> b)
    {
        b.Property(s => s.Id).ValueGeneratedNever();
        b.HasData(new EmailSettings { Id = EmailSettings.SingletonId });
    }
}

public class AuditLogConfiguration : IEntityTypeConfiguration<AuditLog>
{
    public void Configure(EntityTypeBuilder<AuditLog> b)
    {
        b.Property(a => a.Action).HasMaxLength(64);
        b.Property(a => a.EntityType).HasMaxLength(32);
        b.Property(a => a.EntityId).HasMaxLength(64);
        b.HasIndex(a => a.CreatedAt);
        b.HasIndex(a => new { a.EntityType, a.EntityId });
    }
}
