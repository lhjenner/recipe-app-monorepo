using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Metadata.Builders;

namespace RecipeApp.Api.Infrastructure.Persistence.Configurations;

public sealed class RecipeNutritionSettingConfiguration : IEntityTypeConfiguration<RecipeNutritionSetting>
{
    public void Configure(EntityTypeBuilder<RecipeNutritionSetting> setting)
    {
        setting.ToTable("RecipeNutritionSettings", table => table.HasCheckConstraint(
            "CK_RecipeNutritionSettings_YieldPositive",
            "\"YieldServings\" IS NULL OR (\"YieldServings\" > 0 AND \"YieldServings\" <= 100000)"));
        setting.HasKey(entity => new { entity.RecipeId, entity.OwnerUserId });
        setting.Property(entity => entity.YieldServings).HasPrecision(12, 3);
        setting.Property(entity => entity.YieldSourceFingerprint).HasMaxLength(64);
        setting.Property(entity => entity.UpdatedAtUtc).IsRequired();
        setting.Property(entity => entity.Version).IsRowVersion();
        setting.HasOne<Recipe>()
            .WithOne()
            .HasForeignKey<RecipeNutritionSetting>(entity => new { entity.RecipeId, entity.OwnerUserId })
            .HasPrincipalKey<Recipe>(entity => new { entity.Id, entity.OwnerUserId })
            .OnDelete(DeleteBehavior.Cascade);
    }
}

public sealed class RecipeNutritionResolutionConfiguration : IEntityTypeConfiguration<RecipeNutritionResolution>
{
    public void Configure(EntityTypeBuilder<RecipeNutritionResolution> resolution)
    {
        resolution.ToTable("RecipeNutritionResolutions", table =>
        {
            table.HasCheckConstraint(
                "CK_RecipeNutritionResolutions_Resolution",
                "((\"QuantityText\" IS NULL) = (\"UnitText\" IS NULL))"
                + " AND NOT (\"Grams\" IS NOT NULL AND \"QuantityText\" IS NOT NULL)"
                + " AND (\"IsIncluded\" IS NULL OR \"Reason\" ~ '[^[:space:]]')");
            table.HasCheckConstraint(
                "CK_RecipeNutritionResolutions_GramsPositive",
                "\"Grams\" IS NULL OR (\"Grams\" > 0 AND \"Grams\" <= 100000)");
        });
        resolution.HasKey(entity => entity.Id);
        resolution.Property(entity => entity.Id).ValueGeneratedNever();
        resolution.Property(entity => entity.QuantityText).HasMaxLength(100);
        resolution.Property(entity => entity.UnitText).HasMaxLength(100);
        resolution.Property(entity => entity.Grams).HasPrecision(12, 3);
        resolution.Property(entity => entity.Reason).HasMaxLength(500);
        resolution.Property(entity => entity.SourceFingerprint).IsRequired().HasMaxLength(64);
        resolution.HasIndex(entity => new { entity.RecipeId, entity.RecipeStepItemId, entity.OwnerUserId })
            .IsUnique()
            .HasDatabaseName("IX_RecipeNutritionResolutions_RecipeItemOwner");
        resolution.HasOne<Recipe>()
            .WithMany()
            .HasForeignKey(entity => new { entity.RecipeId, entity.OwnerUserId })
            .HasPrincipalKey(entity => new { entity.Id, entity.OwnerUserId })
            .OnDelete(DeleteBehavior.Cascade);
        resolution.HasOne<RecipeStepItem>()
            .WithMany()
            .HasForeignKey(entity => new { entity.RecipeStepItemId, entity.OwnerUserId })
            .HasPrincipalKey(entity => new { entity.Id, entity.OwnerUserId })
            .OnDelete(DeleteBehavior.Cascade);
    }
}
