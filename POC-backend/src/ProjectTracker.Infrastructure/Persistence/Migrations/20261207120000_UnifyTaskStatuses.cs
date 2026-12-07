using Microsoft.EntityFrameworkCore.Infrastructure;
using Microsoft.EntityFrameworkCore.Migrations;
using ProjectTracker.Infrastructure.Persistence.Context;

#nullable disable

namespace ProjectTracker.Infrastructure.Persistence.Migrations;

/// <summary>
/// Data-only migration for the 5-status workflow (New, ToDo, Active, Resolved, Closed). Statuses are stored as numbers;
/// InProgress (2) is now Active and keeps its number, and the removed InReview (3), Blocked (4) and Reopened (7) all
/// become Active (2), in tasks and in their status history. The schema does not change, so there is no model snapshot
/// change. Down cannot tell which Active tasks were once InReview/Blocked/Reopened, so it leaves them Active.
/// </summary>
[DbContext(typeof(AppDbContext))]
[Migration("20261207120000_UnifyTaskStatuses")]
public partial class _20261207120000_UnifyTaskStatuses : Migration
{
    private const string Removed = "3, 4, 7"; // InReview, Blocked, Reopened
    private const int Active = 2;

    /// <inheritdoc />
    protected override void Up(MigrationBuilder migrationBuilder)
    {
        migrationBuilder.Sql($"UPDATE \"Tasks\" SET \"Status\" = {Active} WHERE \"Status\" IN ({Removed});");
        migrationBuilder.Sql($"UPDATE \"TaskStatusHistory\" SET \"NewStatus\" = {Active} WHERE \"NewStatus\" IN ({Removed});");
        migrationBuilder.Sql($"UPDATE \"TaskStatusHistory\" SET \"OldStatus\" = {Active} WHERE \"OldStatus\" IN ({Removed});");
        // A history row that now reads Active → Active (e.g. InProgress → InReview) carries no change any more.
        migrationBuilder.Sql("DELETE FROM \"TaskStatusHistory\" WHERE \"OldStatus\" IS NOT NULL AND \"OldStatus\" = \"NewStatus\";");
    }

    /// <inheritdoc />
    protected override void Down(MigrationBuilder migrationBuilder)
    {
        // Irreversible data mapping: nothing to undo; Active (2) is still a valid value of the old enum (InProgress).
    }
}
