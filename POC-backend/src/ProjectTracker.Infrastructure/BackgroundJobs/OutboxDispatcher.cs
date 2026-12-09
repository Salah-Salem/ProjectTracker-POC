using System.Text.Json;
using Microsoft.EntityFrameworkCore;

namespace ProjectTracker.Infrastructure.BackgroundJobs;

/// <summary>
/// Delivers pending outbox emails every 10 s with exponential backoff (10 s × 2^n) and at most
/// <see cref="EmailOutboxMessage.MaxAttempts"/> attempts (research R9, data-model.md EmailOutboxMessage).
/// </summary>
public sealed class OutboxDispatcher(IServiceScopeFactory scopes, TimeProvider clock, ILogger<OutboxDispatcher> logger)
    : BackgroundService
{
    private static readonly TimeSpan PollInterval = TimeSpan.FromSeconds(10);
    private const int BatchSize = 20;

    /// <summary>Categories whose payload carries a secret link; cleared once sent.</summary>
    private static readonly HashSet<EmailCategory> SecretPayload =
        [EmailCategory.Invitation, EmailCategory.PasswordReset, EmailCategory.EmailChange, EmailCategory.PasswordChangeCode];

    protected override async Task ExecuteAsync(CancellationToken stoppingToken)
    {
        using var timer = new PeriodicTimer(PollInterval, clock);
        do
        {
            try { await ProcessOnceAsync(stoppingToken); }
            catch (Exception ex) when (ex is not OperationCanceledException)
            {
                logger.LogError(ex, "Outbox dispatch cycle failed");
            }
        } while (await timer.WaitForNextTickAsync(stoppingToken));
    }

    /// <summary>Processes one batch of due messages. Returns the number of messages attempted.</summary>
    public async Task<int> ProcessOnceAsync(CancellationToken ct = default)
    {
        using var scope = scopes.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
        var sender = scope.ServiceProvider.GetRequiredService<IEmailSender>();
        var now = clock.GetUtcNow().UtcDateTime;

        var batch = await db.EmailOutbox
            .Where(m => m.Status == EmailStatus.Pending && m.NextAttemptAt <= now)
            .OrderBy(m => m.Id)
            .Take(BatchSize)
            .ToListAsync(ct);

        foreach (var message in batch)
        {
            try
            {
                var data = JsonSerializer.Deserialize<Dictionary<string, string>>(message.Payload) ?? [];
                await sender.SendAsync(EmailTemplateRenderer.Render(message.TemplateKey, message.Language, message.Recipient, data), ct);
                message.Status = EmailStatus.Sent;
                message.ProcessedAt = clock.GetUtcNow().UtcDateTime;
                if (SecretPayload.Contains(message.Category)) message.Payload = "{}";
                logger.LogInformation("Sent outbox email {MessageId} ({Category})", message.Id, message.Category);
            }
            catch (Exception ex) when (ex is not OperationCanceledException)
            {
                message.RetryCount++;
                var error = $"{ex.GetType().Name}: {ex.Message}";
                message.LastError = error.Length > EmailOutboxMessage.LastErrorMaxLength
                    ? error[..EmailOutboxMessage.LastErrorMaxLength] : error;
                if (message.RetryCount >= EmailOutboxMessage.MaxAttempts)
                {
                    message.Status = EmailStatus.Failed;
                    message.ProcessedAt = clock.GetUtcNow().UtcDateTime;
                    logger.LogError("Outbox email {MessageId} failed permanently after {Attempts} attempts", message.Id, message.RetryCount);
                }
                else
                {
                    message.NextAttemptAt = clock.GetUtcNow().UtcDateTime
                        + TimeSpan.FromSeconds(10 * Math.Pow(2, message.RetryCount));
                    logger.LogWarning("Outbox email {MessageId} attempt {Attempt} failed; will retry", message.Id, message.RetryCount);
                }
            }
        }

        await db.SaveChangesAsync(ct);
        return batch.Count;
    }
}
