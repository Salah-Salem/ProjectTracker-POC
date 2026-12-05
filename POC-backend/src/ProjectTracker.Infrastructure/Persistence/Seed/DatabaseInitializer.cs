using Microsoft.Data.Sqlite;
using Microsoft.EntityFrameworkCore;

namespace ProjectTracker.Infrastructure.Persistence.Seed;

public static class DatabaseInitializer
{
    /// <summary>
    /// Creates the database folder, applies migrations, turns on WAL and seeds roles and the
    /// initial Admin (research R7, FR-002). Called once at startup.
    /// </summary>
    public static async Task InitializeDatabaseAsync(this IServiceProvider services)
    {
        using var scope = services.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
        var dataSource = new SqliteConnectionStringBuilder(db.Database.GetConnectionString()).DataSource;
        if (Path.GetDirectoryName(dataSource) is { Length: > 0 } dir) Directory.CreateDirectory(dir);
        await db.Database.MigrateAsync();
        await db.Database.ExecuteSqlRawAsync("PRAGMA journal_mode=WAL;");
        await AdminSeeder.SeedAsync(scope.ServiceProvider);
    }
}
