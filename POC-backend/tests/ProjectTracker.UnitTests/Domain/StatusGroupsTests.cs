using static ProjectTracker.Domain.Enums.WorkTaskStatus;

namespace ProjectTracker.UnitTests.Domain;

/// <summary>Spec US8 scenario 6: New = New + ToDo; Active = InProgress + InReview + Blocked (+ Reopened); Resolved; Closed.</summary>
public class StatusGroupsTests
{
    [Theory]
    [InlineData(New, StatusGroup.New)]
    [InlineData(ToDo, StatusGroup.New)]
    [InlineData(InProgress, StatusGroup.Active)]
    [InlineData(InReview, StatusGroup.Active)]
    [InlineData(Blocked, StatusGroup.Active)]
    [InlineData(Reopened, StatusGroup.Active)]
    [InlineData(Resolved, StatusGroup.Resolved)]
    [InlineData(Closed, StatusGroup.Closed)]
    public void EachStatus_MapsToItsGroup(WorkTaskStatus status, StatusGroup group) => Assert.Equal(group, StatusGroups.Of(status));

    [Fact]
    public void EveryStatus_BelongsToExactlyOneGroup_AndGroupListsAgree()
    {
        foreach (var status in Enum.GetValues<WorkTaskStatus>())
        {
            var inNew = StatusGroups.NewStatuses.Contains(status);
            var inActive = StatusGroups.ActiveStatuses.Contains(status);
            var group = StatusGroups.Of(status);
            Assert.Equal(group == StatusGroup.New, inNew);
            Assert.Equal(group == StatusGroup.Active, inActive);
        }
    }

    [Fact]
    public void Blocked_IsActive_AndReportedSeparately() =>
        Assert.True(StatusGroups.ActiveStatuses.Contains(Blocked) && StatusGroups.Of(Blocked) == StatusGroup.Active);
}
