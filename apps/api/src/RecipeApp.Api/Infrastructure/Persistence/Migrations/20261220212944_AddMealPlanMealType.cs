using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace RecipeApp.Api.Infrastructure.Persistence.Migrations
{
    /// <inheritdoc />
    public partial class AddMealPlanMealType : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropIndex(
                name: "IX_MealPlanRecipeOccurrences_Day_Position",
                table: "MealPlanRecipeOccurrences");

            migrationBuilder.AddColumn<int>(
                name: "MealType",
                table: "MealPlanRecipeOccurrences",
                type: "integer",
                nullable: false,
                defaultValue: 1);

            migrationBuilder.CreateIndex(
                name: "IX_MealPlanRecipeOccurrences_Day_MealType_Position",
                table: "MealPlanRecipeOccurrences",
                columns: new[] { "DayId", "OwnerUserId", "MealType", "Position" },
                unique: true);
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropIndex(
                name: "IX_MealPlanRecipeOccurrences_Day_MealType_Position",
                table: "MealPlanRecipeOccurrences");

            migrationBuilder.DropColumn(
                name: "MealType",
                table: "MealPlanRecipeOccurrences");

            migrationBuilder.CreateIndex(
                name: "IX_MealPlanRecipeOccurrences_Day_Position",
                table: "MealPlanRecipeOccurrences",
                columns: new[] { "DayId", "OwnerUserId", "Position" },
                unique: true);
        }
    }
}
