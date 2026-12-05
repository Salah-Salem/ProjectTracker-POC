using Microsoft.AspNetCore.Identity;
using Microsoft.EntityFrameworkCore;

namespace ProjectTracker.Infrastructure.Persistence.Seed;

/// <summary>Creates the role records and the initial Admin from Seed:* configuration (FR-002).</summary>
public static class AdminSeeder
{
    public static async Task SeedAsync(IServiceProvider services, CancellationToken ct = default)
    {
        var roles = services.GetRequiredService<RoleManager<IdentityRole>>();
        foreach (var role in Enum.GetNames<SystemRole>())
        {
            if (!await roles.RoleExistsAsync(role))
                await roles.CreateAsync(new IdentityRole(role));
        }

        var users = services.GetRequiredService<UserManager<AppUser>>();
        if (await users.Users.AnyAsync(u => u.Role == SystemRole.Admin, ct)) return;

        var config = services.GetRequiredService<IConfiguration>();
        var logger = services.GetRequiredService<ILoggerFactory>().CreateLogger(nameof(AdminSeeder));
        var email = config["Seed:AdminEmail"];
        var password = config["Seed:AdminPassword"];
        if (string.IsNullOrWhiteSpace(email) || string.IsNullOrWhiteSpace(password))
        {
            logger.LogWarning("No Admin exists and Seed:AdminEmail/Seed:AdminPassword are not configured.");
            return;
        }

        var admin = new AppUser
        {
            UserName = email,
            Email = email,
            EmailConfirmed = true,
            FirstName = "System",
            LastName = "Admin",
            DisplayName = "System Admin",
            Role = SystemRole.Admin,
        };
        var result = await users.CreateAsync(admin, password);
        if (!result.Succeeded)
            throw new InvalidOperationException("Seeding the initial Admin failed: " +
                string.Join("; ", result.Errors.Select(e => e.Description)));
        await users.AddToRoleAsync(admin, nameof(SystemRole.Admin));
        logger.LogInformation("Seeded initial Admin {UserId}", admin.Id);
    }
}
