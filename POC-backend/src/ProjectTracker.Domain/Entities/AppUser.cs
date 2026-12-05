using Microsoft.AspNetCore.Identity;

namespace ProjectTracker.Domain.Entities;

/// <summary>Identity user extended per data-model.md (AppUser).</summary>
public class AppUser : IdentityUser, ITimestamped
{
    public const int NameMaxLength = 100;
    public const int PhoneMaxLength = 30;
    public const int LanguageMaxLength = 10;

    public string FirstName { get; set; } = "";
    public string LastName { get; set; } = "";
    public string DisplayName { get; set; } = "";
    public string? JobTitle { get; set; }
    public string? PreferredLanguage { get; set; }
    public string? PhotoFileName { get; set; }
    public SystemRole Role { get; set; } = SystemRole.Member;
    public bool IsActive { get; set; } = true;
    public string? PendingEmail { get; set; }

    /// <summary>Opt-in/out per non-essential EmailCategory name. Missing key = enabled.</summary>
    public Dictionary<string, bool> NotificationPreferences { get; set; } = new();

    public DateTime CreatedAt { get; set; }
    public DateTime UpdatedAt { get; set; }
}
