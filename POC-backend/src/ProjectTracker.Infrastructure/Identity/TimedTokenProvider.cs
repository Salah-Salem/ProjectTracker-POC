using System.Text;
using Microsoft.AspNetCore.DataProtection;
using Microsoft.AspNetCore.Identity;

namespace ProjectTracker.Infrastructure.Identity;

/// <summary>
/// Data-protected, time-limited token bound to the user's security stamp, using the injected
/// <see cref="TimeProvider"/> so expiry is testable (research R5). Tokens become invalid once
/// used because successful password/email changes rotate the security stamp.
/// </summary>
public abstract class TimedTokenProvider(IDataProtectionProvider dataProtection, TimeProvider clock, string name, TimeSpan lifespan)
    : IUserTwoFactorTokenProvider<AppUser>
{
    private readonly IDataProtector _protector = dataProtection.CreateProtector("ProjectTracker.Tokens", name);

    public async Task<string> GenerateAsync(string purpose, UserManager<AppUser> manager, AppUser user)
    {
        var stamp = await manager.GetSecurityStampAsync(user);
        using var ms = new MemoryStream();
        using (var writer = new BinaryWriter(ms, Encoding.UTF8, leaveOpen: true))
        {
            writer.Write(clock.GetUtcNow().UtcTicks);
            writer.Write(user.Id);
            writer.Write(purpose);
            writer.Write(stamp);
        }
        return Convert.ToBase64String(_protector.Protect(ms.ToArray()));
    }

    public async Task<bool> ValidateAsync(string purpose, string token, UserManager<AppUser> manager, AppUser user)
    {
        try
        {
            var bytes = _protector.Unprotect(Convert.FromBase64String(token));
            using var reader = new BinaryReader(new MemoryStream(bytes), Encoding.UTF8);
            var created = new DateTimeOffset(reader.ReadInt64(), TimeSpan.Zero);
            if (clock.GetUtcNow() > created + lifespan) return false;
            if (reader.ReadString() != user.Id || reader.ReadString() != purpose) return false;
            return reader.ReadString() == await manager.GetSecurityStampAsync(user);
        }
        catch (Exception ex) when (ex is FormatException or System.Security.Cryptography.CryptographicException or EndOfStreamException)
        {
            return false;
        }
    }

    public Task<bool> CanGenerateTwoFactorTokenAsync(UserManager<AppUser> manager, AppUser user) => Task.FromResult(false);
}

public sealed class PasswordResetTokenProvider(IDataProtectionProvider dp, TimeProvider clock)
    : TimedTokenProvider(dp, clock, IdentitySetup.PasswordResetProvider, IdentitySetup.PasswordResetLifespan);

public sealed class InvitationTokenProvider(IDataProtectionProvider dp, TimeProvider clock)
    : TimedTokenProvider(dp, clock, IdentitySetup.InvitationProvider, IdentitySetup.InvitationLifespan);

public sealed class EmailChangeTokenProvider(IDataProtectionProvider dp, TimeProvider clock)
    : TimedTokenProvider(dp, clock, IdentitySetup.EmailChangeProvider, IdentitySetup.EmailChangeLifespan);
