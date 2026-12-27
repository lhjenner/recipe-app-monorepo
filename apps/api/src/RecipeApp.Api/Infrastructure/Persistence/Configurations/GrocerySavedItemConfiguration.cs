using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Metadata.Builders;
using RecipeApp.Api.Auth;
using RecipeApp.Api.Grocery;

namespace RecipeApp.Api.Infrastructure.Persistence.Configurations;

public sealed class GrocerySavedItemConfiguration : IEntityTypeConfiguration<GrocerySavedItem>
{
    public void Configure(EntityTypeBuilder<GrocerySavedItem> item)
    {
        item.ToTable("GrocerySavedItems", table =>
        {
            table.HasCheckConstraint(
                "CK_GrocerySavedItems_Kind",
                "\"Kind\" IN (0, 1)");
            table.HasCheckConstraint(
                "CK_GrocerySavedItems_Quantity",
                "\"Quantity\" BETWEEN 1 AND 9999");
            table.HasCheckConstraint(
                "CK_GrocerySavedItems_Name_NotBlank",
                "\"NameSnapshot\" ~ '[^[:space:]]' AND \"NormalizedName\" ~ '[^[:space:]]'");
        });
        item.HasKey(entity => entity.Id);
        item.Property(entity => entity.Id).ValueGeneratedNever();
        item.Property(entity => entity.Kind).HasConversion<int>();
        item.Property(entity => entity.NameSnapshot).IsRequired().HasMaxLength(200);
        item.Property(entity => entity.NormalizedName).IsRequired().HasMaxLength(200);
        item.Property(entity => entity.Quantity).IsRequired();
        item.Property(entity => entity.CreatedAtUtc).IsRequired();
        item.Property(entity => entity.UpdatedAtUtc).IsRequired();
        item.Property(entity => entity.Version).IsRowVersion();
        item.HasAlternateKey(entity => new { entity.Id, entity.OwnerUserId })
            .HasName("AK_GrocerySavedItems_Id_OwnerUserId");
        item.HasIndex(entity => new { entity.OwnerUserId, entity.Kind })
            .HasDatabaseName("IX_GrocerySavedItems_OwnerUserId_Kind");
        item.HasIndex(entity => new { entity.OwnerUserId, entity.Kind, entity.NormalizedName })
            .IsUnique()
            .HasDatabaseName("IX_GrocerySavedItems_OwnerUserId_Kind_NormalizedName");
        item.HasOne<User>()
            .WithMany()
            .HasForeignKey(entity => entity.OwnerUserId)
            .OnDelete(DeleteBehavior.Cascade);
        item.HasOne<Ingredient>()
            .WithMany()
            .HasForeignKey(entity => new { entity.IngredientId, entity.OwnerUserId })
            .HasPrincipalKey(entity => new { entity.Id, entity.OwnerUserId })
            .OnDelete(DeleteBehavior.Restrict);
    }
}
