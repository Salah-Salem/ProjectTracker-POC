namespace ProjectTracker.Application.Abstractions.Identity;

/// <summary>Names and lifetimes of the dedicated Identity token providers (research R5).</summary>
public static class TokenProviders
{
    public const string PasswordReset = "PasswordReset";
    public const string Invitation = "Invitation";
    public const string EmailChange = "EmailChange";

    public static readonly TimeSpan PasswordResetLifespan = TimeSpan.FromMinutes(60);
    public static readonly TimeSpan InvitationLifespan = TimeSpan.FromHours(72);
    public static readonly TimeSpan EmailChangeLifespan = TimeSpan.FromHours(24);
}
