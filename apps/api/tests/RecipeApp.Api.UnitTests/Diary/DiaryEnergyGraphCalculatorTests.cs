using FluentAssertions;
using RecipeApp.Api.Diary;

namespace RecipeApp.Api.UnitTests.Diary;

public sealed class DiaryEnergyGraphCalculatorTests
{
    [Fact]
    public void Aggregates_known_energy_and_preserves_partial_unknown_and_unlogged_days()
    {
        var date = new DateOnly(2026, 12, 8);
        var result = DiaryEnergyGraphCalculator.Calculate(
        [
            new DiaryGraphEnergyEntry(date, """{"kcal":0,"kj":0}""", "Complete"),
            new DiaryGraphEnergyEntry(date, """{"kcal":100,"kj":418.4}""", "Complete"),
            new DiaryGraphEnergyEntry(date.AddDays(2), null, "Unknown"),
            new DiaryGraphEnergyEntry(date.AddDays(3), """{"kcal":50,"kj":209.2}""", "Partial")
        ]);

        result.Should().HaveCount(3);
        result[0].EnergyKcal.Should().Be(100m);
        result[0].EnergyKj.Should().Be(418.4m);
        result[0].Completeness.Should().Be("Complete");
        result[1].EnergyKcal.Should().BeNull();
        result[1].Completeness.Should().Be("Unknown");
        result[2].EnergyKcal.Should().Be(50m);
        result[2].Completeness.Should().Be("Partial");
        result.Select(point => point.Date).Should().NotContain(date.AddDays(1));
    }
}
