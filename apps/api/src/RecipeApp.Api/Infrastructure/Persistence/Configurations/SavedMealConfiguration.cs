using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Metadata.Builders;
using RecipeApp.Api.Auth;

namespace RecipeApp.Api.Infrastructure.Persistence.Configurations;

public sealed class SavedMealConfiguration : IEntityTypeConfiguration<SavedMeal>
{
    public void Configure(EntityTypeBuilder<SavedMeal> meal)
    {
        meal.ToTable("SavedMeals");
        meal.HasKey(entity => entity.Id);
        meal.Property(entity => entity.Id).ValueGeneratedNever();
        meal.Property(entity => entity.Name).IsRequired().HasMaxLength(200);
        meal.Property(entity => entity.NormalizedName).IsRequired().HasMaxLength(200);
        meal.Property(entity => entity.Version).IsRowVersion();
        meal.HasAlternateKey(entity => new { entity.Id, entity.OwnerUserId })
            .HasName("AK_SavedMeals_Id_OwnerUserId");
        meal.HasIndex(entity => new { entity.OwnerUserId, entity.NormalizedName })
            .IsUnique()
            .HasDatabaseName("IX_SavedMeals_OwnerUserId_NormalizedName");
        meal.HasOne<User>()
            .WithMany()
            .HasForeignKey(entity => entity.OwnerUserId)
            .OnDelete(DeleteBehavior.Cascade);
    }
}

public sealed class SavedMealItemConfiguration : IEntityTypeConfiguration<SavedMealItem>
{
    public void Configure(EntityTypeBuilder<SavedMealItem> item)
    {
        item.ToTable("SavedMealItems", table =>
        {
            table.HasCheckConstraint(
                "CK_SavedMealItems_SourceConsistency",
                "(\"Kind\" = 0 AND \"IngredientId\" IS NOT NULL AND \"RecipeId\" IS NULL)"
                + " OR (\"Kind\" = 1 AND \"RecipeId\" IS NOT NULL AND \"IngredientId\" IS NULL)"
                + " OR (\"Kind\" = 2 AND \"IngredientId\" IS NULL AND \"RecipeId\" IS NULL)");
        });
        item.HasKey(entity => entity.Id);
        item.Property(entity => entity.Id).ValueGeneratedNever();
        item.Property(entity => entity.DisplayDescription).IsRequired().HasMaxLength(200);
        item.Property(entity => entity.RequestedAmountJson).IsRequired();
        item.HasIndex(entity => new { entity.SavedMealId, entity.OwnerUserId, entity.Position })
            .IsUnique();
        item.HasOne(entity => entity.SavedMeal)
            .WithMany(meal => meal.Items)
            .HasForeignKey(entity => new { entity.SavedMealId, entity.OwnerUserId })
            .HasPrincipalKey(meal => new { meal.Id, meal.OwnerUserId })
            .OnDelete(DeleteBehavior.Cascade);
        item.HasOne<Ingredient>()
            .WithMany()
            .HasForeignKey(entity => new { entity.IngredientId, entity.OwnerUserId })
            .HasPrincipalKey(ingredient => new { ingredient.Id, ingredient.OwnerUserId })
            .OnDelete(DeleteBehavior.Restrict);
        item.HasOne<Recipe>()
            .WithMany()
            .HasForeignKey(entity => new { entity.RecipeId, entity.OwnerUserId })
            .HasPrincipalKey(recipe => new { recipe.Id, recipe.OwnerUserId })
            .OnDelete(DeleteBehavior.Restrict);
    }
}
