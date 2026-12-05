
namespace ProjectTracker.Api.Endpoints.Dashboard;

public static class DashboardEndpoints
{
    public static IEndpointRouteBuilder MapDashboardEndpoints(this IEndpointRouteBuilder app)
    {
        var group = app.MapGroup("/api/dashboard").WithTags("Dashboard");

        group.MapGet("/summary", async ([AsParameters] DashboardQuery q, DashboardService d, CancellationToken ct) => (await d.SummaryAsync(q, ct)).ToHttp())
            .WithName("DashboardSummary").WithSummary("Cards scoped by role (Admin all; PM own projects; TL team; Member personal)")
            .Produces<DashboardSummaryResponse>();

        Chart(group, "/projects-by-status", "ProjectsByStatus", "Projects by status", (d, q, ct) => d.ProjectsByStatusAsync(q, ct));
        Chart(group, "/tasks-by-status", "TasksByStatus", "Tasks grouped New/Active/Resolved/Closed plus Blocked", (d, q, ct) => d.TasksByStatusAsync(q, ct));
        Chart(group, "/tasks-by-priority", "TasksByPriority", "Tasks by priority", (d, q, ct) => d.TasksByPriorityAsync(q, ct));
        Chart(group, "/tasks-over-time", "TasksOverTime", "Tasks created and completed per day", (d, q, ct) => d.TasksOverTimeAsync(q, ct));
        Chart(group, "/workload", "Workload", "Open tasks per assignee", (d, q, ct) => d.WorkloadAsync(q, ct));
        Chart(group, "/effort", "Effort", "Estimated vs logged minutes per project", (d, q, ct) => d.EffortAsync(q, ct));
        Chart(group, "/overdue-by-project", "OverdueByProject", "Overdue tasks per project", (d, q, ct) => d.OverdueByProjectAsync(q, ct));
        Chart(group, "/time-summary", "DashboardTimeSummary", "Logged minutes per day", (d, q, ct) => d.TimeSummaryAsync(q, ct));
        return app;
    }

    private static void Chart(RouteGroupBuilder group, string path, string name, string summary,
        Func<DashboardService, DashboardQuery, CancellationToken, Task<Result<ChartData>>> handler) =>
        group.MapGet(path, async ([AsParameters] DashboardQuery q, DashboardService d, CancellationToken ct) => (await handler(d, q, ct)).ToHttp())
            .WithName(name).WithSummary(summary).Produces<ChartData>();
}
