
namespace ProjectTracker.Api.Endpoints.Tasks;

public static partial class TaskEndpoints
{
    public static IEndpointRouteBuilder MapTaskEndpoints(this IEndpointRouteBuilder app)
    {
        app.MapGet("/api/projects/{projectId:int}/tasks", async (int projectId, [AsParameters] TaskListQuery query, TaskService tasks, CancellationToken ct) =>
                (await tasks.ListAsync(projectId, query, ct)).ToHttp())
            .WithTags("Tasks").WithName("ListTasks").WithSummary("Project tasks with filters, search, sort and paging")
            .Produces<PagedResult<TaskResponse>>();

        app.MapPost("/api/projects/{projectId:int}/tasks", async (int projectId, CreateTaskRequest request, TaskService tasks, CancellationToken ct) =>
                (await tasks.CreateAsync(projectId, request, ct)).ToHttp(t => TypedResults.Created($"/api/tasks/{t.Id}", t)))
            .WithTags("Tasks").WithName("CreateTask").WithSummary("Create a task (Admin, PM, or Team Leader in own team)")
            .Produces<TaskResponse>(StatusCodes.Status201Created);

        var group = app.MapGroup("/api/tasks").WithTags("Tasks");

        group.MapGet("/mine", async ([AsParameters] MyTasksQuery query, TaskService tasks, CancellationToken ct) =>
                TypedResults.Ok(await tasks.MineAsync(query, ct)))
            .WithName("MyTasks").WithSummary("Tasks assigned to the caller across projects");

        group.MapGet("/{taskId:int}", async (int taskId, TaskService tasks, CancellationToken ct) =>
                (await tasks.GetAsync(taskId, ct)).ToHttp())
            .WithName("GetTask").WithSummary("Task details").Produces<TaskResponse>();

        group.MapPut("/{taskId:int}", async (int taskId, UpdateTaskRequest request, TaskService tasks, CancellationToken ct) =>
                (await tasks.UpdateAsync(taskId, request, ct)).ToHttp())
            .WithName("UpdateTask").WithSummary("Edit task fields (Admin, PM, or the task's Team Leader)").Produces<TaskResponse>();

        group.MapPatch("/{taskId:int}/status", async (int taskId, TaskStatusRequest request, TaskService tasks, CancellationToken ct) =>
                (await tasks.ChangeStatusAsync(taskId, request, ct)).ToHttp())
            .WithName("ChangeTaskStatus").WithSummary("Move a task through its workflow").Produces<TaskResponse>();

        group.MapPatch("/{taskId:int}/assignee", async (int taskId, TaskAssigneeRequest request, TaskService tasks, CancellationToken ct) =>
                (await tasks.AssignAsync(taskId, request, ct)).ToHttp())
            .WithName("AssignTask").WithSummary("Assign, reassign or unassign a task").Produces<TaskResponse>();

        group.MapPost("/{taskId:int}/archive", async (int taskId, TaskService tasks, CancellationToken ct) =>
                (await tasks.ArchiveAsync(taskId, ct)).ToHttp())
            .WithName("ArchiveTask").WithSummary("Archive a task (Admin, PM, or the task's Team Leader)");

        group.MapGet("/{taskId:int}/history", async (int taskId, TaskService tasks, CancellationToken ct) =>
                (await tasks.HistoryAsync(taskId, ct)).ToHttp())
            .WithName("TaskHistory").WithSummary("Status and assignment history, oldest first")
            .Produces<IReadOnlyList<HistoryEntryResponse>>();

        MapCollaboration(group);
        return app;
    }

    /// <summary>Self-assign, available tasks and comments (US4) and time logs (US5).</summary>
    static partial void MapCollaboration(RouteGroupBuilder group);
}
