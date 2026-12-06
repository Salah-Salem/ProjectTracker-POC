
namespace ProjectTracker.Api.Endpoints.Teams;

public static class TeamEndpoints
{
    public static IEndpointRouteBuilder MapTeamEndpoints(this IEndpointRouteBuilder app)
    {
        app.MapGet("/api/projects/{projectId:int}/teams", async (int projectId, TeamService teams, CancellationToken ct) =>
                (await teams.ListAsync(projectId, ct)).ToHttp())
            .WithTags("Teams").WithName("ListTeams").WithSummary("Non-archived teams of a project")
            .Produces<IReadOnlyList<TeamResponse>>();

        app.MapPost("/api/projects/{projectId:int}/teams", async (int projectId, TeamRequest request, TeamService teams, CancellationToken ct) =>
                (await teams.CreateAsync(projectId, request, ct)).ToHttp(t => TypedResults.Created($"/api/teams/{t.Id}", t)))
            .WithTags("Teams").WithName("CreateTeam").WithSummary("Create a team (Admin or the project's PM)")
            .Produces<TeamResponse>(StatusCodes.Status201Created);

        var group = app.MapGroup("/api/teams").WithTags("Teams");

        group.MapGet("/{teamId:int}", async (int teamId, TeamService teams, CancellationToken ct) =>
                (await teams.GetAsync(teamId, ct)).ToHttp())
            .WithName("GetTeam").WithSummary("Team with members and workload")
            .Produces<TeamDetailResponse>();

        group.MapPut("/{teamId:int}", async (int teamId, UpdateTeamRequest request, TeamService teams, CancellationToken ct) =>
                (await teams.UpdateAsync(teamId, request, ct)).ToHttp())
            .WithName("UpdateTeam").WithSummary("Edit a team (Admin or the project's PM)")
            .Produces<TeamResponse>();

        group.MapPost("/{teamId:int}/archive", async (int teamId, TeamService teams, CancellationToken ct) =>
                (await teams.ArchiveAsync(teamId, ct)).ToHttp())
            .WithName("ArchiveTeam").WithSummary("Archive a team (Admin or the project's PM)");

        group.MapPost("/{teamId:int}/members", async (int teamId, UserRefRequest request, TeamService teams, CancellationToken ct) =>
                (await teams.AddMemberAsync(teamId, request, ct)).ToHttp(m => TypedResults.Created($"/api/teams/{teamId}/members/{m.User.Id}", m)))
            .WithName("AddTeamMember").WithSummary("Add a project member to the team (Admin, PM or the team's leader)")
            .Produces<MemberResponse>(StatusCodes.Status201Created);

        group.MapDelete("/{teamId:int}/members/{userId}", async (int teamId, string userId, [AsParameters] RemoveMemberQuery query,
                TeamService teams, CancellationToken ct) =>
                (await teams.RemoveMemberAsync(teamId, userId, query, ct)).ToHttp())
            .WithName("RemoveTeamMember").WithSummary("Remove a team member and from the project (Admin or the project's PM)");

        return app;
    }
}
