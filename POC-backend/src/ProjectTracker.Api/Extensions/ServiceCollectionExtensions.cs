using System.Text.Json.Serialization;
using System.Threading.RateLimiting;
using Microsoft.AspNetCore.Authorization;
using Microsoft.OpenApi;

namespace ProjectTracker.Api.Extensions;

public static class ServiceCollectionExtensions
{
    /// <summary>HTTP concerns: authorization policies, rate limiting, JSON, validation, Problem Details, OpenAPI and CORS.</summary>
    public static IServiceCollection AddApi(this IServiceCollection services, IConfiguration config)
    {
        // ---- Authorization (research R6): authenticated by default, Admin-only policy ----
        services.AddAuthorizationBuilder()
            .SetFallbackPolicy(new AuthorizationPolicyBuilder().RequireAuthenticatedUser().Build())
            .AddPolicy(Policies.AdminOnly, p => p.RequireRole(nameof(SystemRole.Admin)));

        services.AddRateLimiter(o =>
        {
            o.RejectionStatusCode = StatusCodes.Status429TooManyRequests;
            var limit = config.GetValue("RateLimiting:AuthPermitLimit", 10);
            o.AddPolicy(AuthEndpoints.RateLimitPolicy, ctx => RateLimitPartition.GetFixedWindowLimiter(
                ctx.Connection.RemoteIpAddress?.ToString() ?? "unknown",
                _ => new FixedWindowRateLimiterOptions { PermitLimit = limit, Window = TimeSpan.FromMinutes(1) }));
        });

        // ---- API conventions (research R11, R17) ----
        services.ConfigureHttpJsonOptions(o => o.SerializerOptions.Converters.Add(new JsonStringEnumConverter()));
        services.AddValidation();
        services.AddProblemDetails(o => o.CustomizeProblemDetails = ProblemMapping.NormalizeValidationKeys);
        services.AddHealthChecks();
        services.AddOpenApi(o => o.AddDocumentTransformer((doc, _, _) =>
        {
            doc.Info.Title = "Project Tracker API";
            doc.Components ??= new OpenApiComponents();
            doc.Components.SecuritySchemes ??= new Dictionary<string, IOpenApiSecurityScheme>();
            doc.Components.SecuritySchemes["bearer"] = new OpenApiSecurityScheme { Type = SecuritySchemeType.Http, Scheme = "bearer" };
            // Lets Swagger UI's "Authorize" button send the token on every request.
            doc.Security = [new OpenApiSecurityRequirement { [new OpenApiSecuritySchemeReference("bearer", doc)] = [] }];
            return Task.CompletedTask;
        }));
        services.AddCors(o => o.AddDefaultPolicy(p => p
            .WithOrigins(config.GetSection("Cors:AllowedOrigins").Get<string[]>() ?? [])
            .AllowAnyHeader().AllowAnyMethod()));

        return services;
    }
}
