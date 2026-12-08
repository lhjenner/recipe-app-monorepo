using System;
using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace RecipeApp.Api.Infrastructure.Persistence.Migrations
{
    /// <inheritdoc />
    public partial class AddDiarySavedMeals : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.CreateTable(
                name: "SavedMeals",
                columns: table => new
                {
                    Id = table.Column<Guid>(type: "uuid", nullable: false),
                    OwnerUserId = table.Column<Guid>(type: "uuid", nullable: false),
                    Name = table.Column<string>(type: "character varying(200)", maxLength: 200, nullable: false),
                    NormalizedName = table.Column<string>(type: "character varying(200)", maxLength: 200, nullable: false),
                    CreatedAtUtc = table.Column<DateTime>(type: "timestamp with time zone", nullable: false),
                    UpdatedAtUtc = table.Column<DateTime>(type: "timestamp with time zone", nullable: false),
                    xmin = table.Column<uint>(type: "xid", rowVersion: true, nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_SavedMeals", x => x.Id);
                    table.UniqueConstraint("AK_SavedMeals_Id_OwnerUserId", x => new { x.Id, x.OwnerUserId });
                    table.ForeignKey(
                        name: "FK_SavedMeals_Users_OwnerUserId",
                        column: x => x.OwnerUserId,
                        principalTable: "Users",
                        principalColumn: "Id",
                        onDelete: ReferentialAction.Cascade);
                });

            migrationBuilder.CreateTable(
                name: "SavedMealItems",
                columns: table => new
                {
                    Id = table.Column<Guid>(type: "uuid", nullable: false),
                    OwnerUserId = table.Column<Guid>(type: "uuid", nullable: false),
                    SavedMealId = table.Column<Guid>(type: "uuid", nullable: false),
                    Position = table.Column<int>(type: "integer", nullable: false),
                    Kind = table.Column<int>(type: "integer", nullable: false),
                    IngredientId = table.Column<Guid>(type: "uuid", nullable: true),
                    RecipeId = table.Column<Guid>(type: "uuid", nullable: true),
                    DisplayDescription = table.Column<string>(type: "character varying(200)", maxLength: 200, nullable: false),
                    RequestedAmountJson = table.Column<string>(type: "text", nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_SavedMealItems", x => x.Id);
                    table.CheckConstraint("CK_SavedMealItems_SourceConsistency", "(\"Kind\" = 0 AND \"IngredientId\" IS NOT NULL AND \"RecipeId\" IS NULL) OR (\"Kind\" = 1 AND \"RecipeId\" IS NOT NULL AND \"IngredientId\" IS NULL) OR (\"Kind\" = 2 AND \"IngredientId\" IS NULL AND \"RecipeId\" IS NULL)");
                    table.ForeignKey(
                        name: "FK_SavedMealItems_Ingredients_IngredientId_OwnerUserId",
                        columns: x => new { x.IngredientId, x.OwnerUserId },
                        principalTable: "Ingredients",
                        principalColumns: new[] { "Id", "OwnerUserId" },
                        onDelete: ReferentialAction.Restrict);
                    table.ForeignKey(
                        name: "FK_SavedMealItems_Recipes_RecipeId_OwnerUserId",
                        columns: x => new { x.RecipeId, x.OwnerUserId },
                        principalTable: "Recipes",
                        principalColumns: new[] { "Id", "OwnerUserId" },
                        onDelete: ReferentialAction.Restrict);
                    table.ForeignKey(
                        name: "FK_SavedMealItems_SavedMeals_SavedMealId_OwnerUserId",
                        columns: x => new { x.SavedMealId, x.OwnerUserId },
                        principalTable: "SavedMeals",
                        principalColumns: new[] { "Id", "OwnerUserId" },
                        onDelete: ReferentialAction.Cascade);
                });

            migrationBuilder.CreateIndex(
                name: "IX_SavedMealItems_IngredientId_OwnerUserId",
                table: "SavedMealItems",
                columns: new[] { "IngredientId", "OwnerUserId" });

            migrationBuilder.CreateIndex(
                name: "IX_SavedMealItems_RecipeId_OwnerUserId",
                table: "SavedMealItems",
                columns: new[] { "RecipeId", "OwnerUserId" });

            migrationBuilder.CreateIndex(
                name: "IX_SavedMealItems_SavedMealId_OwnerUserId_Position",
                table: "SavedMealItems",
                columns: new[] { "SavedMealId", "OwnerUserId", "Position" },
                unique: true);

            migrationBuilder.CreateIndex(
                name: "IX_SavedMeals_OwnerUserId_NormalizedName",
                table: "SavedMeals",
                columns: new[] { "OwnerUserId", "NormalizedName" },
                unique: true);
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropTable(
                name: "SavedMealItems");

            migrationBuilder.DropTable(
                name: "SavedMeals");
        }
    }
}
