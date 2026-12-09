using System.ComponentModel.DataAnnotations;
using System.Text.Json.Serialization;

namespace ProjectTracker.Application.Features.Users.DTOs;

/// <summary>
/// Own-profile edit (contract UpdateProfileRequest; limits per data-model.md AppUser). Unknown members such as
/// <c>role</c> or <c>isActive</c> are rejected so users cannot change their own role or status (Story 7 #5).
/// </summary>
[JsonUnmappedMemberHandling(JsonUnmappedMemberHandling.Disallow)]
public class UpdateProfileRequest
{
    [Required, StringLength(AppUser.NameMaxLength, MinimumLength = 1)] public string? FirstName { get; init; }
    [Required, StringLength(AppUser.NameMaxLength, MinimumLength = 1)] public string? LastName { get; init; }
    [Required, StringLength(AppUser.NameMaxLength, MinimumLength = 1)] public string? DisplayName { get; init; }
    [StringLength(AppUser.NameMaxLength)] public string? FirstNameAr { get; init; }
    [StringLength(AppUser.NameMaxLength)] public string? LastNameAr { get; init; }
    [StringLength(AppUser.PhoneMaxLength)] public string? PhoneNumber { get; init; }
    [StringLength(AppUser.NameMaxLength)] public string? JobTitle { get; init; }
    [StringLength(AppUser.LanguageMaxLength)] public string? PreferredLanguage { get; init; }
    public Dictionary<string, bool>? NotificationPreferences { get; init; }
}

public class ChangeEmailRequest
{
    [Required, EmailAddress, StringLength(256)] public string? NewEmail { get; init; }
}

/// <summary>The language the caller is using the site in (<c>en</c> or <c>ar</c>).</summary>
public class LanguageRequest
{
    [Required, StringLength(AppUser.LanguageMaxLength)] public string? Language { get; init; }
}
