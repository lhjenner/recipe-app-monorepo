using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace RecipeApp.Api.Infrastructure.Persistence.Migrations
{
    /// <inheritdoc />
    public partial class AddDiaryDatabaseConstraints : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.AddCheckConstraint(
                name: "CK_WeightRecords_Positive",
                table: "WeightRecords",
                sql: "\"WeightKg\" > 0 AND \"WeightKg\" <= 999.999");

            migrationBuilder.AddCheckConstraint(
                name: "CK_DiaryProfiles_DisplayName_NotBlank",
                table: "DiaryProfiles",
                sql: "\"DisplayName\" ~ '[^[:space:]]'");

            migrationBuilder.AddCheckConstraint(
                name: "CK_DiaryEntries_DisplayDescription_NotBlank",
                table: "DiaryEntries",
                sql: "\"DisplayDescription\" ~ '[^[:space:]]'");

            migrationBuilder.AddCheckConstraint(
                name: "CK_DiaryEntries_SourceConsistency",
                table: "DiaryEntries",
                sql: "(\"Kind\" = 0 AND \"IngredientId\" IS NOT NULL AND \"RecipeId\" IS NULL) OR (\"Kind\" = 1 AND \"RecipeId\" IS NOT NULL AND \"IngredientId\" IS NULL) OR (\"Kind\" = 2 AND \"IngredientId\" IS NULL AND \"RecipeId\" IS NULL)");
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropCheckConstraint(
                name: "CK_WeightRecords_Positive",
                table: "WeightRecords");

            migrationBuilder.DropCheckConstraint(
                name: "CK_DiaryProfiles_DisplayName_NotBlank",
                table: "DiaryProfiles");

            migrationBuilder.DropCheckConstraint(
                name: "CK_DiaryEntries_DisplayDescription_NotBlank",
                table: "DiaryEntries");

            migrationBuilder.DropCheckConstraint(
                name: "CK_DiaryEntries_SourceConsistency",
                table: "DiaryEntries");
        }
    }
}
