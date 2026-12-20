using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Metadata.Builders;
using RecipeApp.Api.Auth;

namespace RecipeApp.Api.Infrastructure.Persistence.Configurations;

public sealed class MealPlannerPreferenceConfiguration : IEntityTypeConfiguration<MealPlannerPreference>
{
    public void Configure(EntityTypeBuilder<MealPlannerPreference> preference)
    {
        preference.ToTable("MealPlannerPreferences");
        preference.HasKey(entity => entity.Id);
        preference.Property(entity => entity.Id).ValueGeneratedNever();
        preference.Property(entity => entity.WeekStart).IsRequired();
        preference.Property(entity => entity.Version).IsRowVersion();
        preference.HasIndex(entity => entity.OwnerUserId)
            .IsUnique()
            .HasDatabaseName("IX_MealPlannerPreferences_OwnerUserId");
        preference.HasOne<User>()
            .WithMany()
            .HasForeignKey(entity => entity.OwnerUserId)
            .OnDelete(DeleteBehavior.Cascade);
    }
}

public sealed class MealPlanDayConfiguration : IEntityTypeConfiguration<MealPlanDay>
{
    public void Configure(EntityTypeBuilder<MealPlanDay> day)
    {
        day.ToTable("MealPlanDays");
        day.HasKey(entity => entity.Id);
        day.Property(entity => entity.Id).ValueGeneratedNever();
        day.Property(entity => entity.Note);
        day.Property(entity => entity.Version).IsRowVersion();
        day.HasAlternateKey(entity => new { entity.Id, entity.OwnerUserId })
            .HasName("AK_MealPlanDays_Id_OwnerUserId");
        day.HasIndex(entity => new { entity.OwnerUserId, entity.Date })
            .IsUnique()
            .HasDatabaseName("IX_MealPlanDays_OwnerUserId_Date");
        day.HasOne<User>()
            .WithMany()
            .HasForeignKey(entity => entity.OwnerUserId)
            .OnDelete(DeleteBehavior.Cascade);
    }
}

public sealed class MealPlanRecipeOccurrenceConfiguration : IEntityTypeConfiguration<MealPlanRecipeOccurrence>
{
    public void Configure(EntityTypeBuilder<MealPlanRecipeOccurrence> occurrence)
    {
        occurrence.ToTable("MealPlanRecipeOccurrences");
        occurrence.HasKey(entity => entity.Id);
        occurrence.Property(entity => entity.Id).ValueGeneratedNever();
        occurrence.Property(entity => entity.LastKnownRecipeName).IsRequired().HasColumnType("text");
        occurrence.Property(entity => entity.MealType).IsRequired();
        occurrence.Property(entity => entity.Position).IsRequired();
        occurrence.HasIndex(entity => new { entity.DayId, entity.OwnerUserId, entity.MealType, entity.Position })
            .IsUnique()
            .HasDatabaseName("IX_MealPlanRecipeOccurrences_Day_MealType_Position");
        occurrence.HasAlternateKey(entity => new { entity.Id, entity.OwnerUserId })
            .HasName("AK_MealPlanRecipeOccurrences_Id_OwnerUserId");
        occurrence.HasOne(entity => entity.Day)
            .WithMany(day => day.Occurrences)
            .HasForeignKey(entity => new { entity.DayId, entity.OwnerUserId })
            .HasPrincipalKey(day => new { day.Id, day.OwnerUserId })
            .OnDelete(DeleteBehavior.Cascade);
    }
}
