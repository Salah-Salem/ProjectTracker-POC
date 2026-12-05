
namespace ProjectTracker.Api.Endpoints.Projects;

public static partial class ProjectEndpoints
{
    static partial void MapMembers(RouteGroupBuilder group)
    {
        group.MapGet("/{projectId:int}/members", async (int projectId, MembershipService members, CancellationToken ct) =>
                (await members.ListAsync(projectId, ct)).ToHttp())
            .WithName("ListProjectMembers").WithSummary("Active project members with their teams")
            .Produces<IReadOnlyList<MemberResponse>>();

        group.MapPost("/{projectId:int}/members", async (int projectId, UserRefRequest request, MembershipService members, CancellationToken ct) =>
                (await members.AddAsync(projectId, request, ct)).ToHttp(m => TypedResults.Created($"/api/projects/{projectId}/members/{m.User.Id}", m)))
            .WithName("AddProjectMember").WithSummary("Add an active user to the project (Admin or its PM)")
            .Produces<MemberResponse>(StatusCodes.Status201Created);

        group.MapDelete("/{projectId:int}/members/{userId}", async (int projectId, string userId, [AsParameters] RemoveMemberQuery query,
                MembershipService members, CancellationToken ct) =>
                (await members.RemoveAsync(projectId, userId, query, ct)).ToHttp())
            .WithName("RemoveProjectMember").WithSummary("Remove a member (Admin or its PM); history is kept");
    }
}
