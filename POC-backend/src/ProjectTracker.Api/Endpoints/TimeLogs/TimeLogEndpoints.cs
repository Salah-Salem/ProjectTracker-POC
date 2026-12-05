
namespace ProjectTracker.Api.Endpoints.TimeLogs;

public static class TimeLogEndpoints
{
    public static IEndpointRouteBuilder MapTimeLogEndpoints(this IEndpointRouteBuilder app)
    {
        app.MapGet("/api/tasks/{taskId:int}/time-logs", async (int taskId, TimeLogService logs, CancellationToken ct) =>
                (await logs.ListForTaskAsync(taskId, ct)).ToHttp())
            .WithTags("TimeLogs").WithName("ListTaskTimeLogs").WithSummary("Time logs on a task within the caller's scope")
            .Produces<IReadOnlyList<TimeLogResponse>>();

        app.MapPost("/api/tasks/{taskId:int}/time-logs", async (int taskId, TimeLogRequest request, TimeLogService logs, CancellationToken ct) =>
                (await logs.CreateAsync(taskId, request, ct)).ToHttp(l => TypedResults.Created($"/api/time-logs/{l.Id}", l)))
            .WithTags("TimeLogs").WithName("LogTime").WithSummary("Log time on a task you can access")
            .Produces<TimeLogResponse>(StatusCodes.Status201Created);

        app.MapGet("/api/projects/{projectId:int}/time-summary", async (int projectId, [AsParameters] TimeSummaryQuery query, TimeLogService logs, CancellationToken ct) =>
                (await logs.SummaryAsync(projectId, query, ct)).ToHttp())
            .WithTags("TimeLogs").WithName("ProjectTimeSummary").WithSummary("Totals by user and by task (Admin, PM, or Team Leader for own teams)")
            .Produces<TimeSummaryResponse>();

        var group = app.MapGroup("/api/time-logs").WithTags("TimeLogs");

        group.MapGet("/", async ([AsParameters] TimeLogQuery query, TimeLogService logs, CancellationToken ct) =>
                TypedResults.Ok(await logs.ListAsync(query, ct)))
            .WithName("ListTimeLogs").WithSummary("Own entries by default; userId/projectId within the caller's scope");

        group.MapPut("/{timeLogId:int}", async (int timeLogId, TimeLogRequest request, TimeLogService logs, CancellationToken ct) =>
                (await logs.UpdateAsync(timeLogId, request, ct)).ToHttp())
            .WithName("UpdateTimeLog").WithSummary("Correct an entry (owner within 7 days, or Admin)").Produces<TimeLogResponse>();

        group.MapDelete("/{timeLogId:int}", async (int timeLogId, TimeLogService logs, CancellationToken ct) =>
                (await logs.DeleteAsync(timeLogId, ct)).ToHttp())
            .WithName("DeleteTimeLog").WithSummary("Delete an entry (owner within 7 days, or Admin)");

        return app;
    }
}
