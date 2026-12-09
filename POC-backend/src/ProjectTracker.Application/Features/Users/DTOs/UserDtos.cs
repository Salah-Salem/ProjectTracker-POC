
namespace ProjectTracker.Application.Features.Users.DTOs;

public record UserResponse(
    string Id,
    string Email,
    string? PendingEmail,
    string FirstName,
    string LastName,
    string? FirstNameAr,
    string? LastNameAr,
    string DisplayName,
    string? PhoneNumber,
    string? JobTitle,
    string? PreferredLanguage,
    bool HasPhoto,
    SystemRole Role,
    bool IsActive,
    bool InvitationAccepted,
    IReadOnlyDictionary<string, bool> NotificationPreferences,
    DateTime CreatedAt)
{
    public static UserResponse From(AppUser u) => new(
        u.Id, u.Email!, u.PendingEmail, u.FirstName, u.LastName, u.FirstNameAr, u.LastNameAr, u.DisplayName, u.PhoneNumber, u.JobTitle,
        u.PreferredLanguage, u.PhotoFileName is not null, u.Role, u.IsActive, u.EmailConfirmed,
        EffectivePreferences(u), u.CreatedAt);

    /// <summary>All non-essential categories with the user's choice (default on).</summary>
    public static IReadOnlyDictionary<string, bool> EffectivePreferences(AppUser u) =>
        EmailCategories.NonEssential.ToDictionary(
            c => c.ToString(),
            c => !u.NotificationPreferences.TryGetValue(c.ToString(), out var on) || on);
}

/// <summary>A user an Admin or PM can assign work to (contract AssignableUser).</summary>
public record AssignableUserResponse(UserSummary User, SystemRole Role);

/// <summary>Compact user reference used inside other resources (contract UserSummary).</summary>
public record UserSummary(string Id, string DisplayName, string Email, string FirstName, string LastName, bool HasPhoto)
{
    public static UserSummary? From(AppUser? u) => u is null ? null : new(u.Id, u.DisplayName, u.Email!, u.FirstName, u.LastName, u.PhotoFileName != null);
}
