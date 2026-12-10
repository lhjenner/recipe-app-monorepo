using Microsoft.EntityFrameworkCore;
using RecipeApp.Api.Infrastructure.Persistence;

namespace RecipeApp.Api.Diary;

public sealed class DiaryGraphService(
    IDbContextFactory<AppDbContext> dbFactory,
    ICurrentUser currentUser) : IDiaryGraphService
{
    private readonly Guid _ownerId = currentUser.UserId;

    public async Task<DiaryGraphResponse?> GetGraphAsync(
        Guid profileId,
        string mode,
        DateOnly from,
        DateOnly to,
        CancellationToken cancellationToken)
    {
        await using var db = await dbFactory.CreateDbContextAsync(cancellationToken);
        var profileExists = await db.DiaryProfiles.AsNoTracking()
            .AnyAsync(profile => profile.Id == profileId && profile.OwnerUserId == _ownerId, cancellationToken);
        if (!profileExists)
            return null;

        var points = mode switch
        {
            "weight" => await GetWeightPointsAsync(db, profileId, from, to, cancellationToken),
            "energy" => await GetEnergyPointsAsync(db, profileId, from, to, cancellationToken),
            _ => throw new ArgumentOutOfRangeException(nameof(mode), "Graph mode must be weight or energy.")
        };
        return new DiaryGraphResponse(profileId, mode, from, to, points);
    }

    private async Task<IReadOnlyList<DiaryGraphPointResponse>> GetWeightPointsAsync(
        AppDbContext db,
        Guid profileId,
        DateOnly from,
        DateOnly to,
        CancellationToken cancellationToken)
    {
        var calculationStart = DateOnly.FromDayNumber(Math.Max(0, from.DayNumber - 6));
        var query = db.WeightRecords.AsNoTracking()
            .Where(weight => weight.ProfileId == profileId && weight.OwnerUserId == _ownerId);
        var readings = await query
            .Where(weight => weight.Date >= calculationStart && weight.Date <= to)
            .OrderBy(weight => weight.Date)
            .Select(weight => new ActualWeightReading(weight.Date, weight.WeightKg))
            .ToListAsync(cancellationToken);
        var previous = await query
            .Where(weight => weight.Date < calculationStart)
            .OrderByDescending(weight => weight.Date)
            .Select(weight => new ActualWeightReading(weight.Date, weight.WeightKg))
            .FirstOrDefaultAsync(cancellationToken);
        var next = await query
            .Where(weight => weight.Date > to)
            .OrderBy(weight => weight.Date)
            .Select(weight => new ActualWeightReading(weight.Date, weight.WeightKg))
            .FirstOrDefaultAsync(cancellationToken);
        if (previous is not null)
            readings.Add(previous);
        if (next is not null)
            readings.Add(next);

        return WeightTrendCalculator.Calculate(readings, from, to)
            .Select(day => new DiaryGraphPointResponse(
                day.Date,
                day.WeightKg,
                day.IsEstimated,
                day.AverageKg,
                day.AverageDays,
                day.EstimatedDays,
                null,
                null,
                null,
                false))
            .ToArray();
    }

    private async Task<IReadOnlyList<DiaryGraphPointResponse>> GetEnergyPointsAsync(
        AppDbContext db,
        Guid profileId,
        DateOnly from,
        DateOnly to,
        CancellationToken cancellationToken)
    {
        var entries = await db.DiaryEntries.AsNoTracking()
            .Where(entry => entry.OwnerUserId == _ownerId
                && entry.Meal!.ProfileId == profileId
                && entry.Meal!.DiaryDate >= from
                && entry.Meal!.DiaryDate <= to)
            .Select(entry => new DiaryGraphEnergyEntry(
                entry.Meal!.DiaryDate,
                entry.EnergySnapshotJson,
                entry.Completeness))
            .ToListAsync(cancellationToken);

        return DiaryEnergyGraphCalculator.Calculate(entries)
            .Select(point => new DiaryGraphPointResponse(
                point.Date,
                null,
                false,
                null,
                0,
                0,
                point.EnergyKcal,
                point.EnergyKj,
                point.Completeness,
                point.HasEntries))
            .ToArray();
    }
}
