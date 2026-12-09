using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace ProjectTracker.Infrastructure.Persistence.Migrations;

/// <inheritdoc />
public partial class _20261208235121_AddLocalization : Migration
{
    /// <inheritdoc />
    protected override void Up(MigrationBuilder migrationBuilder)
    {
        migrationBuilder.AddColumn<string>(
            name: "Data",
            table: "Notifications",
            type: "TEXT",
            maxLength: 2000,
            nullable: true);

        migrationBuilder.AddColumn<string>(
            name: "Language",
            table: "EmailOutbox",
            type: "TEXT",
            maxLength: 10,
            nullable: false,
            defaultValue: "en");

        migrationBuilder.AddColumn<string>(
            name: "FirstNameAr",
            table: "AspNetUsers",
            type: "TEXT",
            maxLength: 100,
            nullable: true);

        migrationBuilder.AddColumn<string>(
            name: "LastNameAr",
            table: "AspNetUsers",
            type: "TEXT",
            maxLength: 100,
            nullable: true);
    }

    /// <inheritdoc />
    protected override void Down(MigrationBuilder migrationBuilder)
    {
        migrationBuilder.DropColumn(
            name: "Data",
            table: "Notifications");

        migrationBuilder.DropColumn(
            name: "Language",
            table: "EmailOutbox");

        migrationBuilder.DropColumn(
            name: "FirstNameAr",
            table: "AspNetUsers");

        migrationBuilder.DropColumn(
            name: "LastNameAr",
            table: "AspNetUsers");
    }
}
