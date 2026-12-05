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
    [StringLength(AppUser.PhoneMaxLength)] public string? PhoneNumber { get; init; }
    [StringLength(AppUser.NameMaxLength)] public string? JobTitle { get; init; }
    [StringLength(AppUser.LanguageMaxLength)] public string? PreferredLanguage { get; init; }
    public Dictionary<string, bool>? NotificationPreferences { get; init; }
}

public class ChangeEmailRequest
{
    [Required, EmailAddress, StringLength(256)] public string? NewEmail { get; init; }
}
