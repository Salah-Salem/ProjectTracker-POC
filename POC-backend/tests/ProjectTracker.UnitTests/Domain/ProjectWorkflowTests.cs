using static ProjectTracker.Domain.Enums.ProjectStatus;

namespace ProjectTracker.UnitTests.Domain;

/// <summary>data-model.md "Project status transitions".</summary>
public class ProjectWorkflowTests
{
    private static Error? Check(ProjectStatus from, ProjectStatus to, bool admin = false, bool hasManager = true,
        int openTasks = 0, bool @override = false) =>
        ProjectWorkflow.Check(from, to, new ProjectTransitionContext(admin, hasManager, openTasks, @override));

    public static TheoryData<ProjectStatus, ProjectStatus> Allowed => new()
    {
        { New, Active }, { New, OnHold },
        { Active, OnHold }, { Active, Resolved }, { Active, Closed },
        { OnHold, Active },
        { Resolved, Closed }, { Resolved, Active },
    };

    [Theory]
    [MemberData(nameof(Allowed))]
    public void AllowedTransitions_Succeed(ProjectStatus from, ProjectStatus to) => Assert.Null(Check(from, to));

    [Theory]
    [InlineData(New, Resolved)]
    [InlineData(New, Closed)]
    [InlineData(Active, New)]
    [InlineData(OnHold, Closed)]
    [InlineData(Closed, Resolved)]
    [InlineData(Active, Active)]
    public void OtherTransitions_Conflict(ProjectStatus from, ProjectStatus to) =>
        Assert.Equal(ErrorKind.Conflict, Check(from, to, admin: true)?.Kind);

    [Fact]
    public void Archived_IsTerminal_AndOnlyReachableViaArchive()
    {
        foreach (var to in Enum.GetValues<ProjectStatus>())
            Assert.NotNull(Check(Archived, to, admin: true));
        Assert.NotNull(Check(Active, Archived, admin: true));
    }

    [Fact]
    public void Active_RequiresActiveManager()
    {
        Assert.Equal(ErrorKind.Conflict, Check(New, Active, hasManager: false)?.Kind);
        Assert.Equal(ErrorKind.Conflict, Check(OnHold, Active, hasManager: false)?.Kind);
    }

    [Fact]
    public void Close_BlockedByOpenTasks_UnlessAdminOverrides()
    {
        Assert.Equal(ErrorKind.Conflict, Check(Active, Closed, openTasks: 2)?.Kind);
        Assert.Equal(ErrorKind.Conflict, Check(Resolved, Closed, openTasks: 1)?.Kind);
        Assert.Equal(ErrorKind.Conflict, Check(Active, Closed, openTasks: 2, @override: true)?.Kind); // PM cannot override
        Assert.Null(Check(Active, Closed, admin: true, openTasks: 2, @override: true));
    }

    [Fact]
    public void Reopen_FromClosed_IsAdminOnly()
    {
        Assert.Equal(ErrorKind.Forbidden, Check(Closed, Active)?.Kind);
        Assert.Null(Check(Closed, Active, admin: true));
    }
}
