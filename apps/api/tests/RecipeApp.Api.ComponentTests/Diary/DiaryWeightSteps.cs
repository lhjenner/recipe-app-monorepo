using System.Globalization;
using System.Net;
using System.Net.Http.Json;
using System.Text.Json;
using FluentAssertions;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using Reqnroll;
using RecipeApp.Api.ComponentTests.Auth;
using RecipeApp.Api.Infrastructure.Persistence;

namespace RecipeApp.Api.ComponentTests.Diary;

[Binding]
public sealed class DiaryWeightSteps(ApiAuthContext context)
{
    private Guid _profileId;
    private DateOnly _date;
    private uint? _weightVersion;
    private uint _anchorVersion;
    private int _originalWeightCount;

    [Given("the user creates a profile for weight tracking")]
    public async Task GivenTheUserCreatesAProfileForWeightTracking()
    {
        context.Response?.Dispose();
        context.Response = await context.Client.PostAsJsonAsync(
            "/api/diary-profiles",
            new { displayName = "Weight Tracking" });
        context.Response.StatusCode.Should().Be(HttpStatusCode.Created);
        using var document = JsonDocument.Parse(await context.Response.Content.ReadAsStringAsync());
        _profileId = document.RootElement.GetProperty("id").GetGuid();
    }

    [When("the user saves a weight of {decimal} kg")]
    public async Task WhenTheUserSavesAWeight(decimal weight)
    {
        _date = PastDate();
        await SaveWeightAsync(weight, _date);
    }

    [Then("one actual weight is saved for the selected date")]
    public async Task ThenOneActualWeightIsSavedForTheSelectedDate()
    {
        context.Response!.StatusCode.Should().Be(HttpStatusCode.OK);
        using var saved = JsonDocument.Parse(await context.Response.Content.ReadAsStringAsync());
        saved.RootElement.GetProperty("weightKg").GetDecimal().Should().Be(80.1m);
        _weightVersion = saved.RootElement.GetProperty("version").GetUInt32();
        (await ReadStoredWeightCountAsync()).Should().Be(1);
    }

    [When("the user corrects the saved weight to {decimal} kg")]
    public async Task WhenTheUserCorrectsTheSavedWeight(decimal weight) =>
        await SaveWeightAsync(weight, _date, _weightVersion);

    [Then("the corrected weight is saved")]
    public async Task ThenTheCorrectedWeightIsSaved()
    {
        context.Response!.StatusCode.Should().Be(HttpStatusCode.OK);
        using var saved = JsonDocument.Parse(await context.Response.Content.ReadAsStringAsync());
        saved.RootElement.GetProperty("weightKg").GetDecimal().Should().Be(80.2m);
        _weightVersion = saved.RootElement.GetProperty("version").GetUInt32();
        (await ReadStoredWeightCountAsync()).Should().Be(1);
    }

    [When("the user deletes the saved weight")]
    public async Task WhenTheUserDeletesTheSavedWeight()
    {
        context.Response?.Dispose();
        context.Response = await context.Client.DeleteAsync(
            $"/api/diary-profiles/{_profileId}/weights/{FormatRouteDate(_date)}?version={_weightVersion}");
    }

    [Then("the actual weight is deleted")]
    public async Task ThenTheActualWeightIsDeleted()
    {
        context.Response!.StatusCode.Should().Be(HttpStatusCode.NoContent);
        (await ReadStoredWeightCountAsync()).Should().Be(0);
    }

    [When("the user saves an invalid weight of {decimal} kg")]
    public async Task WhenTheUserSavesAnInvalidWeight(decimal weight)
    {
        _date = PastDate();
        await SaveWeightAsync(weight, _date);
    }

    [Then("the weight request is rejected with a weight validation error")]
    public async Task ThenTheWeightRequestIsRejectedWithAWeightValidationError()
    {
        context.Response!.StatusCode.Should().Be(HttpStatusCode.BadRequest);
        using var problem = JsonDocument.Parse(await context.Response.Content.ReadAsStringAsync());
        problem.RootElement.GetProperty("errors").TryGetProperty("weightKg", out _).Should().BeTrue();
        (await ReadStoredWeightCountAsync()).Should().Be(0);
    }

    [When("the user saves a weight for a future date")]
    public Task WhenTheUserSavesAWeightForAFutureDate()
    {
        _date = DateOnly.FromDateTime(context.Time.GetUtcNow().UtcDateTime).AddDays(2);
        return SaveWeightAsync(80m, _date);
    }

    [Then("the weight request is rejected with a date validation error")]
    public async Task ThenTheWeightRequestIsRejectedWithADateValidationError()
    {
        context.Response!.StatusCode.Should().Be(HttpStatusCode.BadRequest);
        using var problem = JsonDocument.Parse(await context.Response.Content.ReadAsStringAsync());
        problem.RootElement.GetProperty("errors").TryGetProperty("date", out _).Should().BeTrue();
        (await ReadStoredWeightCountAsync()).Should().Be(0);
    }

    [When("the user saves the seven-day sample weights")]
    public async Task WhenTheUserSavesTheSevenDaySampleWeights()
    {
        var startDate = PastDate().AddDays(-6);
        var readings = new (int Offset, decimal Kg)[]
        {
            (0, 80m),
            (3, 79m),
            (4, 78m),
            (6, 77m)
        };
        foreach (var (offset, kg) in readings)
        {
            await SaveWeightAsync(kg, startDate.AddDays(offset));
            context.Response!.StatusCode.Should().Be(HttpStatusCode.OK);
            if (offset == 3)
            {
                using var saved = JsonDocument.Parse(await context.Response.Content.ReadAsStringAsync());
                _anchorVersion = saved.RootElement.GetProperty("version").GetUInt32();
            }
        }
        _date = startDate;
        _originalWeightCount = await ReadStoredWeightCountAsync();
    }

    [Then("the selected day returns the specified weight average and estimate count")]
    public async Task ThenTheSelectedDayReturnsTheSpecifiedWeightAverageAndEstimateCount()
    {
        context.Response?.Dispose();
        context.Response = await context.Client.GetAsync(
            $"/api/diary-profiles/{_profileId}/days/{FormatRouteDate(_date.AddDays(6))}");
        context.Response.StatusCode.Should().Be(HttpStatusCode.OK);
        using var document = JsonDocument.Parse(await context.Response.Content.ReadAsStringAsync());
        var average = document.RootElement.GetProperty("weightAverage");
        average.GetProperty("averageKg").GetDecimal().Should().Be(550.5m / 7m);
        average.GetProperty("availableDays").GetInt32().Should().Be(7);
        average.GetProperty("estimatedDays").GetInt32().Should().Be(3);
        var previous = document.RootElement.GetProperty("previousWeightAverage");
        previous.GetProperty("averageKg").GetDecimal().Should().Be(473.5m / 6m);
        previous.GetProperty("availableDays").GetInt32().Should().Be(6);
        previous.GetProperty("estimatedDays").GetInt32().Should().Be(3);
    }

    [Then("changing a gap anchor recomputes the selected-day average")]
    public async Task ThenChangingAGapAnchorRecomputesTheSelectedDayAverage()
    {
        await SaveWeightAsync(80m, _date.AddDays(3), _anchorVersion);
        context.Response!.StatusCode.Should().Be(HttpStatusCode.OK);
        context.Response.Dispose();
        context.Response = await context.Client.GetAsync(
            $"/api/diary-profiles/{_profileId}/days/{FormatRouteDate(_date.AddDays(6))}");
        using var document = JsonDocument.Parse(await context.Response.Content.ReadAsStringAsync());
        var average = document.RootElement.GetProperty("weightAverage");
        average.GetProperty("averageKg").GetDecimal().Should().Be(552.5m / 7m);
        average.GetProperty("availableDays").GetInt32().Should().Be(7);
        average.GetProperty("estimatedDays").GetInt32().Should().Be(3);
        (await ReadStoredWeightCountAsync()).Should().Be(_originalWeightCount);
        var previous = document.RootElement.GetProperty("previousWeightAverage");
        previous.GetProperty("averageKg").GetDecimal().Should().Be(475.5m / 6m);
    }

    [When("the user saves eight days of comparison weights")]
    public async Task WhenTheUserSavesComparisonWeights()
    {
        _date = PastDate();
        for (var offset = 0; offset < 8; offset++)
        {
            await SaveWeightAsync(80m - offset, _date.AddDays(offset - 7));
            context.Response!.StatusCode.Should().Be(HttpStatusCode.OK);
        }
    }

    [Then("the current and previous averages use their respective seven-day windows")]
    public async Task ThenComparisonAveragesUseSevenDayWindows()
    {
        context.Response?.Dispose();
        context.Response = await context.Client.GetAsync(
            $"/api/diary-profiles/{_profileId}/days/{FormatRouteDate(_date)}");
        context.Response.StatusCode.Should().Be(HttpStatusCode.OK);
        using var document = JsonDocument.Parse(await context.Response.Content.ReadAsStringAsync());
        document.RootElement.GetProperty("weightAverage").GetProperty("averageKg")
            .GetDecimal().Should().Be(76m);
        var previous = document.RootElement.GetProperty("previousWeightAverage");
        previous.GetProperty("averageKg").GetDecimal().Should().Be(77m);
        previous.GetProperty("availableDays").GetInt32().Should().Be(7);
        previous.GetProperty("estimatedDays").GetInt32().Should().Be(0);
    }

    [Then("both weight comparison averages are unavailable")]
    public async Task ThenBothWeightComparisonAveragesAreUnavailable()
    {
        context.Response?.Dispose();
        context.Response = await context.Client.GetAsync(
            $"/api/diary-profiles/{_profileId}/days/{FormatRouteDate(PastDate())}");
        context.Response.StatusCode.Should().Be(HttpStatusCode.OK);
        using var document = JsonDocument.Parse(await context.Response.Content.ReadAsStringAsync());
        foreach (var field in new[] { "weightAverage", "previousWeightAverage" })
        {
            var average = document.RootElement.GetProperty(field);
            average.GetProperty("averageKg").ValueKind.Should().Be(JsonValueKind.Null);
            average.GetProperty("availableDays").GetInt32().Should().Be(0);
        }
    }

    private async Task SaveWeightAsync(decimal weight, DateOnly date, uint? version = null)
    {
        context.Response?.Dispose();
        context.Response = await context.Client.PutAsJsonAsync(
            $"/api/diary-profiles/{_profileId}/weights/{FormatRouteDate(date)}",
            new { weightKg = weight, version });
    }

    private static string FormatRouteDate(DateOnly date) =>
        date.ToString("yyyy-MM-dd", CultureInfo.InvariantCulture);

    private async Task<int> ReadStoredWeightCountAsync()
    {
        await using var scope = context.Services.CreateAsyncScope();
        return await scope.ServiceProvider.GetRequiredService<AppDbContext>().WeightRecords
            .CountAsync(record => record.ProfileId == _profileId);
    }

    private DateOnly PastDate() =>
        DateOnly.FromDateTime(context.Time.GetUtcNow().UtcDateTime).AddDays(-14);
}
