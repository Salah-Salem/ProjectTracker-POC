using System.Text.Json.Serialization;
using Microsoft.Data.Sqlite;
using ProjectTracker.Infrastructure.Realtime;
using Microsoft.EntityFrameworkCore;

namespace ProjectTracker.Infrastructure;

public static class DependencyInjection
{
    /// <summary>Registers persistence, Identity, email, notifications, file storage and background jobs.</summary>
    public static IServiceCollection AddInfrastructure(this IServiceCollection services, IConfiguration config)
    {
        // ---- Persistence (research R7) ----
        services.AddDbContext<AppDbContext>((sp, options) =>
        {
            var env = sp.GetRequiredService<IWebHostEnvironment>();
            var csb = new SqliteConnectionStringBuilder(
                sp.GetRequiredService<IConfiguration>().GetConnectionString("Tracker")
                ?? "Data Source=App_Data/projecttracker.db;Foreign Keys=True;Default Timeout=30");
            if (!Path.IsPathRooted(csb.DataSource))
                csb.DataSource = Path.Combine(env.ContentRootPath, csb.DataSource);
            options.UseSqlite(csb.ToString())
                .AddInterceptors(sp.GetRequiredService<RealtimeInterceptor>());
        });
        // One scoped context per request: services, notifications and the outbox share it.
        services.AddScoped<IAppDbContext>(sp => sp.GetRequiredService<AppDbContext>());

        // ---- Identity and the caller (research R4–R6) ----
        services.AddTrackerIdentity(config);
        services.AddScoped<ISignInService, SignInService>();
        services.AddHttpContextAccessor();
        services.AddScoped<ICurrentUser, HttpCurrentUser>();
        services.AddScoped<IRequestLanguage, HttpRequestLanguage>();
        services.AddSingleton(TimeProvider.System);

        // ---- Notifications, files ----
        services.AddScoped<INotificationPublisher, NotificationPublisher>();
        // Real-time push (SignalR): payloads use the REST contract's camelCase + string enums.
        services.AddSignalR().AddJsonProtocol(o => o.PayloadSerializerOptions.Converters.Add(new JsonStringEnumConverter()));
        services.AddScoped<RealtimeInterceptor>();
        services.AddSingleton<IPhotoStorage, PhotoStorage>();

        // ---- Email and background jobs (research R9, R10) ----
        services.Configure<EmailOptions>(config.GetSection("Email"));
        if (string.Equals(config["Email:Mode"], "Smtp", StringComparison.OrdinalIgnoreCase))
            services.AddSingleton<IEmailSender, SmtpEmailSender>();
        else
            services.AddSingleton<IEmailSender, FileEmailSender>();
        services.AddScoped<IEmailOutbox, EmailOutbox>();

        services.AddSingleton<OutboxDispatcher>();
        services.AddSingleton<DueDateReminderJob>();
        services.AddSingleton<PasswordChangeCodeCleanupJob>();
        if (config.GetValue("BackgroundJobs:Enabled", true))
        {
            services.AddHostedService(sp => sp.GetRequiredService<OutboxDispatcher>());
            services.AddHostedService(sp => sp.GetRequiredService<DueDateReminderJob>());
            services.AddHostedService(sp => sp.GetRequiredService<PasswordChangeCodeCleanupJob>());
        }

        return services;
    }
}
