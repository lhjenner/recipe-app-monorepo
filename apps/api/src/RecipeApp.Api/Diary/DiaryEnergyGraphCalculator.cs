using System.Text.Json;

namespace RecipeApp.Api.Diary;

public static class DiaryEnergyGraphCalculator
{
    private const decimal KilojoulesPerKilocalorie = 4.184m;

    public static IReadOnlyList<DiaryGraphEnergyPoint> Calculate(
        IEnumerable<DiaryGraphEnergyEntry> entries)
    {
        ArgumentNullException.ThrowIfNull(entries);

        return entries
            .Select(entry => (Entry: entry, Kcal: ReadKcal(entry.EnergySnapshotJson)))
            .GroupBy(item => item.Entry.Date)
            .OrderBy(group => group.Key)
            .Select(group =>
            {
                var knownValues = group.Where(item => item.Kcal.HasValue)
                    .Select(item => item.Kcal!.Value)
                    .ToArray();
                var hasUnknownValues = group.Any(item =>
                    !item.Kcal.HasValue || item.Entry.Completeness != "Complete");
                decimal? totalKcal = knownValues.Length == 0 ? null : knownValues.Sum();
                var completeness = totalKcal is null
                    ? "Unknown"
                    : hasUnknownValues ? "Partial" : "Complete";

                return new DiaryGraphEnergyPoint(
                    group.Key,
                    totalKcal,
                    totalKcal * KilojoulesPerKilocalorie,
                    completeness,
                    true);
            })
            .ToArray();
    }

    private static decimal? ReadKcal(string? energySnapshotJson)
    {
        if (energySnapshotJson is null)
            return null;

        using var snapshot = JsonDocument.Parse(energySnapshotJson);
        if (snapshot.RootElement.ValueKind != JsonValueKind.Object
            || !snapshot.RootElement.TryGetProperty("kcal", out var kcalElement)
            || !kcalElement.TryGetDecimal(out var kcal)
            || kcal < 0)
        {
            throw new JsonException("A diary energy snapshot must contain a nonnegative kcal value.");
        }

        return kcal;
    }
}
