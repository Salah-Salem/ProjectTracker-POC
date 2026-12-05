
namespace ProjectTracker.Api.Endpoints.Admin;

public static class AdminEndpoints
{
    public static IEndpointRouteBuilder MapAdminEndpoints(this IEndpointRouteBuilder app)
    {
        var group = app.MapGroup("/api/admin").WithTags("Admin").RequireAuthorization(Policies.AdminOnly);

        group.MapGet("/email-settings", async (EmailSettingsService settings, CancellationToken ct) =>
                TypedResults.Ok(await settings.GetAsync(ct)))
            .WithName("GetEmailSettings").WithSummary("Disabled non-essential email categories");

        group.MapPut("/email-settings", async (EmailSettingsRequest request, EmailSettingsService settings, CancellationToken ct) =>
                (await settings.UpdateAsync(request, ct)).ToHttp())
            .WithName("UpdateEmailSettings").WithSummary("Disable non-essential email categories (essential ones are refused)")
            .Produces<EmailSettingsResponse>();

        group.MapGet("/audit-logs", async ([AsParameters] AuditQuery query, AuditService audit, CancellationToken ct) =>
                TypedResults.Ok(await audit.ListAsync(query, ct)))
            .WithName("ListAuditLogs").WithSummary("Audit trail, newest first, with filters")
            .Produces<PagedResult<AuditEntryResponse>>();

        return app;
    }
}
