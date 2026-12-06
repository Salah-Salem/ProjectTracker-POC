using Microsoft.AspNetCore.Authentication;
using Microsoft.AspNetCore.Authentication.BearerToken;
using Microsoft.AspNetCore.Identity;
using ProjectTracker.Infrastructure.Realtime;

namespace ProjectTracker.Infrastructure.Identity;

public static class IdentitySetup
{
    public const string PasswordResetProvider = TokenProviders.PasswordReset;
    public const string InvitationProvider = TokenProviders.Invitation;
    public const int MaxFailedAttempts = 5;
    public static readonly TimeSpan LockoutDuration = TimeSpan.FromMinutes(15);
    public static readonly TimeSpan PasswordResetLifespan = TokenProviders.PasswordResetLifespan;
    public static readonly TimeSpan InvitationLifespan = TokenProviders.InvitationLifespan;
    public const string EmailChangeProvider = TokenProviders.EmailChange;
    public static readonly TimeSpan EmailChangeLifespan = TokenProviders.EmailChangeLifespan;

    /// <summary>Identity with bearer tokens only (research R4) and dedicated token providers (R5).</summary>
    public static IServiceCollection AddTrackerIdentity(this IServiceCollection services, IConfiguration config)
    {
        services.AddIdentityApiEndpoints<AppUser>(o =>
            {
                o.User.RequireUniqueEmail = true;
                o.SignIn.RequireConfirmedEmail = true;
                o.Password.RequiredLength = 8;
                o.Lockout.MaxFailedAccessAttempts = MaxFailedAttempts;
                o.Lockout.DefaultLockoutTimeSpan = LockoutDuration;
                o.Lockout.AllowedForNewUsers = true;
                o.Tokens.PasswordResetTokenProvider = PasswordResetProvider;
                o.Tokens.ChangeEmailTokenProvider = EmailChangeProvider;
            })
            .AddRoles<IdentityRole>()
            .AddEntityFrameworkStores<AppDbContext>()
            .AddTokenProvider<PasswordResetTokenProvider>(PasswordResetProvider)
            .AddTokenProvider<InvitationTokenProvider>(InvitationProvider)
            .AddTokenProvider<EmailChangeTokenProvider>(EmailChangeProvider);

        services.Configure<AuthenticationOptions>(o =>
        {
            o.DefaultScheme = IdentityConstants.BearerScheme;
            o.DefaultAuthenticateScheme = IdentityConstants.BearerScheme;
            o.DefaultChallengeScheme = IdentityConstants.BearerScheme;
        });
        services.AddOptions<BearerTokenOptions>(IdentityConstants.BearerScheme).Configure<TimeProvider>((o, clock) =>
        {
            o.BearerTokenExpiration = TimeSpan.FromMinutes(config.GetValue("Auth:AccessTokenMinutes", 15));
            o.RefreshTokenExpiration = TimeSpan.FromDays(config.GetValue("Auth:RefreshTokenDays", 7));
            o.TimeProvider = clock;
            o.Events = new BearerTokenEvents { OnMessageReceived = HubCookieAuthentication.Create(config) };
        });

        return services;
    }
}

