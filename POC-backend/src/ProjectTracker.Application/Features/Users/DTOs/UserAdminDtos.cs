using System.ComponentModel.DataAnnotations;

namespace ProjectTracker.Application.Features.Users.DTOs;

// Field limits per data-model.md AppUser.

public class CreateUserRequest
{
    [Required, EmailAddress, StringLength(256)] public string? Email { get; init; }
    [Required, StringLength(AppUser.NameMaxLength, MinimumLength = 1)] public string? FirstName { get; init; }
    [Required, StringLength(AppUser.NameMaxLength, MinimumLength = 1)] public string? LastName { get; init; }
    [StringLength(AppUser.NameMaxLength)] public string? DisplayName { get; init; }
    [StringLength(AppUser.NameMaxLength)] public string? JobTitle { get; init; }
    [Required] public SystemRole? Role { get; init; }
}

public class AdminUpdateUserRequest
{
    [Required, StringLength(AppUser.NameMaxLength, MinimumLength = 1)] public string? FirstName { get; init; }
    [Required, StringLength(AppUser.NameMaxLength, MinimumLength = 1)] public string? LastName { get; init; }
    [Required, StringLength(AppUser.NameMaxLength, MinimumLength = 1)] public string? DisplayName { get; init; }
    [StringLength(AppUser.NameMaxLength)] public string? JobTitle { get; init; }
    [Required] public SystemRole? Role { get; init; }
}

public class UserStatusRequest
{
    [Required] public bool? IsActive { get; init; }
}

public record UserListQuery(
    SystemRole? Role = null,
    bool? IsActive = null,
    string? Search = null,
    [property: Range(1, int.MaxValue)] int Page = 1,
    [property: Range(1, PagingExtensions.MaxPageSize)] int PageSize = PagingExtensions.DefaultPageSize) : IPaged;
