using Microsoft.EntityFrameworkCore;

namespace ProjectTracker.Infrastructure.BackgroundJobs;

/// <summary>
/// Background job, every minute: deletes password-change security codes that have expired (older than 5 minutes),
/// were used, or were locked by too many wrong guesses. Verification also checks the expiry itself, so a code never
/// works past its 5 minutes even between two runs.
/// </summary>
public sealed class PasswordChangeCodeCleanupJob(IServiceScopeFactory scopes, TimeProvider clock, ILogger<PasswordChangeCodeCleanupJob> logger)
    : BackgroundService
{
    public static readonly TimeSpan Interval = TimeSpan.FromMinutes(1);

    protected override async Task ExecuteAsync(CancellationToken stoppingToken)
    {
        using var timer = new PeriodicTimer(Interval, clock);
        do
        {
            try { await RunOnceAsync(stoppingToken); }
            catch (Exception ex) when (ex is not OperationCanceledException)
            {
                logger.LogError(ex, "Password-change code cleanup failed");
            }
        } while (await timer.WaitForNextTickAsync(stoppingToken));
    }

    /// <summary>Deletes every code that can no longer be used. Returns the number deleted.</summary>
    public async Task<int> RunOnceAsync(CancellationToken ct = default)
    {
        using var scope = scopes.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
        var now = clock.GetUtcNow().UtcDateTime;

        var deleted = await db.PasswordChangeCodes
            .Where(c => c.ExpiresAt <= now || c.UsedAt != null || c.FailedAttempts >= PasswordChangeCode.MaxAttempts)
            .ExecuteDeleteAsync(ct);

        if (deleted > 0) logger.LogInformation("Deleted {Count} expired or used password-change codes", deleted);
        return deleted;
    }
}
