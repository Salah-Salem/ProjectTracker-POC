namespace ProjectTracker.Domain.Entities;

/// <summary>
/// One-time security code emailed to a signed-in user before they may change their password (two-step verification).
/// Only a hash of the code is stored. A code is valid for <see cref="Lifespan"/>, is single use, and is discarded after
/// <see cref="MaxAttempts"/> wrong guesses. Expired and used codes are purged by a background job.
/// </summary>
public class PasswordChangeCode
{
    public const int CodeLength = 6;
    public const int MaxAttempts = 5;
    public static readonly TimeSpan Lifespan = TimeSpan.FromMinutes(5);

    public long Id { get; set; }
    public required string UserId { get; set; }
    public required string CodeHash { get; set; }
    public int FailedAttempts { get; set; }
    public DateTime CreatedAt { get; set; }
    public DateTime ExpiresAt { get; set; }
    public DateTime? UsedAt { get; set; }

    public bool IsActive(DateTime now) => UsedAt is null && now < ExpiresAt && FailedAttempts < MaxAttempts;
}
