
namespace ProjectTracker.Api.Endpoints.Tasks;

public static partial class TaskEndpoints
{
    static partial void MapCollaboration(RouteGroupBuilder group)
    {
        group.MapGet("/available", async ([AsParameters] TaskPageQuery query, TaskService tasks, CancellationToken ct) =>
                TypedResults.Ok(await tasks.AvailableAsync(query, ct)))
            .WithName("AvailableTasks").WithSummary("Unassigned, self-assignable, open tasks across the caller's projects");

        group.MapPost("/{taskId:int}/self-assign", async (int taskId, TaskService tasks, CancellationToken ct) =>
                (await tasks.SelfAssignAsync(taskId, ct)).ToHttp())
            .WithName("SelfAssignTask").WithSummary("Take an open, self-assignable task (409 if no longer available)")
            .Produces<TaskResponse>();
    }
}
