using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace RecipeApp.Api.Infrastructure.Persistence.Migrations
{
    /// <inheritdoc />
    public partial class AddIngredientServingMetadata : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.AddColumn<decimal>(
                name: "CountPerServing",
                table: "Ingredients",
                type: "numeric(9,3)",
                precision: 9,
                scale: 3,
                nullable: true);

            migrationBuilder.AddColumn<string>(
                name: "CountUnit",
                table: "Ingredients",
                type: "character varying(50)",
                maxLength: 50,
                nullable: true);

            migrationBuilder.AddColumn<decimal>(
                name: "GramsPerMl",
                table: "Ingredients",
                type: "numeric(9,3)",
                precision: 9,
                scale: 3,
                nullable: true);

            migrationBuilder.AddColumn<bool>(
                name: "IsAveragePortion",
                table: "Ingredients",
                type: "boolean",
                nullable: false,
                defaultValue: false);

            migrationBuilder.AddColumn<decimal>(
                name: "RecommendedServingGrams",
                table: "Ingredients",
                type: "numeric(9,3)",
                precision: 9,
                scale: 3,
                nullable: true);

            migrationBuilder.AddColumn<string>(
                name: "RecommendedServingLabel",
                table: "Ingredients",
                type: "character varying(200)",
                maxLength: 200,
                nullable: true);

            migrationBuilder.AddColumn<string>(
                name: "ServingSource",
                table: "Ingredients",
                type: "character varying(1000)",
                maxLength: 1000,
                nullable: true);

            migrationBuilder.AddCheckConstraint(
                name: "CK_Ingredients_AverageRequiresServing",
                table: "Ingredients",
                sql: "\"IsAveragePortion\" = FALSE OR \"RecommendedServingGrams\" IS NOT NULL");

            migrationBuilder.AddCheckConstraint(
                name: "CK_Ingredients_CountPair",
                table: "Ingredients",
                sql: "(\"CountPerServing\" IS NULL) = (\"CountUnit\" IS NULL)");

            migrationBuilder.AddCheckConstraint(
                name: "CK_Ingredients_CountPerServingPositive",
                table: "Ingredients",
                sql: "\"CountPerServing\" IS NULL OR (\"CountPerServing\" > 0 AND \"CountPerServing\" <= 100000)");

            migrationBuilder.AddCheckConstraint(
                name: "CK_Ingredients_CountRequiresServing",
                table: "Ingredients",
                sql: "\"CountPerServing\" IS NULL OR \"RecommendedServingGrams\" IS NOT NULL");

            migrationBuilder.AddCheckConstraint(
                name: "CK_Ingredients_GramsPerMlPositive",
                table: "Ingredients",
                sql: "\"GramsPerMl\" IS NULL OR (\"GramsPerMl\" > 0 AND \"GramsPerMl\" <= 100)");

            migrationBuilder.AddCheckConstraint(
                name: "CK_Ingredients_RecommendedServingPositive",
                table: "Ingredients",
                sql: "\"RecommendedServingGrams\" IS NULL OR (\"RecommendedServingGrams\" > 0 AND \"RecommendedServingGrams\" <= 100000)");
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropCheckConstraint(
                name: "CK_Ingredients_AverageRequiresServing",
                table: "Ingredients");

            migrationBuilder.DropCheckConstraint(
                name: "CK_Ingredients_CountPair",
                table: "Ingredients");

            migrationBuilder.DropCheckConstraint(
                name: "CK_Ingredients_CountPerServingPositive",
                table: "Ingredients");

            migrationBuilder.DropCheckConstraint(
                name: "CK_Ingredients_CountRequiresServing",
                table: "Ingredients");

            migrationBuilder.DropCheckConstraint(
                name: "CK_Ingredients_GramsPerMlPositive",
                table: "Ingredients");

            migrationBuilder.DropCheckConstraint(
                name: "CK_Ingredients_RecommendedServingPositive",
                table: "Ingredients");

            migrationBuilder.DropColumn(
                name: "CountPerServing",
                table: "Ingredients");

            migrationBuilder.DropColumn(
                name: "CountUnit",
                table: "Ingredients");

            migrationBuilder.DropColumn(
                name: "GramsPerMl",
                table: "Ingredients");

            migrationBuilder.DropColumn(
                name: "IsAveragePortion",
                table: "Ingredients");

            migrationBuilder.DropColumn(
                name: "RecommendedServingGrams",
                table: "Ingredients");

            migrationBuilder.DropColumn(
                name: "RecommendedServingLabel",
                table: "Ingredients");

            migrationBuilder.DropColumn(
                name: "ServingSource",
                table: "Ingredients");
        }
    }
}
