using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Metadata.Builders;

namespace RecipeApp.Api.Infrastructure.Persistence.Configurations;

public sealed class DiaryMealConfiguration : IEntityTypeConfiguration<DiaryMeal>
{
    public void Configure(EntityTypeBuilder<DiaryMeal> meal)
    {
        meal.ToTable("DiaryMeals");
        meal.HasKey(entity => entity.Id);
        meal.Property(entity => entity.Id).ValueGeneratedNever();
        meal.Property(entity => entity.DiaryDate).IsRequired();
        meal.Property(entity => entity.LocalTime).IsRequired();
        meal.Property(entity => entity.Version).IsRowVersion();
        meal.HasAlternateKey(entity => new { entity.Id, entity.OwnerUserId })
            .HasName("AK_DiaryMeals_Id_OwnerUserId");
        meal.HasIndex(entity => new { entity.ProfileId, entity.OwnerUserId, entity.DiaryDate, entity.LocalTime })
            .HasDatabaseName("IX_DiaryMeals_ProfileDateTime");
        meal.HasOne(entity => entity.Profile)
            .WithMany(profile => profile.Meals)
            .HasForeignKey(entity => new { entity.ProfileId, entity.OwnerUserId })
            .HasPrincipalKey(profile => new { profile.Id, profile.OwnerUserId })
            .OnDelete(DeleteBehavior.Cascade);
    }
}

public sealed class DiaryEntryConfiguration : IEntityTypeConfiguration<DiaryEntry>
{
    public void Configure(EntityTypeBuilder<DiaryEntry> entry)
    {
        entry.ToTable("DiaryEntries", table =>
        {
            table.HasCheckConstraint(
                "CK_DiaryEntries_DisplayDescription_NotBlank",
                "\"DisplayDescription\" ~ '[^[:space:]]'");
            table.HasCheckConstraint(
                "CK_DiaryEntries_SourceConsistency",
                "(\"Kind\" = 0 AND \"IngredientId\" IS NOT NULL AND \"RecipeId\" IS NULL)"
                + " OR (\"Kind\" = 1 AND \"RecipeId\" IS NOT NULL AND \"IngredientId\" IS NULL)"
                + " OR (\"Kind\" = 2 AND \"IngredientId\" IS NULL AND \"RecipeId\" IS NULL)");
        });
        entry.HasKey(entity => entity.Id);
        entry.Property(entity => entity.Id).ValueGeneratedNever();
        entry.Property(entity => entity.DisplayDescription).IsRequired().HasMaxLength(200);
        entry.Property(entity => entity.Completeness).IsRequired();
        entry.Property(entity => entity.Version).IsRowVersion();
        entry.HasIndex(entity => new { entity.MealId, entity.OwnerUserId });
        entry.HasOne(entity => entity.Meal)
            .WithMany(meal => meal.Entries)
            .HasForeignKey(entity => new { entity.MealId, entity.OwnerUserId })
            .HasPrincipalKey(meal => new { meal.Id, meal.OwnerUserId })
            .OnDelete(DeleteBehavior.Cascade);
        entry.HasOne<Ingredient>()
            .WithMany()
            .HasForeignKey(entity => new { entity.IngredientId, entity.OwnerUserId })
            .HasPrincipalKey(ingredient => new { ingredient.Id, ingredient.OwnerUserId })
            .OnDelete(DeleteBehavior.Restrict);
        entry.HasOne<Recipe>()
            .WithMany()
            .HasForeignKey(entity => new { entity.RecipeId, entity.OwnerUserId })
            .HasPrincipalKey(recipe => new { recipe.Id, recipe.OwnerUserId })
            .OnDelete(DeleteBehavior.Restrict);
    }
}

public sealed class WeightRecordConfiguration : IEntityTypeConfiguration<WeightRecord>
{
    public void Configure(EntityTypeBuilder<WeightRecord> weight)
    {
        weight.ToTable("WeightRecords", table => table.HasCheckConstraint(
            "CK_WeightRecords_Positive",
            "\"WeightKg\" > 0 AND \"WeightKg\" <= 999.999"));
        weight.HasKey(entity => entity.Id);
        weight.Property(entity => entity.Id).ValueGeneratedNever();
        weight.Property(entity => entity.WeightKg).HasPrecision(9, 3).IsRequired();
        weight.Property(entity => entity.Version).IsRowVersion();
        weight.HasAlternateKey(entity => new { entity.Id, entity.OwnerUserId })
            .HasName("AK_WeightRecords_Id_OwnerUserId");
        weight.HasIndex(entity => new { entity.ProfileId, entity.OwnerUserId, entity.Date })
            .IsUnique()
            .HasDatabaseName("IX_WeightRecords_ProfileDate");
        weight.HasOne(entity => entity.Profile)
            .WithMany(profile => profile.Weights)
            .HasForeignKey(entity => new { entity.ProfileId, entity.OwnerUserId })
            .HasPrincipalKey(profile => new { profile.Id, profile.OwnerUserId })
            .OnDelete(DeleteBehavior.Cascade);
    }
}

public sealed class DiaryCommandReceiptConfiguration : IEntityTypeConfiguration<DiaryCommandReceipt>
{
    public void Configure(EntityTypeBuilder<DiaryCommandReceipt> receipt)
    {
        receipt.ToTable("DiaryCommandReceipts");
        receipt.HasKey(entity => entity.Id);
        receipt.Property(entity => entity.Id).ValueGeneratedNever();
        receipt.Property(entity => entity.ResultJson).IsRequired();
        receipt.HasIndex(entity => new { entity.OwnerUserId, entity.CommandId })
            .IsUnique();
    }
}
