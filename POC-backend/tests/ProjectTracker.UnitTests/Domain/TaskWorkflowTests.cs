using static ProjectTracker.Domain.Enums.WorkTaskStatus;

namespace ProjectTracker.UnitTests.Domain;

/// <summary>data-model.md "Task status transitions".</summary>
public class TaskWorkflowTests
{
    public static TheoryData<WorkTaskStatus, WorkTaskStatus> Allowed => new()
    {
        { New, ToDo }, { New, InProgress }, { New, Blocked },
        { ToDo, InProgress }, { ToDo, Blocked },
        { InProgress, ToDo }, { InProgress, InReview }, { InProgress, Blocked }, { InProgress, Resolved },
        { InReview, InProgress }, { InReview, Blocked }, { InReview, Resolved },
        { Blocked, ToDo }, { Blocked, InProgress },
        { Resolved, Closed }, { Resolved, Reopened },
        { Closed, Reopened },
        { Reopened, ToDo }, { Reopened, InProgress }, { Reopened, Blocked }, { Reopened, Resolved },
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
    [InlineData(InProgress)]
    [InlineData(Blocked)]
    [InlineData(Reopened)]
    public void Override_AllowsClosedFromAnyStatus_ForAdminOrPm(WorkTaskStatus from) =>
        Assert.Null(TaskWorkflow.Check(from, Closed, canOverride: true, @override: true));

    [Fact]
    public void Override_RequestedWithoutRight_IsForbidden() =>
        Assert.Equal(ErrorKind.Forbidden, TaskWorkflow.Check(InProgress, Closed, canOverride: false, @override: true)?.Kind);

    [Fact]
    public void Override_OnlyAppliesToClosed() =>
        Assert.NotNull(TaskWorkflow.Check(New, Resolved, canOverride: true, @override: true));

    [Fact]
    public void WithoutOverrideFlag_ClosedFromInProgress_IsRefused() =>
        Assert.Equal(ErrorKind.Conflict, TaskWorkflow.Check(InProgress, Closed, canOverride: true, @override: false)?.Kind);

    [Fact]
    public void Apply_SetsResolvedAt_AndReopenClearsIt()
    {
        var task = new WorkTask { Key = "WEB-1", Title = "t", ReporterId = "r", Status = InProgress };
        var t1 = new DateTime(2026, 1, 1, 0, 0, 0, DateTimeKind.Utc);
        TaskWorkflow.Apply(task, Resolved, t1);
        Assert.Equal(t1, task.ResolvedAt);
        TaskWorkflow.Apply(task, Reopened, t1.AddHours(1));
        Assert.Null(task.ResolvedAt);
        Assert.Equal(Reopened, task.Status);
    }

    [Fact]
    public void OpenStatuses_AreExactlyThoseInDataModel()
    {
        Assert.Equal(new HashSet<WorkTaskStatus> { New, ToDo, InProgress, InReview, Blocked, Reopened }, TaskWorkflow.OpenStatuses.ToHashSet());
        Assert.False(TaskWorkflow.IsOpen(Resolved));
        Assert.False(TaskWorkflow.IsOpen(Closed));
    }
}
