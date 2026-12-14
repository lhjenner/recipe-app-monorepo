using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace RecipeApp.Api.Infrastructure.Persistence.Migrations
{
    /// <inheritdoc />
    public partial class AddIngredientServingVolume : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropCheckConstraint(
                name: "CK_Ingredients_AverageRequiresServing",
                table: "Ingredients");

            migrationBuilder.DropCheckConstraint(
                name: "CK_Ingredients_CountRequiresServing",
                table: "Ingredients");

            migrationBuilder.AddColumn<decimal>(
                name: "RecommendedServingMl",
                table: "Ingredients",
                type: "numeric(9,3)",
                precision: 9,
                scale: 3,
                nullable: true);

            migrationBuilder.AddCheckConstraint(
                name: "CK_Ingredients_AverageRequiresServing",
                table: "Ingredients",
                sql: "\"IsAveragePortion\" = FALSE OR \"RecommendedServingGrams\" IS NOT NULL OR \"RecommendedServingMl\" IS NOT NULL");

            migrationBuilder.AddCheckConstraint(
                name: "CK_Ingredients_CountRequiresServing",
                table: "Ingredients",
                sql: "\"CountPerServing\" IS NULL OR \"RecommendedServingGrams\" IS NOT NULL OR \"RecommendedServingMl\" IS NOT NULL");

            migrationBuilder.AddCheckConstraint(
                name: "CK_Ingredients_RecommendedServingMlPositive",
                table: "Ingredients",
                sql: "\"RecommendedServingMl\" IS NULL OR (\"RecommendedServingMl\" > 0 AND \"RecommendedServingMl\" <= 100000)");

            migrationBuilder.AddCheckConstraint(
                name: "CK_Ingredients_ServingUnitExclusive",
                table: "Ingredients",
                sql: "\"RecommendedServingGrams\" IS NULL OR \"RecommendedServingMl\" IS NULL");
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropCheckConstraint(
                name: "CK_Ingredients_AverageRequiresServing",
                table: "Ingredients");

            migrationBuilder.DropCheckConstraint(
                name: "CK_Ingredients_CountRequiresServing",
                table: "Ingredients");

            migrationBuilder.DropCheckConstraint(
                name: "CK_Ingredients_RecommendedServingMlPositive",
                table: "Ingredients");

            migrationBuilder.DropCheckConstraint(
                name: "CK_Ingredients_ServingUnitExclusive",
                table: "Ingredients");

            migrationBuilder.DropColumn(
                name: "RecommendedServingMl",
                table: "Ingredients");

            migrationBuilder.AddCheckConstraint(
                name: "CK_Ingredients_AverageRequiresServing",
                table: "Ingredients",
                sql: "\"IsAveragePortion\" = FALSE OR \"RecommendedServingGrams\" IS NOT NULL");

            migrationBuilder.AddCheckConstraint(
                name: "CK_Ingredients_CountRequiresServing",
                table: "Ingredients",
                sql: "\"CountPerServing\" IS NULL OR \"RecommendedServingGrams\" IS NOT NULL");
        }
    }
}
