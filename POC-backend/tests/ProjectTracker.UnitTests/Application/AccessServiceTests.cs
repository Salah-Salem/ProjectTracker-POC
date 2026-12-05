
namespace ProjectTracker.UnitTests.Application;

/// <summary>data-model.md "Derived rules used by the access service".</summary>
public class AccessServiceTests
{
    private const int MyTeam = 1, OtherTeam = 2;
    private static readonly Project P = new() { Key = "WEB", Name = "Web", CreatedById = "admin" };

    private static ProjectContext Admin => new(P, IsAdmin: true, IsProjectManager: false, IsMember: false, new HashSet<int>());
    private static ProjectContext Pm => new(P, false, IsProjectManager: true, IsMember: true, new HashSet<int>());
    private static ProjectContext Leader => new(P, false, false, IsMember: true, new HashSet<int> { MyTeam });
    private static ProjectContext Member => new(P, false, false, IsMember: true, new HashSet<int>());

    private static WorkTask Task(int? teamId = null, string? assignee = null) =>
        new() { Key = "WEB-1", Title = "t", ReporterId = "r", TeamId = teamId, AssigneeId = assignee };

    [Fact]
    public void CreateTask_AdminAndPmAnywhere_LeaderOnlyInOwnTeam_MemberNever()
    {
        Assert.True(AccessService.CanCreateTask(Admin, null));
        Assert.True(AccessService.CanCreateTask(Pm, OtherTeam));
        Assert.True(AccessService.CanCreateTask(Leader, MyTeam));
        Assert.False(AccessService.CanCreateTask(Leader, OtherTeam));
        Assert.False(AccessService.CanCreateTask(Leader, null));
        Assert.False(AccessService.CanCreateTask(Member, null));
    }

    [Fact]
    public void EditTask_LeaderOnlyOwnTeamTasks()
    {
        Assert.True(AccessService.CanEditTask(Pm, Task(OtherTeam)));
        Assert.True(AccessService.CanEditTask(Leader, Task(MyTeam)));
        Assert.False(AccessService.CanEditTask(Leader, Task(OtherTeam)));
        Assert.False(AccessService.CanEditTask(Member, Task(MyTeam, "me")));
    }

    [Fact]
    public void Assign_RequiresActiveProjectMember()
    {
        var error = AccessService.CanAssign(Pm, Task(), "u", assigneeIsActiveMember: false, assigneeInTaskTeam: false);
        Assert.Equal(ErrorKind.Validation, error?.Kind);
        Assert.Null(AccessService.CanAssign(Admin, Task(), "u", assigneeIsActiveMember: true, assigneeInTaskTeam: false));
        Assert.Null(AccessService.CanAssign(Pm, Task(), null, false, false)); // unassign
    }

    [Fact]
    public void Assign_LeaderOnlyToOwnTeamMembers_MemberCannot()
    {
        Assert.Null(AccessService.CanAssign(Leader, Task(MyTeam), "u", true, assigneeInTaskTeam: true));
        Assert.Equal(ErrorKind.Forbidden, AccessService.CanAssign(Leader, Task(MyTeam), "u", true, assigneeInTaskTeam: false)?.Kind);
        Assert.Equal(ErrorKind.Forbidden, AccessService.CanAssign(Leader, Task(OtherTeam), "u", true, true)?.Kind);
        Assert.Equal(ErrorKind.Forbidden, AccessService.CanAssign(Member, Task(), "u", true, true)?.Kind);
    }

    [Fact]
    public void ChangeStatus_MemberOnlyOwnAssignedTasks_LeaderOwnTeam()
    {
        Assert.True(AccessService.CanChangeStatus(Member, Task(assignee: "me"), "me"));
        Assert.False(AccessService.CanChangeStatus(Member, Task(assignee: "other"), "me"));
        Assert.True(AccessService.CanChangeStatus(Leader, Task(MyTeam, "x"), "me"));
        Assert.False(AccessService.CanChangeStatus(Leader, Task(OtherTeam, "x"), "me"));
        Assert.True(AccessService.CanChangeStatus(Pm, Task(), "me"));
        Assert.True(AccessService.CanOverrideStatus(Pm));
        Assert.True(AccessService.CanOverrideStatus(Admin));
        Assert.False(AccessService.CanOverrideStatus(Leader));
    }

    [Fact]
    public void SystemRoleCapsMembership_PlainMemberNeverManages()
    {
        // A Member-role user is never flagged PM or leader by GetProjectContextAsync, so membership alone grants no management.
        Assert.False(Member.CanManage);
        Assert.False(Member.IsTeamLeaderOf(MyTeam));
        Assert.True(Member.CanSee);
    }
}
