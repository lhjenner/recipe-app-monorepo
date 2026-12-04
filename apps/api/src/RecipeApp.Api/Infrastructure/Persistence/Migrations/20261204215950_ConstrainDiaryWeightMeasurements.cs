using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace RecipeApp.Api.Infrastructure.Persistence.Migrations
{
    /// <inheritdoc />
    public partial class ConstrainDiaryWeightMeasurements : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.Sql(
                """
                DO $$
                BEGIN
                    IF EXISTS (
                        SELECT 1
                        FROM "WeightRecords"
                        WHERE "WeightKg" <= 0
                            OR "WeightKg" > 200
                            OR "WeightKg" <> round("WeightKg", 1)
                    ) THEN
                        RAISE EXCEPTION 'Weight records must be corrected to positive, one-decimal values at or below 200 kg before applying this migration.';
                    END IF;
                END $$;
                """);

            migrationBuilder.DropCheckConstraint(
                name: "CK_WeightRecords_Positive",
                table: "WeightRecords");

            migrationBuilder.AlterColumn<decimal>(
                name: "WeightKg",
                table: "WeightRecords",
                type: "numeric(4,1)",
                precision: 4,
                scale: 1,
                nullable: false,
                oldClrType: typeof(decimal),
                oldType: "numeric(9,3)",
                oldPrecision: 9,
                oldScale: 3);

            migrationBuilder.AddCheckConstraint(
                name: "CK_WeightRecords_Positive",
                table: "WeightRecords",
                sql: "\"WeightKg\" > 0 AND \"WeightKg\" <= 200");
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropCheckConstraint(
                name: "CK_WeightRecords_Positive",
                table: "WeightRecords");

            migrationBuilder.AlterColumn<decimal>(
                name: "WeightKg",
                table: "WeightRecords",
                type: "numeric(9,3)",
                precision: 9,
                scale: 3,
                nullable: false,
                oldClrType: typeof(decimal),
                oldType: "numeric(4,1)",
                oldPrecision: 4,
                oldScale: 1);

            migrationBuilder.AddCheckConstraint(
                name: "CK_WeightRecords_Positive",
                table: "WeightRecords",
                sql: "\"WeightKg\" > 0 AND \"WeightKg\" <= 999.999");
        }
    }
}
