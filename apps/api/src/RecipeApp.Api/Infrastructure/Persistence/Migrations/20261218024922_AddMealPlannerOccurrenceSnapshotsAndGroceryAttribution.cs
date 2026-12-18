using System;
using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace RecipeApp.Api.Infrastructure.Persistence.Migrations
{
    /// <inheritdoc />
    public partial class AddMealPlannerOccurrenceSnapshotsAndGroceryAttribution : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.AddColumn<string>(
                name: "LastKnownRecipeName",
                table: "MealPlanRecipeOccurrences",
                type: "text",
                nullable: false,
                defaultValue: "Unavailable recipe");

            migrationBuilder.AddColumn<Guid>(
                name: "MealPlanRecipeOccurrenceId",
                table: "GroceryRecipeAdditions",
                type: "uuid",
                nullable: true);

            migrationBuilder.CreateIndex(
                name: "IX_GroceryRecipeAdditions_Owner_PlannerOccurrence",
                table: "GroceryRecipeAdditions",
                columns: new[] { "OwnerUserId", "MealPlanRecipeOccurrenceId" },
                filter: "\"MealPlanRecipeOccurrenceId\" IS NOT NULL");
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropIndex(
                name: "IX_GroceryRecipeAdditions_Owner_PlannerOccurrence",
                table: "GroceryRecipeAdditions");

            migrationBuilder.DropColumn(
                name: "LastKnownRecipeName",
                table: "MealPlanRecipeOccurrences");

            migrationBuilder.DropColumn(
                name: "MealPlanRecipeOccurrenceId",
                table: "GroceryRecipeAdditions");
        }
    }
}
