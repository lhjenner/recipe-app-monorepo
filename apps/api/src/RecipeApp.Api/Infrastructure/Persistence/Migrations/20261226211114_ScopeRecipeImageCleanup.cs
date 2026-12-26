using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace RecipeApp.Api.Infrastructure.Persistence.Migrations
{
    /// <inheritdoc />
    public partial class ScopeRecipeImageCleanup : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropIndex(
                name: "IX_RecipeImageCleanupRecords_ObjectKey",
                table: "RecipeImageCleanupRecords");

            migrationBuilder.AddColumn<string>(
                name: "StorageScope",
                table: "RecipeImageCleanupRecords",
                type: "character varying(1024)",
                maxLength: 1024,
                nullable: true);

            migrationBuilder.CreateIndex(
                name: "IX_RecipeImageCleanupRecords_StorageScope_ObjectKey",
                table: "RecipeImageCleanupRecords",
                columns: new[] { "StorageScope", "ObjectKey" },
                unique: true);
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropIndex(
                name: "IX_RecipeImageCleanupRecords_StorageScope_ObjectKey",
                table: "RecipeImageCleanupRecords");

            migrationBuilder.DropColumn(
                name: "StorageScope",
                table: "RecipeImageCleanupRecords");

            migrationBuilder.CreateIndex(
                name: "IX_RecipeImageCleanupRecords_ObjectKey",
                table: "RecipeImageCleanupRecords",
                column: "ObjectKey",
                unique: true);
        }
    }
}
