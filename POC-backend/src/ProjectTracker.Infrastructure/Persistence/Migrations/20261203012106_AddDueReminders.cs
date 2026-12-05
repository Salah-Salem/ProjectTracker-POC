using System;
using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace ProjectTracker.Infrastructure.Persistence.Migrations;

/// <inheritdoc />
public partial class _20261203012106_AddDueReminders : Migration
{
    /// <inheritdoc />
    protected override void Up(MigrationBuilder migrationBuilder)
    {
        migrationBuilder.CreateTable(
            name: "DueReminders",
            columns: table => new
            {
                TaskId = table.Column<int>(type: "INTEGER", nullable: false),
                ReminderDate = table.Column<DateOnly>(type: "TEXT", nullable: false)
            },
            constraints: table =>
            {
                table.PrimaryKey("PK_DueReminders", x => new { x.TaskId, x.ReminderDate });
                table.ForeignKey(
                    name: "FK_DueReminders_Tasks_TaskId",
                    column: x => x.TaskId,
                    principalTable: "Tasks",
                    principalColumn: "Id",
                    onDelete: ReferentialAction.Restrict);
            });
    }

    /// <inheritdoc />
    protected override void Down(MigrationBuilder migrationBuilder)
    {
        migrationBuilder.DropTable(
            name: "DueReminders");
    }
}
