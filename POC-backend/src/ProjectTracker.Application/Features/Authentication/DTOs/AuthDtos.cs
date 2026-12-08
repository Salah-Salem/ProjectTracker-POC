using System.ComponentModel.DataAnnotations;

namespace ProjectTracker.Application.Features.Authentication.DTOs;

public class LoginRequest
{
    [Required] public string? Email { get; init; }
    [Required] public string? Password { get; init; }
}

public class RefreshRequest
{
    [Required] public string? RefreshToken { get; init; }
}

public class EmailRequest
{
    [Required, EmailAddress] public string? Email { get; init; }
}

public class TokenPasswordRequest
{
    [Required, EmailAddress] public string? Email { get; init; }
    [Required] public string? Token { get; init; }
    [Required] public string? NewPassword { get; init; }
}

/// <summary>Step 1 of a password change: proves the current password and emails a security code.</summary>
public class PasswordChangeCodeRequest
{
    [Required] public string? CurrentPassword { get; init; }
}

/// <summary>When the emailed security code stops working (UTC).</summary>
public record PasswordChangeCodeResponse(DateTime ExpiresAt);

/// <summary>Step 2 of a password change: the current password, the new one and the emailed security code.</summary>
public class ChangePasswordRequest
{
    [Required] public string? CurrentPassword { get; init; }
    [Required] public string? NewPassword { get; init; }
    [Required] public string? Code { get; init; }
}

public class ConfirmEmailRequest
{
    [Required] public string? UserId { get; init; }
    [Required, EmailAddress] public string? Email { get; init; }
    [Required] public string? Token { get; init; }
}

/// <summary>Public sign-up (contract RegisterRequest). Unknown members such as <c>role</c> or <c>password</c> are refused.</summary>
[System.Text.Json.Serialization.JsonUnmappedMemberHandling(System.Text.Json.Serialization.JsonUnmappedMemberHandling.Disallow)]
public class RegisterRequest
{
    [Required, EmailAddress, StringLength(256)] public string? Email { get; init; }
    [Required, StringLength(AppUser.NameMaxLength, MinimumLength = 1)] public string? FirstName { get; init; }
    [Required, StringLength(AppUser.NameMaxLength, MinimumLength = 1)] public string? LastName { get; init; }
    [StringLength(AppUser.NameMaxLength)] public string? DisplayName { get; init; }
    [StringLength(AppUser.NameMaxLength)] public string? JobTitle { get; init; }
}
