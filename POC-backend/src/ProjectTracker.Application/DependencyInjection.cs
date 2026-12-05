using Microsoft.Extensions.DependencyInjection;

namespace ProjectTracker.Application;

public static class DependencyInjection
{
    /// <summary>Registers the access rules and every feature service.</summary>
    public static IServiceCollection AddApplication(this IServiceCollection services)
    {
        services.AddMemoryCache();

        services.AddScoped<AccessService>();
        services.AddScoped<AuditService>();
        services.AddScoped<EmailSettingsService>();
        services.AddScoped<AuthService>();
        services.AddScoped<UserService>();
        services.AddScoped<ProfileService>();
        services.AddScoped<ProjectService>();
        services.AddScoped<MembershipService>();
        services.AddScoped<TeamService>();
        services.AddScoped<TaskService>();
        services.AddScoped<CommentService>();
        services.AddScoped<TimeLogService>();
        services.AddScoped<NotificationService>();
        services.AddScoped<DashboardService>();
        return services;
    }
}
