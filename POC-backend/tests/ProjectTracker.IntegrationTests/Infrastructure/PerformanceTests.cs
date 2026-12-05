using System.Diagnostics;
using System.Net;
using Xunit.Abstractions;

namespace ProjectTracker.IntegrationTests.Infrastructure;

/// <summary>
/// SC-004/SC-005: with 50 projects, 10,000 tasks and 10,000 time logs, list pages answer in under
/// 1 s and every dashboard endpoint in under 2 s. Data is seeded straight into the database.
/// Run alone with: dotnet test --filter Category=Performance
/// </summary>
[Trait("Category", "Performance")]
public class PerformanceTests(PerformanceTests.SeededFactory factory, ITestOutputHelper output) : IClassFixture<PerformanceTests.SeededFactory>
{
    private static readonly TimeSpan ListBudget = TimeSpan.FromSeconds(1);
    private static readonly TimeSpan DashboardBudget = TimeSpan.FromSeconds(2);

    public sealed class SeededFactory : TrackerFactory, IAsyncLifetime
    {
        public const int Projects = 50;
        public const int TasksPerProject = 200;

        public AppUser Pm { get; private set; } = null!;
        public AppUser Member { get; private set; } = null!;
        public int FirstProjectId { get; private set; }

        public async Task InitializeAsync()
        {
            Pm = await this.CreateUserAsync(SystemRole.ProjectManager);
            Member = await this.CreateUserAsync(SystemRole.Member);
            var rng = new Random(42);
            var today = DateOnly.FromDateTime(DateTime.UtcNow);
            var statuses = Enum.GetValues<WorkTaskStatus>();
            var priorities = Enum.GetValues<Priority>();

            await this.WithDbAsync(async db =>
            {
                db.ChangeTracker.AutoDetectChangesEnabled = false;
                var projects = Enumerable.Range(1, Projects).Select(i => new Project
                {
                    Key = $"PERF{i}", Name = $"Perf {i}", ProjectManagerId = Pm.Id, CreatedById = Pm.Id,
                    Status = ProjectStatus.Active, NextTaskNumber = TasksPerProject + 1,
                }).ToList();
                db.Projects.AddRange(projects);
                await db.SaveChangesAsync();
                FirstProjectId = projects[0].Id;

                foreach (var p in projects)
                {
                    db.ProjectMembers.Add(new ProjectMember { ProjectId = p.Id, UserId = Pm.Id, AddedById = Pm.Id });
                    db.ProjectMembers.Add(new ProjectMember { ProjectId = p.Id, UserId = Member.Id, AddedById = Pm.Id });
                    for (var n = 1; n <= TasksPerProject; n++)
                    {
                        var status = statuses[rng.Next(statuses.Length)];
                        db.Tasks.Add(new WorkTask
                        {
                            ProjectId = p.Id, Number = n, Key = $"{p.Key}-{n}", Title = $"Task {n} of {p.Key}",
                            ReporterId = Pm.Id, AssigneeId = rng.Next(3) == 0 ? Member.Id : null,
                            Status = status, Priority = priorities[rng.Next(priorities.Length)],
                            DueDate = today.AddDays(rng.Next(-20, 40)), EstimatedMinutes = rng.Next(30, 600),
                            CreatedAt = DateTime.UtcNow.AddDays(-rng.Next(0, 60)),
                            ResolvedAt = status is WorkTaskStatus.Resolved or WorkTaskStatus.Closed ? DateTime.UtcNow.AddDays(-rng.Next(0, 20)) : null,
                        });
                    }
                }
                await db.SaveChangesAsync();

                var taskIds = db.Tasks.Select(t => t.Id).ToList();
                foreach (var taskId in taskIds)
                {
                    db.TimeLogs.Add(new TimeLog
                    {
                        TaskId = taskId, UserId = Member.Id, WorkDate = today.AddDays(-rng.Next(0, 30)), DurationMinutes = rng.Next(15, 240),
                    });
                }
                for (var i = 0; i < 2000; i++)
                {
                    db.Notifications.Add(new Notification
                    {
                        RecipientId = Member.Id, Type = NotificationType.TaskAssigned, Title = $"N{i}", Message = "Seeded",
                        RelatedEntityType = "Task", RelatedEntityId = taskIds[i], CreatedAt = DateTime.UtcNow.AddMinutes(-i),
                    });
                }
                await db.SaveChangesAsync();
            });
        }

        Task IAsyncLifetime.DisposeAsync() => Task.CompletedTask;
    }

    private async Task<TimeSpan> TimeAsync(HttpClient client, string url)
    {
        await client.GetAsync(url).ShouldBe(HttpStatusCode.OK); // warm-up (JIT, query compilation)
        var sw = Stopwatch.StartNew();
        await client.GetAsync(url).ShouldBe(HttpStatusCode.OK);
        sw.Stop();
        output.WriteLine($"{url}: {sw.ElapsedMilliseconds} ms");
        return sw.Elapsed;
    }

    [Fact]
    public async Task ListPages_AnswerUnderOneSecond()
    {
        var pm = await factory.LoginAsync(factory.Pm.Email!);
        var member = await factory.LoginAsync(factory.Member.Email!);

        Assert.InRange(await TimeAsync(pm, $"/api/projects/{factory.FirstProjectId}/tasks?pageSize=50&sort=-priority&search=Task"), TimeSpan.Zero, ListBudget);
        Assert.InRange(await TimeAsync(pm, $"/api/projects/{factory.FirstProjectId}/tasks?status=New&status=InProgress&assigneeId=none"), TimeSpan.Zero, ListBudget);
        Assert.InRange(await TimeAsync(member, "/api/tasks/mine?pageSize=100"), TimeSpan.Zero, ListBudget);
        Assert.InRange(await TimeAsync(member, "/api/notifications?pageSize=50"), TimeSpan.Zero, ListBudget);
        Assert.InRange(await TimeAsync(member, "/api/time-logs?pageSize=100"), TimeSpan.Zero, ListBudget);
        Assert.InRange(await TimeAsync(pm, $"/api/time-logs?projectId={factory.FirstProjectId}&pageSize=100"), TimeSpan.Zero, ListBudget);
    }

    [Theory]
    [InlineData("summary")]
    [InlineData("projects-by-status")]
    [InlineData("tasks-by-status")]
    [InlineData("tasks-by-priority")]
    [InlineData("tasks-over-time")]
    [InlineData("workload")]
    [InlineData("effort")]
    [InlineData("overdue-by-project")]
    [InlineData("time-summary")]
    public async Task DashboardEndpoints_AnswerUnderTwoSeconds(string endpoint)
    {
        var admin = await factory.AdminClientAsync();
        var pm = await factory.LoginAsync(factory.Pm.Email!);
        Assert.InRange(await TimeAsync(admin, $"/api/dashboard/{endpoint}"), TimeSpan.Zero, DashboardBudget);
        Assert.InRange(await TimeAsync(pm, $"/api/dashboard/{endpoint}"), TimeSpan.Zero, DashboardBudget);
    }
}
