using System;
using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace RecipeApp.Api.Infrastructure.Persistence.Migrations
{
    /// <inheritdoc />
    public partial class AddGrocerySavedItems : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.CreateTable(
                name: "GrocerySavedItems",
                columns: table => new
                {
                    Id = table.Column<Guid>(type: "uuid", nullable: false),
                    OwnerUserId = table.Column<Guid>(type: "uuid", nullable: false),
                    Kind = table.Column<int>(type: "integer", nullable: false),
                    IngredientId = table.Column<Guid>(type: "uuid", nullable: true),
                    NameSnapshot = table.Column<string>(type: "character varying(200)", maxLength: 200, nullable: false),
                    NormalizedName = table.Column<string>(type: "character varying(200)", maxLength: 200, nullable: false),
                    Quantity = table.Column<int>(type: "integer", nullable: false),
                    CreatedAtUtc = table.Column<DateTime>(type: "timestamp with time zone", nullable: false),
                    UpdatedAtUtc = table.Column<DateTime>(type: "timestamp with time zone", nullable: false),
                    xmin = table.Column<uint>(type: "xid", rowVersion: true, nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_GrocerySavedItems", x => x.Id);
                    table.UniqueConstraint("AK_GrocerySavedItems_Id_OwnerUserId", x => new { x.Id, x.OwnerUserId });
                    table.CheckConstraint("CK_GrocerySavedItems_Kind", "\"Kind\" IN (0, 1)");
                    table.CheckConstraint("CK_GrocerySavedItems_Name_NotBlank", "\"NameSnapshot\" ~ '[^[:space:]]' AND \"NormalizedName\" ~ '[^[:space:]]'");
                    table.CheckConstraint("CK_GrocerySavedItems_Quantity", "\"Quantity\" BETWEEN 1 AND 9999");
                    table.ForeignKey(
                        name: "FK_GrocerySavedItems_Ingredients_IngredientId_OwnerUserId",
                        columns: x => new { x.IngredientId, x.OwnerUserId },
                        principalTable: "Ingredients",
                        principalColumns: new[] { "Id", "OwnerUserId" },
                        onDelete: ReferentialAction.Restrict);
                    table.ForeignKey(
                        name: "FK_GrocerySavedItems_Users_OwnerUserId",
                        column: x => x.OwnerUserId,
                        principalTable: "Users",
                        principalColumn: "Id",
                        onDelete: ReferentialAction.Cascade);
                });

            migrationBuilder.CreateIndex(
                name: "IX_GrocerySavedItems_IngredientId_OwnerUserId",
                table: "GrocerySavedItems",
                columns: new[] { "IngredientId", "OwnerUserId" });

            migrationBuilder.CreateIndex(
                name: "IX_GrocerySavedItems_OwnerUserId_Kind",
                table: "GrocerySavedItems",
                columns: new[] { "OwnerUserId", "Kind" });

            migrationBuilder.CreateIndex(
                name: "IX_GrocerySavedItems_OwnerUserId_Kind_NormalizedName",
                table: "GrocerySavedItems",
                columns: new[] { "OwnerUserId", "Kind", "NormalizedName" },
                unique: true);
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropTable(
                name: "GrocerySavedItems");
        }
    }
}
