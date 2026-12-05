namespace ProjectTracker.Application.Abstractions.CurrentUser;

/// <summary>The authenticated caller. Role reflects the database (refreshed on every request).</summary>
public interface ICurrentUser
{
    string Id { get; }
    SystemRole Role { get; }
    bool IsAdmin { get; }
}
