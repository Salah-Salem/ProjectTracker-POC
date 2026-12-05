using System;
using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace ProjectTracker.Infrastructure.Persistence.Migrations;

/// <inheritdoc />
public partial class _20261203011205_AddTasks : Migration
{
    /// <inheritdoc />
    protected override void Up(MigrationBuilder migrationBuilder)
    {
        migrationBuilder.CreateTable(
            name: "Tasks",
            columns: table => new
            {
                Id = table.Column<int>(type: "INTEGER", nullable: false)
                    .Annotation("Sqlite:Autoincrement", true),
                ProjectId = table.Column<int>(type: "INTEGER", nullable: false),
                TeamId = table.Column<int>(type: "INTEGER", nullable: true),
                Number = table.Column<int>(type: "INTEGER", nullable: false),
                Key = table.Column<string>(type: "TEXT", maxLength: 22, nullable: false),
                Title = table.Column<string>(type: "TEXT", maxLength: 200, nullable: false),
                Description = table.Column<string>(type: "TEXT", maxLength: 10000, nullable: true),
                Status = table.Column<int>(type: "INTEGER", nullable: false),
                Priority = table.Column<int>(type: "INTEGER", nullable: false),
                AssigneeId = table.Column<string>(type: "TEXT", nullable: true),
                ReporterId = table.Column<string>(type: "TEXT", nullable: false),
                StartDate = table.Column<DateOnly>(type: "TEXT", nullable: true),
                DueDate = table.Column<DateOnly>(type: "TEXT", nullable: true),
                EstimatedMinutes = table.Column<int>(type: "INTEGER", nullable: true),
                Labels = table.Column<string>(type: "TEXT", nullable: false),
                AllowSelfAssignment = table.Column<bool>(type: "INTEGER", nullable: false),
                ResolvedAt = table.Column<DateTime>(type: "TEXT", nullable: true),
                IsArchived = table.Column<bool>(type: "INTEGER", nullable: false),
                CreatedAt = table.Column<DateTime>(type: "TEXT", nullable: false),
                UpdatedAt = table.Column<DateTime>(type: "TEXT", nullable: false),
                Version = table.Column<int>(type: "INTEGER", nullable: false)
            },
            constraints: table =>
            {
                table.PrimaryKey("PK_Tasks", x => x.Id);
                table.ForeignKey(
                    name: "FK_Tasks_AspNetUsers_AssigneeId",
                    column: x => x.AssigneeId,
                    principalTable: "AspNetUsers",
                    principalColumn: "Id",
                    onDelete: ReferentialAction.Restrict);
                table.ForeignKey(
                    name: "FK_Tasks_AspNetUsers_ReporterId",
                    column: x => x.ReporterId,
                    principalTable: "AspNetUsers",
                    principalColumn: "Id",
                    onDelete: ReferentialAction.Restrict);
                table.ForeignKey(
                    name: "FK_Tasks_Projects_ProjectId",
                    column: x => x.ProjectId,
                    principalTable: "Projects",
                    principalColumn: "Id",
                    onDelete: ReferentialAction.Restrict);
                table.ForeignKey(
                    name: "FK_Tasks_Teams_TeamId",
                    column: x => x.TeamId,
                    principalTable: "Teams",
                    principalColumn: "Id",
                    onDelete: ReferentialAction.Restrict);
            });

        migrationBuilder.CreateTable(
            name: "TaskAssignmentHistory",
            columns: table => new
            {
                Id = table.Column<int>(type: "INTEGER", nullable: false)
                    .Annotation("Sqlite:Autoincrement", true),
                TaskId = table.Column<int>(type: "INTEGER", nullable: false),
                OldAssigneeId = table.Column<string>(type: "TEXT", nullable: true),
                NewAssigneeId = table.Column<string>(type: "TEXT", nullable: true),
                ChangedById = table.Column<string>(type: "TEXT", nullable: false),
                ChangedAt = table.Column<DateTime>(type: "TEXT", nullable: false),
                Kind = table.Column<int>(type: "INTEGER", nullable: false)
            },
            constraints: table =>
            {
                table.PrimaryKey("PK_TaskAssignmentHistory", x => x.Id);
                table.ForeignKey(
                    name: "FK_TaskAssignmentHistory_AspNetUsers_ChangedById",
                    column: x => x.ChangedById,
                    principalTable: "AspNetUsers",
                    principalColumn: "Id",
                    onDelete: ReferentialAction.Restrict);
                table.ForeignKey(
                    name: "FK_TaskAssignmentHistory_AspNetUsers_NewAssigneeId",
                    column: x => x.NewAssigneeId,
                    principalTable: "AspNetUsers",
                    principalColumn: "Id",
                    onDelete: ReferentialAction.Restrict);
                table.ForeignKey(
                    name: "FK_TaskAssignmentHistory_AspNetUsers_OldAssigneeId",
                    column: x => x.OldAssigneeId,
                    principalTable: "AspNetUsers",
                    principalColumn: "Id",
                    onDelete: ReferentialAction.Restrict);
                table.ForeignKey(
                    name: "FK_TaskAssignmentHistory_Tasks_TaskId",
                    column: x => x.TaskId,
                    principalTable: "Tasks",
                    principalColumn: "Id",
                    onDelete: ReferentialAction.Restrict);
            });

        migrationBuilder.CreateTable(
            name: "TaskStatusHistory",
            columns: table => new
            {
                Id = table.Column<int>(type: "INTEGER", nullable: false)
                    .Annotation("Sqlite:Autoincrement", true),
                TaskId = table.Column<int>(type: "INTEGER", nullable: false),
                OldStatus = table.Column<int>(type: "INTEGER", nullable: true),
                NewStatus = table.Column<int>(type: "INTEGER", nullable: false),
                ChangedById = table.Column<string>(type: "TEXT", nullable: false),
                ChangedAt = table.Column<DateTime>(type: "TEXT", nullable: false),
                Note = table.Column<string>(type: "TEXT", maxLength: 500, nullable: true)
            },
            constraints: table =>
            {
                table.PrimaryKey("PK_TaskStatusHistory", x => x.Id);
                table.ForeignKey(
                    name: "FK_TaskStatusHistory_AspNetUsers_ChangedById",
                    column: x => x.ChangedById,
                    principalTable: "AspNetUsers",
                    principalColumn: "Id",
                    onDelete: ReferentialAction.Restrict);
                table.ForeignKey(
                    name: "FK_TaskStatusHistory_Tasks_TaskId",
                    column: x => x.TaskId,
                    principalTable: "Tasks",
                    principalColumn: "Id",
                    onDelete: ReferentialAction.Restrict);
            });

        migrationBuilder.CreateIndex(
            name: "IX_TaskAssignmentHistory_ChangedById",
            table: "TaskAssignmentHistory",
            column: "ChangedById");

        migrationBuilder.CreateIndex(
            name: "IX_TaskAssignmentHistory_NewAssigneeId",
            table: "TaskAssignmentHistory",
            column: "NewAssigneeId");

        migrationBuilder.CreateIndex(
            name: "IX_TaskAssignmentHistory_OldAssigneeId",
            table: "TaskAssignmentHistory",
            column: "OldAssigneeId");

        migrationBuilder.CreateIndex(
            name: "IX_TaskAssignmentHistory_TaskId",
            table: "TaskAssignmentHistory",
            column: "TaskId");

        migrationBuilder.CreateIndex(
            name: "IX_Tasks_AssigneeId",
            table: "Tasks",
            column: "AssigneeId");

        migrationBuilder.CreateIndex(
            name: "IX_Tasks_CreatedAt",
            table: "Tasks",
            column: "CreatedAt");

        migrationBuilder.CreateIndex(
            name: "IX_Tasks_DueDate",
            table: "Tasks",
            column: "DueDate");

        migrationBuilder.CreateIndex(
            name: "IX_Tasks_Key",
            table: "Tasks",
            column: "Key",
            unique: true);

        migrationBuilder.CreateIndex(
            name: "IX_Tasks_ProjectId_Status",
            table: "Tasks",
            columns: new[] { "ProjectId", "Status" });

        migrationBuilder.CreateIndex(
            name: "IX_Tasks_ReporterId",
            table: "Tasks",
            column: "ReporterId");

        migrationBuilder.CreateIndex(
            name: "IX_Tasks_TeamId",
            table: "Tasks",
            column: "TeamId");

        migrationBuilder.CreateIndex(
            name: "IX_TaskStatusHistory_ChangedById",
            table: "TaskStatusHistory",
            column: "ChangedById");

        migrationBuilder.CreateIndex(
            name: "IX_TaskStatusHistory_TaskId",
            table: "TaskStatusHistory",
            column: "TaskId");
    }

    /// <inheritdoc />
    protected override void Down(MigrationBuilder migrationBuilder)
    {
        migrationBuilder.DropTable(
            name: "TaskAssignmentHistory");

        migrationBuilder.DropTable(
            name: "TaskStatusHistory");

        migrationBuilder.DropTable(
            name: "Tasks");
    }
}
