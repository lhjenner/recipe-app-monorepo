using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Metadata.Builders;
using RecipeApp.Api.Auth;

namespace RecipeApp.Api.Infrastructure.Persistence.Configurations;

public sealed class GrocerySavedItemCommandReceiptConfiguration
    : IEntityTypeConfiguration<GrocerySavedItemCommandReceipt>
{
    public void Configure(EntityTypeBuilder<GrocerySavedItemCommandReceipt> receipt)
    {
        receipt.ToTable("GrocerySavedItemCommandReceipts", table =>
        {
            table.HasCheckConstraint(
                "CK_GrocerySavedItemCommandReceipts_CommandId",
                "\"CommandId\" <> '00000000-0000-0000-0000-000000000000'");
            table.HasCheckConstraint(
                "CK_GrocerySavedItemCommandReceipts_CommandType",
                "\"CommandType\" ~ '[^[:space:]]'");
            table.HasCheckConstraint(
                "CK_GrocerySavedItemCommandReceipts_Fingerprint",
                "\"RequestFingerprint\" ~ '^[0-9A-Fa-f]{64}$'");
            table.HasCheckConstraint(
                "CK_GrocerySavedItemCommandReceipts_ResultJson",
                "jsonb_typeof(\"ResultJson\") = 'object'");
        });
        receipt.HasKey(entity => entity.Id);
        receipt.Property(entity => entity.Id).ValueGeneratedNever();
        receipt.Property(entity => entity.CommandType).IsRequired().HasMaxLength(64);
        receipt.Property(entity => entity.RequestFingerprint).IsRequired().HasMaxLength(64);
        receipt.Property(entity => entity.ResultJson).IsRequired().HasColumnType("jsonb");
        receipt.Property(entity => entity.StatusCode).IsRequired();
        receipt.Property(entity => entity.CommittedAtUtc).IsRequired();
        receipt.HasIndex(entity => new { entity.OwnerUserId, entity.CommandId })
            .IsUnique()
            .HasDatabaseName("IX_GrocerySavedItemCommandReceipts_Owner_Command");
        receipt.HasOne<User>()
            .WithMany()
            .HasForeignKey(entity => entity.OwnerUserId)
            .OnDelete(DeleteBehavior.Cascade);
    }
}
