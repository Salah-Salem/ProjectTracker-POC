
namespace ProjectTracker.Application.Features.Dashboard.DTOs;

/// <summary>
/// Dashboard filters (contract dash parameters). Project/team/assignee/status/priority narrow every card
/// and chart; the date range (default: last 30 days through today) narrows the time-based metrics:
/// tasks over time, logged minutes and the time summary.
/// </summary>
public record DashboardQuery(
    DateOnly? From = null,
    DateOnly? To = null,
    int? ProjectId = null,
    int? TeamId = null,
    string? AssigneeId = null,
    WorkTaskStatus? Status = null,
    Priority? Priority = null);

public record ProjectCounts(int Total, int New, int Active, int Resolved, int Closed);

/// <summary>Task counts per status (workflow order), plus overdue and the caller's open tasks.</summary>
public record TaskCountsCard(int Total, int New, int ToDo, int Active, int Resolved, int Closed, int Overdue, int AssignedToMe);

public record DashboardSummaryResponse(
    string Scope,
    ProjectCounts Projects,
    TaskCountsCard Tasks,
    IReadOnlyList<TaskResponse> UpcomingDeadlines,
    int LoggedMinutesInRange);

public record ChartSeries(string Name, IReadOnlyList<double> Values);

/// <summary>Contract ChartData: labels plus one or more aligned series.</summary>
public record ChartData(IReadOnlyList<string> Labels, IReadOnlyList<ChartSeries> Series)
{
    public static ChartData Single(string name, IEnumerable<(string Label, double Value)> points)
    {
        var list = points.ToList();
        return new ChartData(list.Select(p => p.Label).ToList(), [new ChartSeries(name, list.Select(p => p.Value).ToList())]);
    }
}
