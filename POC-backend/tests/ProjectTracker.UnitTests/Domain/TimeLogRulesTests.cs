
namespace ProjectTracker.UnitTests.Domain;

/// <summary>data-model.md TimeLog rules (FR-026, FR-028).</summary>
public class TimeLogRulesTests
{
    private static readonly DateOnly Today = new(2026, 3, 10);

    [Theory]
    [InlineData(0)]
    [InlineData(-5)]
    [InlineData(1441)]
    public void Duration_OutOfRange_NamesField(int minutes)
    {
        var error = TimeLogRules.Validate(Today, minutes, ownerToday: Today);
        Assert.Equal(ErrorKind.Validation, error?.Kind);
        Assert.Contains("durationMinutes", error!.Fields!.Keys);
    }

    [Theory]
    [InlineData(1)]
    [InlineData(90)]
    [InlineData(1440)]
    public void Duration_InRange_Ok(int minutes) => Assert.Null(TimeLogRules.Validate(Today, minutes, Today));

    [Fact]
    public void FutureWorkDate_Refused_TodayAndPastOk()
    {
        var error = TimeLogRules.Validate(Today.AddDays(1), 30, Today);
        Assert.Contains("workDate", error!.Fields!.Keys);
        Assert.Null(TimeLogRules.Validate(Today, 30, Today));
        Assert.Null(TimeLogRules.Validate(Today.AddDays(-30), 30, Today));
    }

    [Fact]
    public void Today_IsTheUtcCalendarDate()
    {
        Assert.Equal(new DateOnly(2026, 3, 10), TimeLogRules.Today(new DateTime(2026, 3, 10, 23, 59, 0, DateTimeKind.Utc)));
        Assert.Equal(new DateOnly(2026, 3, 11), TimeLogRules.Today(new DateTime(2026, 3, 11, 0, 0, 0, DateTimeKind.Utc)));
    }

    [Fact]
    public void CorrectionWindow_SevenDaysForOwner_AdminAnyTime()
    {
        var created = new DateTime(2026, 3, 1, 12, 0, 0, DateTimeKind.Utc);
        var log = new TimeLog { TaskId = 1, UserId = "owner", WorkDate = Today, DurationMinutes = 10, CreatedAt = created };

        Assert.True(TimeLogRules.CanModify(log, "owner", isAdmin: false, created.AddDays(7)));
        Assert.False(TimeLogRules.CanModify(log, "owner", isAdmin: false, created.AddDays(7).AddMinutes(1)));
        Assert.False(TimeLogRules.CanModify(log, "someone", isAdmin: false, created.AddMinutes(1)));
        Assert.True(TimeLogRules.CanModify(log, "admin", isAdmin: true, created.AddDays(400)));
    }
}
