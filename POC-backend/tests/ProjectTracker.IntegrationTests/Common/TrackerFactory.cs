using Microsoft.AspNetCore.Hosting;
using Microsoft.AspNetCore.Mvc.Testing;
using Microsoft.Data.Sqlite;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.DependencyInjection.Extensions;
using Microsoft.Extensions.Logging;

namespace ProjectTracker.IntegrationTests.Common;

/// <summary>
/// Hosts the API on a temp SQLite file (migrations applied) with a controllable clock, a capturing
/// email sender and background jobs disabled (research R16).
/// </summary>
public class TrackerFactory : WebApplicationFactory<Program>
{
    public const string AdminEmail = "admin@tracker.test";
    public const string AdminPassword = "Admin#Passw0rd";
    public const string AppBaseUrl = "http://tracker.test";

    private readonly string _dbPath = Path.Combine(Path.GetTempPath(), $"tracker-test-{Guid.NewGuid():N}.db");
    private readonly string _photoDir = Path.Combine(Path.GetTempPath(), $"tracker-photos-{Guid.NewGuid():N}");

    public TestClock Clock { get; } = new();
    public CapturingEmailSender Emails { get; } = new();
    public CapturingLoggerProvider Logs { get; } = new();

    /// <summary>Settings applied on top of the defaults (e.g. a low rate limit for one test).</summary>
    protected virtual IDictionary<string, string?> ExtraSettings => new Dictionary<string, string?>();

    protected override void ConfigureWebHost(IWebHostBuilder builder)
    {
        builder.UseEnvironment("Testing");
        builder.UseSetting("ConnectionStrings:Tracker", $"Data Source={_dbPath};Foreign Keys=True;Default Timeout=30");
        builder.UseSetting("Seed:AdminEmail", AdminEmail);
        builder.UseSetting("Seed:AdminPassword", AdminPassword);
        builder.UseSetting("BackgroundJobs:Enabled", "false");
        builder.UseSetting("RateLimiting:AuthPermitLimit", "100000");
        builder.UseSetting("Email:AppBaseUrl", AppBaseUrl);
        builder.UseSetting("Files:PhotoDirectory", _photoDir);
        foreach (var (key, value) in ExtraSettings) builder.UseSetting(key, value);

        builder.ConfigureServices(services =>
        {
            services.RemoveAll<TimeProvider>();
            services.AddSingleton<TimeProvider>(Clock);
            services.RemoveAll<IEmailSender>();
            services.AddSingleton<IEmailSender>(Emails);
            services.AddSingleton<ILoggerProvider>(Logs);
        });
    }

    /// <summary>Runs the outbox dispatcher once, as the background service would.</summary>
    public Task<int> DispatchEmailsAsync() => Services.GetRequiredService<OutboxDispatcher>().ProcessOnceAsync();

    protected override void Dispose(bool disposing)
    {
        base.Dispose(disposing);
        SqliteConnection.ClearAllPools();
        foreach (var suffix in new[] { "", "-wal", "-shm" })
        {
            try { File.Delete(_dbPath + suffix); } catch (IOException) { /* best effort */ }
        }
        try { if (Directory.Exists(_photoDir)) Directory.Delete(_photoDir, recursive: true); } catch (IOException) { /* best effort */ }
    }
}

/// <summary>Real "now" at start, then advances 1 ms per read (strictly increasing); Advance() jumps ahead.</summary>
public sealed class TestClock : TimeProvider
{
    private readonly Lock _lock = new();
    private DateTimeOffset _now = DateTimeOffset.UtcNow;

    public override DateTimeOffset GetUtcNow()
    {
        lock (_lock) { return _now = _now.AddMilliseconds(1); }
    }

    public void Advance(TimeSpan by)
    {
        lock (_lock) { _now = _now.Add(by); }
    }
}

/// <summary>Captures sent emails; can be switched to fail to test retries.</summary>
public sealed class CapturingEmailSender : IEmailSender
{
    private readonly List<EmailMessage> _sent = [];
    private readonly Lock _lock = new();

    public bool Fail { get; set; }

    public IReadOnlyList<EmailMessage> Sent { get { lock (_lock) return _sent.ToList(); } }

    public Task SendAsync(EmailMessage message, CancellationToken ct)
    {
        if (Fail) throw new InvalidOperationException("Simulated delivery failure");
        lock (_lock) _sent.Add(message);
        return Task.CompletedTask;
    }

    public IReadOnlyList<EmailMessage> To(string email) =>
        Sent.Where(m => string.Equals(m.To, email, StringComparison.OrdinalIgnoreCase)).ToList();
}

/// <summary>Captures every formatted log message so tests can assert that secrets are never logged.</summary>
public sealed class CapturingLoggerProvider : ILoggerProvider
{
    private readonly List<string> _messages = [];
    private readonly Lock _lock = new();

    public IReadOnlyList<string> Messages { get { lock (_lock) return _messages.ToList(); } }

    public ILogger CreateLogger(string categoryName) => new CapturingLogger(this);

    public void Dispose() { }

    private void Add(string message) { lock (_lock) _messages.Add(message); }

    private sealed class CapturingLogger(CapturingLoggerProvider owner) : ILogger
    {
        public IDisposable? BeginScope<TState>(TState state) where TState : notnull => null;
        public bool IsEnabled(LogLevel logLevel) => true;

        public void Log<TState>(LogLevel logLevel, EventId eventId, TState state, Exception? exception, Func<TState, Exception?, string> formatter) =>
            owner.Add(formatter(state, exception) + (exception is null ? "" : " " + exception));
    }
}
