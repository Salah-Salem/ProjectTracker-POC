
namespace ProjectTracker.Api.Endpoints.Users;

public static partial class UserEndpoints
{
    public static IEndpointRouteBuilder MapUserEndpoints(this IEndpointRouteBuilder app)
    {
        var group = app.MapGroup("/api/users").WithTags("Users");
        MapProfile(group); // "/me/..." routes must be registered alongside "/{id}" (US7)

        group.MapGet("/", async ([AsParameters] UserListQuery query, UserService users, CancellationToken ct) =>
                TypedResults.Ok(await users.ListAsync(query, ct)))
            .RequireAuthorization(Policies.AdminOnly)
            .WithName("ListUsers").WithSummary("List users (Admin)");

        group.MapGet("/assignable", async (UserService users, CancellationToken ct) =>
                (await users.ListAssignableAsync(ct)).ToHttp())
            .WithName("ListAssignableUsers").WithSummary("Active non-Admin users to assign work to (Admin or Project Manager)")
            .Produces<IReadOnlyList<AssignableUserResponse>>();

        group.MapPost("/", async (CreateUserRequest request, UserService users, CancellationToken ct) =>
                (await users.CreateAsync(request, ct)).ToHttp(u => TypedResults.Created($"/api/users/{u.Id}", u)))
            .RequireAuthorization(Policies.AdminOnly)
            .WithName("CreateUser").WithSummary("Create a user and email an invitation (Admin)")
            .Produces<UserResponse>(StatusCodes.Status201Created);

        group.MapGet("/{id}", async (string id, UserService users, CancellationToken ct) =>
                (await users.GetAsync(id, ct)).ToHttp())
            .WithName("GetUser").WithSummary("Get a user visible to the caller")
            .Produces<UserResponse>();

        group.MapPut("/{id}", async (string id, AdminUpdateUserRequest request, UserService users, CancellationToken ct) =>
                (await users.UpdateAsync(id, request, ct)).ToHttp())
            .RequireAuthorization(Policies.AdminOnly)
            .WithName("UpdateUser").WithSummary("Update names and role (Admin)")
            .Produces<UserResponse>();

        group.MapPatch("/{id}/status", async (string id, UserStatusRequest request, UserService users, CancellationToken ct) =>
                (await users.SetStatusAsync(id, request.IsActive!.Value, ct)).ToHttp())
            .RequireAuthorization(Policies.AdminOnly)
            .WithName("SetUserStatus").WithSummary("Deactivate or reactivate a user (Admin)");

        group.MapDelete("/{id}", async (string id, UserService users, CancellationToken ct) =>
                (await users.DeleteAsync(id, ct)).ToHttp())
            .RequireAuthorization(Policies.AdminOnly)
            .WithName("DeleteUser").WithSummary("Delete a user who has not accepted their invitation (Admin)");

        group.MapPost("/{id}/invitation", async (string id, UserService users, CancellationToken ct) =>
                (await users.ResendInvitationAsync(id, ct)).ToHttp(() => TypedResults.Accepted((string?)null)))
            .RequireAuthorization(Policies.AdminOnly)
            .WithName("ResendInvitation").WithSummary("Resend the invitation email (Admin)");

        return app;
    }

    static partial void MapProfile(RouteGroupBuilder group);
}
