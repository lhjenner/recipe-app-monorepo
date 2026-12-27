using System;
using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace RecipeApp.Api.Infrastructure.Persistence.Migrations
{
    /// <inheritdoc />
    public partial class AddGrocerySavedItemCommandReceipts : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.CreateTable(
                name: "GrocerySavedItemCommandReceipts",
                columns: table => new
                {
                    Id = table.Column<Guid>(type: "uuid", nullable: false),
                    OwnerUserId = table.Column<Guid>(type: "uuid", nullable: false),
                    CommandId = table.Column<Guid>(type: "uuid", nullable: false),
                    CommandType = table.Column<string>(type: "character varying(64)", maxLength: 64, nullable: false),
                    RequestFingerprint = table.Column<string>(type: "character varying(64)", maxLength: 64, nullable: false),
                    ResultJson = table.Column<string>(type: "jsonb", nullable: false),
                    StatusCode = table.Column<int>(type: "integer", nullable: false),
                    CommittedAtUtc = table.Column<DateTime>(type: "timestamp with time zone", nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_GrocerySavedItemCommandReceipts", x => x.Id);
                    table.CheckConstraint("CK_GrocerySavedItemCommandReceipts_CommandId", "\"CommandId\" <> '00000000-0000-0000-0000-000000000000'");
                    table.CheckConstraint("CK_GrocerySavedItemCommandReceipts_CommandType", "\"CommandType\" ~ '[^[:space:]]'");
                    table.CheckConstraint("CK_GrocerySavedItemCommandReceipts_Fingerprint", "\"RequestFingerprint\" ~ '^[0-9A-Fa-f]{64}$'");
                    table.CheckConstraint("CK_GrocerySavedItemCommandReceipts_ResultJson", "jsonb_typeof(\"ResultJson\") = 'object'");
                    table.ForeignKey(
                        name: "FK_GrocerySavedItemCommandReceipts_Users_OwnerUserId",
                        column: x => x.OwnerUserId,
                        principalTable: "Users",
                        principalColumn: "Id",
                        onDelete: ReferentialAction.Cascade);
                });

            migrationBuilder.CreateIndex(
                name: "IX_GrocerySavedItemCommandReceipts_Owner_Command",
                table: "GrocerySavedItemCommandReceipts",
                columns: new[] { "OwnerUserId", "CommandId" },
                unique: true);
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropTable(
                name: "GrocerySavedItemCommandReceipts");
        }
    }
}
