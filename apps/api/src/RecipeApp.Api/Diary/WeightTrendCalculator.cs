namespace RecipeApp.Api.Diary;

public sealed record ActualWeightReading(DateOnly Date, decimal WeightKg);

public sealed record WeightAverageSummary(
    decimal? AverageKg,
    int AvailableDays,
    int EstimatedDays);

public sealed record WeightTrendDay(
    DateOnly Date,
    decimal WeightKg,
    bool IsEstimated,
    decimal? AverageKg,
    int AverageDays,
    int EstimatedDays);

public static class WeightTrendCalculator
{
    public static IReadOnlyList<WeightTrendDay> Calculate(
        IReadOnlyCollection<ActualWeightReading> actualReadings,
        DateOnly from,
        DateOnly to)
    {
        ArgumentNullException.ThrowIfNull(actualReadings);
        if (from > to)
            throw new ArgumentOutOfRangeException(nameof(from), "The start date must not follow the end date.");

        var readings = ValidateAndSort(actualReadings);
        var calculationStart = DateOnly.FromDayNumber(Math.Max(0, from.DayNumber - 6));
        var dailyValues = BuildDailyValues(readings, calculationStart, to);
        var trend = new List<WeightTrendDay>();

        for (var dayNumber = from.DayNumber; ; dayNumber++)
        {
            var date = DateOnly.FromDayNumber(dayNumber);
            if (dailyValues.TryGetValue(date, out var value))
            {
                var average = CalculateAverage(dailyValues, date);
                trend.Add(new WeightTrendDay(
                    date,
                    value.WeightKg,
                    value.IsEstimated,
                    average.AverageKg,
                    average.AvailableDays,
                    average.EstimatedDays));
            }

            if (dayNumber == to.DayNumber)
                break;
        }

        return trend;
    }

    public static WeightAverageSummary CalculateAverage(
        IReadOnlyCollection<ActualWeightReading> actualReadings,
        DateOnly date)
    {
        ArgumentNullException.ThrowIfNull(actualReadings);
        var readings = ValidateAndSort(actualReadings);
        var from = DateOnly.FromDayNumber(Math.Max(0, date.DayNumber - 6));
        var dailyValues = BuildDailyValues(readings, from, date);
        return CalculateAverage(dailyValues, date);
    }

    private static WeightAverageSummary CalculateAverage(
        IReadOnlyDictionary<DateOnly, DailyWeight> dailyValues,
        DateOnly date)
    {
        var startDayNumber = Math.Max(0, date.DayNumber - 6);
        var total = 0m;
        var availableDays = 0;
        var estimatedDays = 0;

        for (var dayNumber = startDayNumber; dayNumber <= date.DayNumber; dayNumber++)
        {
            if (!dailyValues.TryGetValue(DateOnly.FromDayNumber(dayNumber), out var value))
                continue;

            total += value.WeightKg;
            availableDays++;
            if (value.IsEstimated)
                estimatedDays++;
        }

        return new WeightAverageSummary(
            availableDays == 0 ? null : total / availableDays,
            availableDays,
            estimatedDays);
    }

    private static Dictionary<DateOnly, DailyWeight> BuildDailyValues(
        IReadOnlyList<ActualWeightReading> readings,
        DateOnly from,
        DateOnly to)
    {
        var dailyValues = new Dictionary<DateOnly, DailyWeight>();
        foreach (var reading in readings)
        {
            if (reading.Date >= from && reading.Date <= to)
                dailyValues.Add(reading.Date, new DailyWeight(reading.WeightKg, false));
        }

        for (var index = 1; index < readings.Count; index++)
        {
            var previous = readings[index - 1];
            var next = readings[index];
            var firstMissingDay = Math.Max(from.DayNumber, previous.Date.DayNumber + 1);
            var lastMissingDay = Math.Min(to.DayNumber, next.Date.DayNumber - 1);
            if (firstMissingDay > lastMissingDay)
                continue;

            var midpoint = (previous.WeightKg + next.WeightKg) / 2m;
            for (var dayNumber = firstMissingDay; dayNumber <= lastMissingDay; dayNumber++)
                dailyValues.Add(DateOnly.FromDayNumber(dayNumber), new DailyWeight(midpoint, true));
        }

        return dailyValues;
    }

    private static IReadOnlyList<ActualWeightReading> ValidateAndSort(
        IReadOnlyCollection<ActualWeightReading> actualReadings)
    {
        var readings = actualReadings.OrderBy(reading => reading.Date).ToArray();
        for (var index = 0; index < readings.Length; index++)
        {
            var reading = readings[index];
            if (reading.WeightKg <= 0 || reading.WeightKg > 200m
                || decimal.Round(reading.WeightKg, 1) != reading.WeightKg)
                throw new ArgumentOutOfRangeException(
                    nameof(actualReadings),
                    "Actual weights must be positive, no greater than 200 kg, and use at most one decimal place.");
            if (index > 0 && readings[index - 1].Date == reading.Date)
                throw new ArgumentException("Only one actual weight is allowed per date.", nameof(actualReadings));
        }

        return readings;
    }

    private sealed record DailyWeight(decimal WeightKg, bool IsEstimated);
}
