using Microsoft.EntityFrameworkCore;
using Npgsql;
using RecipeApp.Api.Infrastructure.Persistence;

namespace RecipeApp.Api.Diary;

public sealed class DiaryWeightService(
    IDbContextFactory<AppDbContext> dbFactory,
    ICurrentUser currentUser,
    TimeProvider timeProvider) : IDiaryWeightService
{
    private readonly Guid _ownerId = currentUser.UserId;

    public async Task<DiaryDayWeightResponse?> GetDayWeightAsync(
        Guid profileId,
        DateOnly date,
        CancellationToken cancellationToken)
    {
        await using var db = await dbFactory.CreateDbContextAsync(cancellationToken);
        var profileExists = await db.DiaryProfiles.AsNoTracking()
            .AnyAsync(item => item.Id == profileId && item.OwnerUserId == _ownerId, cancellationToken);
        if (!profileExists)
            return null;

        var weight = await db.WeightRecords.AsNoTracking()
            .SingleOrDefaultAsync(item =>
                item.ProfileId == profileId
                && item.OwnerUserId == _ownerId
                && item.Date == date,
                cancellationToken);
        var readings = await GetWeightReadingsAsync(db, profileId, date, cancellationToken);
        var average = WeightTrendCalculator.CalculateAverage(readings, date);
        var previousAverage = date == DateOnly.MinValue
            ? new WeightAverageSummary(null, 0, 0)
            : WeightTrendCalculator.CalculateAverage(readings, date.AddDays(-1));
        return new DiaryDayWeightResponse(weight?.WeightKg, weight?.Version, average, previousAverage);
    }

    public async Task<(DiaryWeightResponse? Result, int Status, Dictionary<string, string[]>? Errors)> SetWeightAsync(
        Guid profileId,
        DateOnly date,
        UpdateDiaryWeightRequest request,
        CancellationToken cancellationToken)
    {
        var errors = ValidateWeightDate(date);
        var weightErrors = new List<string>();
        if (request.WeightKg <= 0 || request.WeightKg > 200m)
            weightErrors.Add("Weight must be greater than zero and at most 200 kg.");
        if (decimal.Round(request.WeightKg, 1) != request.WeightKg)
            weightErrors.Add("Weight may use at most one decimal place.");
        if (weightErrors.Count > 0)
            errors["weightKg"] = weightErrors.ToArray();
        if (errors.Count > 0)
            return (null, StatusCodes.Status400BadRequest, errors);

        await using var db = await dbFactory.CreateDbContextAsync(cancellationToken);
        var profile = await db.DiaryProfiles
            .SingleOrDefaultAsync(item => item.Id == profileId && item.OwnerUserId == _ownerId, cancellationToken);
        if (profile is null)
            return (null, StatusCodes.Status404NotFound, null);
        if (profile.ArchivedAtUtc is not null)
            return (null, StatusCodes.Status409Conflict,
                new Dictionary<string, string[]> { ["profile"] = ["Restore the profile before editing records."] });

        var now = timeProvider.GetUtcNow().UtcDateTime;
        var weight = await db.WeightRecords
            .SingleOrDefaultAsync(item =>
                item.ProfileId == profileId
                && item.OwnerUserId == _ownerId
                && item.Date == date,
                cancellationToken);
        if (weight is null)
        {
            weight = new WeightRecord
            {
                OwnerUserId = _ownerId,
                ProfileId = profileId,
                Date = date,
                WeightKg = request.WeightKg,
                CreatedAtUtc = now,
                UpdatedAtUtc = now
            };
            db.WeightRecords.Add(weight);
        }
        else
        {
            if (request.Version is null || weight.Version != request.Version)
                return (null, StatusCodes.Status409Conflict, null);
            weight.WeightKg = request.WeightKg;
            weight.UpdatedAtUtc = now;
        }

        try
        {
            await db.SaveChangesAsync(cancellationToken);
            return (new DiaryWeightResponse(weight.Id, weight.Date, weight.WeightKg, weight.Version),
                StatusCodes.Status200OK, null);
        }
        catch (DbUpdateException exception) when (IsWeightDateConflict(exception))
        {
            return (null, StatusCodes.Status409Conflict, null);
        }
        catch (DbUpdateConcurrencyException)
        {
            return (null, StatusCodes.Status409Conflict, null);
        }
    }

    public async Task<(bool Success, int Status)> DeleteWeightAsync(
        Guid profileId,
        DateOnly date,
        uint? version,
        CancellationToken cancellationToken)
    {
        await using var db = await dbFactory.CreateDbContextAsync(cancellationToken);
        var weight = await db.WeightRecords.Include(item => item.Profile)
            .SingleOrDefaultAsync(item =>
                item.ProfileId == profileId
                && item.OwnerUserId == _ownerId
                && item.Date == date,
                cancellationToken);
        if (weight is null)
            return (false, StatusCodes.Status404NotFound);
        if (weight.Profile?.ArchivedAtUtc is not null)
            return (false, StatusCodes.Status409Conflict);
        if (version is null || weight.Version != version)
            return (false, StatusCodes.Status409Conflict);

        db.WeightRecords.Remove(weight);
        try
        {
            await db.SaveChangesAsync(cancellationToken);
            return (true, StatusCodes.Status204NoContent);
        }
        catch (DbUpdateConcurrencyException)
        {
            return (false, StatusCodes.Status409Conflict);
        }
    }

    private async Task<IReadOnlyList<ActualWeightReading>> GetWeightReadingsAsync(
        AppDbContext db,
        Guid profileId,
        DateOnly date,
        CancellationToken cancellationToken)
    {
        var windowStart = DateOnly.FromDayNumber(Math.Max(0, date.DayNumber - 7));
        var weights = db.WeightRecords.AsNoTracking()
            .Where(item => item.ProfileId == profileId && item.OwnerUserId == _ownerId);
        var readings = await weights
            .Where(item => item.Date >= windowStart && item.Date <= date)
            .OrderBy(item => item.Date)
            .Select(item => new ActualWeightReading(item.Date, item.WeightKg))
            .ToListAsync(cancellationToken);
        var previous = await weights
            .Where(item => item.Date < windowStart)
            .OrderByDescending(item => item.Date)
            .Select(item => new ActualWeightReading(item.Date, item.WeightKg))
            .FirstOrDefaultAsync(cancellationToken);
        var next = await weights
            .Where(item => item.Date > date)
            .OrderBy(item => item.Date)
            .Select(item => new ActualWeightReading(item.Date, item.WeightKg))
            .FirstOrDefaultAsync(cancellationToken);

        if (previous is not null)
            readings.Add(previous);
        if (next is not null)
            readings.Add(next);
        return readings;
    }

    private Dictionary<string, string[]> ValidateWeightDate(DateOnly date)
    {
        var errors = new Dictionary<string, string[]>();
        if (date > GetAucklandToday())
            errors["date"] = ["Weight dates cannot be in the future."];
        return errors;
    }

    private DateOnly GetAucklandToday()
    {
        var utc = timeProvider.GetUtcNow().UtcDateTime;
        TimeZoneInfo timeZone;
        if (TimeZoneInfo.TryFindSystemTimeZoneById("Pacific/Auckland", out var iana))
            timeZone = iana;
        else if (TimeZoneInfo.TryFindSystemTimeZoneById("New Zealand Standard Time", out var windows))
            timeZone = windows;
        else
            timeZone = TimeZoneInfo.Utc;
        return DateOnly.FromDateTime(TimeZoneInfo.ConvertTimeFromUtc(utc, timeZone));
    }

    private static bool IsWeightDateConflict(DbUpdateException exception) =>
        exception.InnerException is PostgresException
        {
            SqlState: PostgresErrorCodes.UniqueViolation,
            ConstraintName: "IX_WeightRecords_ProfileDate"
        };
}
