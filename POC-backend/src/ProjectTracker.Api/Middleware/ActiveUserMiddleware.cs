using System.Security.Claims;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Caching.Memory;

namespace ProjectTracker.Api.Middleware;

/// <summary>
/// Rejects tokens of deactivated users and replaces role claims with the current database role,
/// cached for 30 s and evicted when an Admin changes the user (research R4).
/// </summary>
public sealed class ActiveUserMiddleware(RequestDelegate next, IMemoryCache cache)
{
    private static readonly TimeSpan CacheDuration = TimeSpan.FromSeconds(30);

    public async Task InvokeAsync(HttpContext context, IAppDbContext db)
    {
        var principal = context.User;
        var userId = principal.FindFirstValue(ClaimTypes.NameIdentifier);
        if (principal.Identity?.IsAuthenticated == true && userId is not null)
        {
            var state = await cache.GetOrCreateAsync(UserCacheKeys.ActiveUser(userId), async entry =>
            {
                entry.AbsoluteExpirationRelativeToNow = CacheDuration;
                return await db.Users.Where(u => u.Id == userId)
                    .Select(u => new UserState(u.IsActive, u.Role))
                    .FirstOrDefaultAsync(context.RequestAborted);
            });

            if (state is not { IsActive: true })
            {
                await Results.Problem(statusCode: StatusCodes.Status401Unauthorized, title: "Unauthorized",
                    detail: "The account is not active.").ExecuteAsync(context);
                return;
            }

            var identity = (ClaimsIdentity)principal.Identity;
            foreach (var claim in identity.FindAll(ClaimTypes.Role).ToList()) identity.RemoveClaim(claim);
            identity.AddClaim(new Claim(ClaimTypes.Role, state.Role.ToString()));
        }

        await next(context);
    }

    private sealed record UserState(bool IsActive, SystemRole Role);
}
