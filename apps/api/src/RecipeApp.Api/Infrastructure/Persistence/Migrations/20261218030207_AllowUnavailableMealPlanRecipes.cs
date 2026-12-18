using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace RecipeApp.Api.Infrastructure.Persistence.Migrations
{
    /// <inheritdoc />
    public partial class AllowUnavailableMealPlanRecipes : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropForeignKey(
                name: "FK_MealPlanRecipeOccurrences_Recipes_RecipeId_OwnerUserId",
                table: "MealPlanRecipeOccurrences");

            migrationBuilder.DropIndex(
                name: "IX_MealPlanRecipeOccurrences_RecipeId_OwnerUserId",
                table: "MealPlanRecipeOccurrences");
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.CreateIndex(
                name: "IX_MealPlanRecipeOccurrences_RecipeId_OwnerUserId",
                table: "MealPlanRecipeOccurrences",
                columns: new[] { "RecipeId", "OwnerUserId" });

            migrationBuilder.AddForeignKey(
                name: "FK_MealPlanRecipeOccurrences_Recipes_RecipeId_OwnerUserId",
                table: "MealPlanRecipeOccurrences",
                columns: new[] { "RecipeId", "OwnerUserId" },
                principalTable: "Recipes",
                principalColumns: new[] { "Id", "OwnerUserId" },
                onDelete: ReferentialAction.Restrict);
        }
    }
}
