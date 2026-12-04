using FluentAssertions;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Infrastructure;
using Microsoft.EntityFrameworkCore.Metadata;
using RecipeApp.Api.Infrastructure.Persistence;

namespace RecipeApp.Api.UnitTests.Diary;

public sealed class DiaryPersistenceModelTests
{
    private readonly AppDbContext _db = new(
        new DbContextOptionsBuilder<AppDbContext>()
            .UseNpgsql("Host=localhost;Database=model-only")
            .Options);

    [Fact]
    public void Diary_entities_use_owner_bearing_composite_relationships()
    {
        var profile = _db.Model.FindEntityType(typeof(DiaryProfile))!;
        var profileKey = profile.FindPrimaryKey()!;
        profileKey.Properties.Select(property => property.Name)
            .Should().Equal(nameof(DiaryProfile.Id));
        profile.GetIndexes()
            .Single(index => index.GetDatabaseName() == "IX_DiaryProfiles_OwnerUserId_NormalizedName")
            .IsUnique.Should().BeTrue();

        var meal = _db.Model.FindEntityType(typeof(DiaryMeal))!;
        meal.GetForeignKeys()
            .Single(key => key.PrincipalEntityType.ClrType == typeof(DiaryProfile))
            .Properties.Select(property => property.Name)
            .Should().Equal(nameof(DiaryMeal.ProfileId), nameof(DiaryMeal.OwnerUserId));

        var entry = _db.Model.FindEntityType(typeof(DiaryEntry))!;
        entry.GetForeignKeys()
            .Single(key => key.PrincipalEntityType.ClrType == typeof(DiaryMeal))
            .Properties.Select(property => property.Name)
            .Should().Equal(nameof(DiaryEntry.MealId), nameof(DiaryEntry.OwnerUserId));

        var weight = _db.GetService<IDesignTimeModel>().Model.FindEntityType(typeof(WeightRecord))!;
        weight.GetIndexes()
            .Single(index => index.GetDatabaseName() == "IX_WeightRecords_ProfileDate")
            .IsUnique.Should().BeTrue();
    }

    [Fact]
    public void Editable_diary_entities_use_row_versions()
    {
        foreach (var type in new[] { typeof(DiaryProfile), typeof(DiaryMeal), typeof(DiaryEntry), typeof(WeightRecord) })
        {
            var entity = _db.Model.FindEntityType(type)!;
            entity.FindProperty("Version")!.IsConcurrencyToken.Should().BeTrue();
        }
    }

    [Fact]
    public void Weight_and_profile_names_use_persisted_precision_and_length()
    {
        var profile = _db.Model.FindEntityType(typeof(DiaryProfile))!;
        profile.FindProperty(nameof(DiaryProfile.DisplayName))!.GetMaxLength().Should().Be(200);

        var weight = _db.GetService<IDesignTimeModel>().Model.FindEntityType(typeof(WeightRecord))!;
        var property = weight.FindProperty(nameof(WeightRecord.WeightKg))!;
        property.GetPrecision().Should().Be(4);
        property.GetScale().Should().Be(1);
        weight.GetCheckConstraints()
            .Single(constraint => constraint.Name == "CK_WeightRecords_Positive")
            .Sql.Should().Contain("\"WeightKg\" <= 200");
    }
}
