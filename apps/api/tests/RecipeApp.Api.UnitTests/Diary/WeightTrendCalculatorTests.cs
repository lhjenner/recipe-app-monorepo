using FluentAssertions;
using RecipeApp.Api.Diary;

namespace RecipeApp.Api.UnitTests.Diary;

public sealed class WeightTrendCalculatorTests
{
    [Fact]
    public void Calculates_constant_midpoints_and_seven_day_average()
    {
        var start = new DateOnly(2026, 12, 1);
        var readings = new[]
        {
            new ActualWeightReading(start, 80m),
            new ActualWeightReading(start.AddDays(3), 79m),
            new ActualWeightReading(start.AddDays(4), 78m),
            new ActualWeightReading(start.AddDays(6), 77m)
        };

        var result = WeightTrendCalculator.Calculate(readings, start, start.AddDays(6));

        result.Select(day => day.WeightKg)
            .Should().Equal(80m, 79.5m, 79.5m, 79m, 78m, 77.5m, 77m);
        result.Select(day => day.IsEstimated)
            .Should().Equal(false, true, true, false, false, true, false);
        result[6].AverageKg.Should().Be(550.5m / 7m);
        result[6].AverageDays.Should().Be(7);
        result[6].EstimatedDays.Should().Be(3);
    }

    [Fact]
    public void Uses_available_values_for_partial_windows_without_extrapolating()
    {
        var firstDate = new DateOnly(2026, 12, 10);
        var result = WeightTrendCalculator.Calculate(
        [
            new ActualWeightReading(firstDate, 80m),
            new ActualWeightReading(firstDate.AddDays(2), 78m)
        ],
        firstDate.AddDays(-1),
        firstDate.AddDays(3));

        result.Select(day => day.Date).Should().Equal(firstDate, firstDate.AddDays(1), firstDate.AddDays(2));
        result.Select(day => day.WeightKg).Should().Equal(80m, 79m, 78m);
        result.Select(day => day.AverageDays).Should().Equal(1, 2, 3);
        result.Select(day => day.EstimatedDays).Should().Equal(0, 1, 1);
        result[^1].AverageKg.Should().Be(79m);

        var emptyAverage = WeightTrendCalculator.CalculateAverage([], firstDate);
        emptyAverage.AverageKg.Should().BeNull();
        emptyAverage.AvailableDays.Should().Be(0);
        emptyAverage.EstimatedDays.Should().Be(0);
    }

    [Fact]
    public void Includes_external_anchors_and_six_day_lookback_consistently()
    {
        var start = new DateOnly(2026, 12, 20);
        var readings = new[]
        {
            new ActualWeightReading(start.AddDays(-7), 80m),
            new ActualWeightReading(start.AddDays(2), 70m)
        };

        var narrow = WeightTrendCalculator.Calculate(readings, start, start.AddDays(2));
        var wide = WeightTrendCalculator.Calculate(readings, start.AddDays(-2), start.AddDays(4));

        narrow.Should().BeEquivalentTo(wide.Where(day => day.Date >= start && day.Date <= start.AddDays(2)));
        narrow[0].WeightKg.Should().Be(75m);
        narrow[0].AverageDays.Should().Be(7);
    }
}
