using Microsoft.EntityFrameworkCore;

namespace ProjectTracker.Application.Features.Admin;

/// <summary>Admin toggles for non-essential email categories (US6 scenario 6, FR-033).</summary>
public sealed class EmailSettingsService(IAppDbContext db, ICurrentUser caller, AuditService audit)
{
    public async Task<EmailSettingsResponse> GetAsync(CancellationToken ct)
    {
        var settings = await LoadAsync(ct);
        return new EmailSettingsResponse(settings.DisabledCategories);
    }

    public async Task<Result<EmailSettingsResponse>> UpdateAsync(EmailSettingsRequest request, CancellationToken ct)
    {
        var requested = request.DisabledCategories!.Distinct().ToList();
        var essential = requested.Where(EmailCategories.IsEssential).ToList();
        if (essential.Count > 0)
            return Errors.Validation("disabledCategories",
                $"Essential emails cannot be disabled: {string.Join(", ", essential)}. Allowed: {string.Join(", ", EmailCategories.NonEssential)}.");

        var settings = await LoadAsync(ct);
        var old = settings.DisabledCategories.Select(c => c.ToString()).ToList();
        settings.DisabledCategories = requested.Order().ToList();
        audit.Record(caller.Id, "email_settings.updated", nameof(EmailSettings), EmailSettings.SingletonId,
            new { DisabledCategories = old }, new { DisabledCategories = settings.DisabledCategories.Select(c => c.ToString()).ToList() });
        await db.SaveChangesAsync(ct);
        return new EmailSettingsResponse(settings.DisabledCategories);
    }

    private async Task<EmailSettings> LoadAsync(CancellationToken ct)
    {
        var settings = await db.EmailSettings.FirstOrDefaultAsync(s => s.Id == EmailSettings.SingletonId, ct);
        if (settings is not null) return settings;
        settings = new EmailSettings();
        db.EmailSettings.Add(settings);
        return settings;
    }
}
