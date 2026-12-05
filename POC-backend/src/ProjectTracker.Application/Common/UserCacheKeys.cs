namespace ProjectTracker.Application.Common;

/// <summary>
/// Cache keys for per-user state. The API caches each user's active flag and role for 30 s;
/// services evict the entry when they change the user (research R4).
/// </summary>
public static class UserCacheKeys
{
    public static string ActiveUser(string userId) => $"active-user:{userId}";
}
