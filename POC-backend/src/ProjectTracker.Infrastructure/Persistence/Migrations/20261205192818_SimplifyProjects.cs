using System;
using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace ProjectTracker.Infrastructure.Persistence.Migrations;

/// <inheritdoc />
public partial class _20261205192818_SimplifyProjects : Migration
{
    /// <inheritdoc />
    protected override void Up(MigrationBuilder migrationBuilder)
    {
        migrationBuilder.DropColumn(
            name: "Priority",
            table: "Projects");

        migrationBuilder.DropColumn(
            name: "StartDate",
            table: "Projects");

        migrationBuilder.DropColumn(
            name: "TargetEndDate",
            table: "Projects");
    }

    /// <inheritdoc />
    protected override void Down(MigrationBuilder migrationBuilder)
    {
        migrationBuilder.AddColumn<int>(
            name: "Priority",
            table: "Projects",
            type: "INTEGER",
            nullable: false,
            defaultValue: 0);

        migrationBuilder.AddColumn<DateOnly>(
            name: "StartDate",
            table: "Projects",
            type: "TEXT",
            nullable: true);

        migrationBuilder.AddColumn<DateOnly>(
            name: "TargetEndDate",
            table: "Projects",
            type: "TEXT",
            nullable: true);
    }
}
