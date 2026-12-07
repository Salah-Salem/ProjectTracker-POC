using static ProjectTracker.Domain.Enums.WorkTaskStatus;

namespace ProjectTracker.UnitTests.Domain;

/// <summary>data-model.md "Task status transitions".</summary>
public class TaskWorkflowTests
{
    public static TheoryData<WorkTaskStatus, WorkTaskStatus> Allowed => new()
    {
        { New, ToDo }, { New, Active },
        { ToDo, Active },
        { Active, ToDo }, { Active, Resolved },
        { Resolved, Closed }, { Resolved, Active },   // reopen
        { Closed, Active },                           // reopen
    };

    [Theory]
    [MemberData(nameof(Allowed))]
    public void AllowedTransitions_Succeed(WorkTaskStatus from, WorkTaskStatus to) =>
        Assert.Null(TaskWorkflow.Check(from, to, canOverride: false, @override: false));

    [Fact]
    public void EveryOtherTransition_IsRefusedWithConflict()
    {
        var allowed = Allowed.Select(r => ((WorkTaskStatus)r[0], (WorkTaskStatus)r[1])).ToHashSet();
        foreach (var from in Enum.GetValues<WorkTaskStatus>())
        foreach (var to in Enum.GetValues<WorkTaskStatus>())
        {
            if (allowed.Contains((from, to))) continue;
            var error = TaskWorkflow.Check(from, to, canOverride: false, @override: false);
            Assert.True(error is { Kind: ErrorKind.Conflict or ErrorKind.Validation }, $"{from} -> {to} should be refused");
        }
    }

    [Theory]
    [InlineData(New)]
    [InlineData(ToDo)]
    [InlineData(Active)]
    public void Override_AllowsClosedFromAnyStatus_ForAdminOrPm(WorkTaskStatus from) =>
        Assert.Null(TaskWorkflow.Check(from, Closed, canOverride: true, @override: true));

    [Fact]
    public void Override_RequestedWithoutRight_IsForbidden() =>
        Assert.Equal(ErrorKind.Forbidden, TaskWorkflow.Check(Active, Closed, canOverride: false, @override: true)?.Kind);

    [Fact]
    public void Override_OnlyAppliesToClosed() =>
        Assert.NotNull(TaskWorkflow.Check(New, Resolved, canOverride: true, @override: true));

    [Fact]
    public void WithoutOverrideFlag_ClosedFromActive_IsRefused() =>
        Assert.Equal(ErrorKind.Conflict, TaskWorkflow.Check(Active, Closed, canOverride: true, @override: false)?.Kind);

    [Fact]
    public void Apply_SetsResolvedAt_AndReopeningToActiveClearsIt()
    {
        var task = new WorkTask { Key = "WEB-1", Title = "t", ReporterId = "r", Status = Active };
        var t1 = new DateTime(2026, 1, 1, 0, 0, 0, DateTimeKind.Utc);
        TaskWorkflow.Apply(task, Resolved, t1);
        Assert.Equal(t1, task.ResolvedAt);
        TaskWorkflow.Apply(task, Closed, t1.AddHours(1));
        Assert.Equal(t1, task.ResolvedAt); // closing keeps when it was resolved
        TaskWorkflow.Apply(task, Active, t1.AddHours(2));
        Assert.Null(task.ResolvedAt);
        Assert.Equal(Active, task.Status);
    }

    [Fact]
    public void Statuses_AreTheFiveInWorkflowOrder_WithStableStoredNumbers()
    {
        Assert.Equal([New, ToDo, Active, Resolved, Closed], TaskWorkflow.Ordered);
        Assert.Equal(Enum.GetValues<WorkTaskStatus>().ToHashSet(), TaskWorkflow.Ordered.ToHashSet());
        // Stored as numbers: changing these would corrupt existing rows (2 was InProgress; 3, 4, 7 are retired).
        Assert.Equal([0, 1, 2, 5, 6], TaskWorkflow.Ordered.Select(s => (int)s));
    }

    [Fact]
    public void OpenStatuses_AreExactlyThoseInDataModel()
    {
        Assert.Equal(new HashSet<WorkTaskStatus> { New, ToDo, Active }, TaskWorkflow.OpenStatuses.ToHashSet());
        Assert.False(TaskWorkflow.IsOpen(Resolved));
        Assert.False(TaskWorkflow.IsOpen(Closed));
    }
}
