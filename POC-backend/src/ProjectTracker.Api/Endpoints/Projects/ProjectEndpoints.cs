
namespace ProjectTracker.Api.Endpoints.Projects;

public static partial class ProjectEndpoints
{
    public static IEndpointRouteBuilder MapProjectEndpoints(this IEndpointRouteBuilder app)
    {
        var group = app.MapGroup("/api/projects").WithTags("Projects");

        group.MapGet("/", async ([AsParameters] ProjectListQuery query, ProjectService projects, CancellationToken ct) =>
                TypedResults.Ok(await projects.ListAsync(query, ct)))
            .WithName("ListProjects").WithSummary("Projects visible to the caller");

        group.MapPost("/", async (CreateProjectRequest request, ProjectService projects, CancellationToken ct) =>
                (await projects.CreateAsync(request, ct)).ToHttp(p => TypedResults.Created($"/api/projects/{p.Id}", p)))
            .RequireAuthorization(Policies.AdminOnly)
            .WithName("CreateProject").WithSummary("Create a project (Admin)")
            .Produces<ProjectResponse>(StatusCodes.Status201Created);

        group.MapGet("/{projectId:int}", async (int projectId, ProjectService projects, CancellationToken ct) =>
                (await projects.GetAsync(projectId, ct)).ToHttp())
            .WithName("GetProject").WithSummary("Project details with progress")
            .Produces<ProjectDetailResponse>();

        group.MapPut("/{projectId:int}", async (int projectId, UpdateProjectRequest request, ProjectService projects, CancellationToken ct) =>
                (await projects.UpdateAsync(projectId, request, ct)).ToHttp())
            .WithName("UpdateProject").WithSummary("Update project details (Admin or its PM)")
            .Produces<ProjectResponse>();

        group.MapPatch("/{projectId:int}/status", async (int projectId, ProjectStatusRequest request, ProjectService projects, CancellationToken ct) =>
                (await projects.ChangeStatusAsync(projectId, request, ct)).ToHttp())
            .WithName("ChangeProjectStatus").WithSummary("Move a project through its workflow")
            .Produces<ProjectResponse>();

        group.MapPost("/{projectId:int}/archive", async (int projectId, ProjectService projects, CancellationToken ct) =>
                (await projects.ArchiveAsync(projectId, ct)).ToHttp())
            .RequireAuthorization(Policies.AdminOnly)
            .WithName("ArchiveProject").WithSummary("Archive a project (Admin)");

        MapMembers(group);
        return app;
    }

    /// <summary>Project membership endpoints (US2).</summary>
    static partial void MapMembers(RouteGroupBuilder group);
}
