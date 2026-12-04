using System;
using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace RecipeApp.Api.Infrastructure.Persistence.Migrations
{
    /// <inheritdoc />
    public partial class AddRecipeNutritionSettings : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.AddUniqueConstraint(
                name: "AK_RecipeStepItems_Id_OwnerUserId",
                table: "RecipeStepItems",
                columns: new[] { "Id", "OwnerUserId" });

            migrationBuilder.CreateTable(
                name: "RecipeNutritionResolutions",
                columns: table => new
                {
                    Id = table.Column<Guid>(type: "uuid", nullable: false),
                    RecipeId = table.Column<Guid>(type: "uuid", nullable: false),
                    RecipeStepItemId = table.Column<Guid>(type: "uuid", nullable: false),
                    OwnerUserId = table.Column<Guid>(type: "uuid", nullable: false),
                    QuantityText = table.Column<string>(type: "character varying(100)", maxLength: 100, nullable: true),
                    UnitText = table.Column<string>(type: "character varying(100)", maxLength: 100, nullable: true),
                    Grams = table.Column<decimal>(type: "numeric(12,3)", precision: 12, scale: 3, nullable: true),
                    IsIncluded = table.Column<bool>(type: "boolean", nullable: true),
                    Reason = table.Column<string>(type: "character varying(500)", maxLength: 500, nullable: true),
                    SourceFingerprint = table.Column<string>(type: "character varying(64)", maxLength: 64, nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_RecipeNutritionResolutions", x => x.Id);
                    table.CheckConstraint("CK_RecipeNutritionResolutions_GramsPositive", "\"Grams\" IS NULL OR (\"Grams\" > 0 AND \"Grams\" <= 100000)");
                    table.CheckConstraint("CK_RecipeNutritionResolutions_Resolution", "((\"QuantityText\" IS NULL) = (\"UnitText\" IS NULL)) AND NOT (\"Grams\" IS NOT NULL AND \"QuantityText\" IS NOT NULL) AND (\"IsIncluded\" IS NULL OR \"Reason\" ~ '[^[:space:]]')");
                    table.ForeignKey(
                        name: "FK_RecipeNutritionResolutions_RecipeStepItems_RecipeStepItemId~",
                        columns: x => new { x.RecipeStepItemId, x.OwnerUserId },
                        principalTable: "RecipeStepItems",
                        principalColumns: new[] { "Id", "OwnerUserId" },
                        onDelete: ReferentialAction.Cascade);
                    table.ForeignKey(
                        name: "FK_RecipeNutritionResolutions_Recipes_RecipeId_OwnerUserId",
                        columns: x => new { x.RecipeId, x.OwnerUserId },
                        principalTable: "Recipes",
                        principalColumns: new[] { "Id", "OwnerUserId" },
                        onDelete: ReferentialAction.Cascade);
                });

            migrationBuilder.CreateTable(
                name: "RecipeNutritionSettings",
                columns: table => new
                {
                    RecipeId = table.Column<Guid>(type: "uuid", nullable: false),
                    OwnerUserId = table.Column<Guid>(type: "uuid", nullable: false),
                    YieldServings = table.Column<decimal>(type: "numeric(12,3)", precision: 12, scale: 3, nullable: true),
                    YieldSourceFingerprint = table.Column<string>(type: "character varying(64)", maxLength: 64, nullable: true),
                    UpdatedAtUtc = table.Column<DateTime>(type: "timestamp with time zone", nullable: false),
                    xmin = table.Column<uint>(type: "xid", rowVersion: true, nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_RecipeNutritionSettings", x => new { x.RecipeId, x.OwnerUserId });
                    table.CheckConstraint("CK_RecipeNutritionSettings_YieldPositive", "\"YieldServings\" IS NULL OR (\"YieldServings\" > 0 AND \"YieldServings\" <= 100000)");
                    table.ForeignKey(
                        name: "FK_RecipeNutritionSettings_Recipes_RecipeId_OwnerUserId",
                        columns: x => new { x.RecipeId, x.OwnerUserId },
                        principalTable: "Recipes",
                        principalColumns: new[] { "Id", "OwnerUserId" },
                        onDelete: ReferentialAction.Cascade);
                });

            migrationBuilder.CreateIndex(
                name: "IX_RecipeNutritionResolutions_RecipeId_OwnerUserId",
                table: "RecipeNutritionResolutions",
                columns: new[] { "RecipeId", "OwnerUserId" });

            migrationBuilder.CreateIndex(
                name: "IX_RecipeNutritionResolutions_RecipeItemOwner",
                table: "RecipeNutritionResolutions",
                columns: new[] { "RecipeId", "RecipeStepItemId", "OwnerUserId" },
                unique: true);

            migrationBuilder.CreateIndex(
                name: "IX_RecipeNutritionResolutions_RecipeStepItemId_OwnerUserId",
                table: "RecipeNutritionResolutions",
                columns: new[] { "RecipeStepItemId", "OwnerUserId" });
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropTable(
                name: "RecipeNutritionResolutions");

            migrationBuilder.DropTable(
                name: "RecipeNutritionSettings");

            migrationBuilder.DropUniqueConstraint(
                name: "AK_RecipeStepItems_Id_OwnerUserId",
                table: "RecipeStepItems");
        }
    }
}
