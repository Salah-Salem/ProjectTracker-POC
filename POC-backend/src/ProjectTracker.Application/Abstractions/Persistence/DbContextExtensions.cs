namespace ProjectTracker.Application.Abstractions.Persistence;

public static class DbContextExtensions
{
    /// <summary>Name of the int optimistic-concurrency token incremented on every update (FR-037).</summary>
    public const string VersionProperty = "Version";

    /// <summary>
    /// Makes the next save fail with a concurrency conflict unless the stored Version still equals
    /// <paramref name="expectedVersion"/> (FR-037). Returns an error immediately when it already differs.
    /// </summary>
    public static Error? ExpectVersion<T>(this IAppDbContext db, T entity, int expectedVersion) where T : class
    {
        var prop = db.Entry(entity).Property<int>(VersionProperty);
        if (prop.CurrentValue != expectedVersion) return Errors.StaleVersion();
        prop.OriginalValue = expectedVersion;
        return null;
    }
}
