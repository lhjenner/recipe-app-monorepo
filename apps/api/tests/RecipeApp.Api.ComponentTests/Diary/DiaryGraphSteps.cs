using System.Globalization;
using System.Net;
using System.Net.Http.Json;
using System.Text.Json;
using FluentAssertions;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using Reqnroll;
using RecipeApp.Api.ComponentTests.Auth;
using RecipeApp.Api.Diary;
using RecipeApp.Api.Infrastructure.Persistence;

namespace RecipeApp.Api.ComponentTests.Diary;

[Binding]
public sealed class DiaryGraphSteps(ApiAuthContext context)
{
    private Guid _firstProfileId;
    private Guid _secondProfileId;
    private Guid _anchorProfileId;
    private DateOnly _from;

    [When("the user creates graph profiles and records sample weights")]
    public async Task WhenTheUserCreatesGraphProfilesAndRecordsSampleWeights()
    {
        _firstProfileId = await CreateProfileAsync("Graph One");
        _secondProfileId = await CreateProfileAsync("Graph Two");
        _anchorProfileId = await CreateProfileAsync("Graph Anchors");
        _from = DateOnly.FromDateTime(context.Time.GetUtcNow().UtcDateTime).AddDays(-20);

        foreach (var (offset, kg) in new (int Offset, decimal Kg)[]
        {
            (0, 80m),
            (3, 79m),
            (4, 78m),
            (6, 77m)
        })
        {
            using var response = await context.Client.PutAsJsonAsync(
                $"/api/diary-profiles/{_firstProfileId}/weights/{FormatDate(_from.AddDays(offset))}",
                new { weightKg = kg, version = (uint?)null });
            response.StatusCode.Should().Be(HttpStatusCode.OK);
        }
        await SaveWeightAsync(_anchorProfileId, _from.AddDays(-7), 80m);
        await SaveWeightAsync(_anchorProfileId, _from.AddDays(3), 70m);

        await CreateMealAsync(_from.AddDays(1),
        [
            new(DiaryEntryKind.FreeText, null, null, "Known", """{"manualKcal":10}"""),
            new(DiaryEntryKind.FreeText, null, null, "Unknown", "{}")
        ]);
        await CreateMealAsync(_from.AddDays(3),
        [
            new(DiaryEntryKind.FreeText, null, null, "Unknown", "{}")
        ]);
    }

    [Then("the first profile graph contains the specified estimates")]
    public async Task ThenTheFirstProfileGraphContainsTheSpecifiedEstimates()
    {
        using var response = await GetWeightGraphAsync(_firstProfileId);
        response.StatusCode.Should().Be(HttpStatusCode.OK);
        using var graph = JsonDocument.Parse(await response.Content.ReadAsStringAsync());
        var points = graph.RootElement.GetProperty("points").EnumerateArray().ToArray();
        points.Should().HaveCount(7);
        points.Select(point => point.GetProperty("weightKg").GetDecimal())
            .Should().Equal(80m, 79.5m, 79.5m, 79m, 78m, 77.5m, 77m);
        points.Select(point => point.GetProperty("isEstimated").GetBoolean())
            .Should().Equal(false, true, true, false, false, true, false);
        points[^1].GetProperty("averageKg").GetDecimal().Should().Be(550.5m / 7m);
        points[^1].GetProperty("estimatedDays").GetInt32().Should().Be(3);
    }

    [Then("the second profile graph is empty")]
    public async Task ThenTheSecondProfileGraphIsEmpty()
    {
        using var response = await GetWeightGraphAsync(_secondProfileId);
        response.StatusCode.Should().Be(HttpStatusCode.OK);
        using var graph = JsonDocument.Parse(await response.Content.ReadAsStringAsync());
        graph.RootElement.GetProperty("profileId").GetGuid().Should().Be(_secondProfileId);
        graph.RootElement.GetProperty("points").GetArrayLength().Should().Be(0);
    }

    [Then("a narrow graph matches the wide graph's anchors and averages")]
    public async Task ThenANarrowGraphMatchesTheWideGraphsAnchorsAndAverages()
    {
        using var narrowResponse = await GetWeightGraphAsync(
            _anchorProfileId, _from, _from.AddDays(2));
        using var wideResponse = await GetWeightGraphAsync(
            _anchorProfileId, _from.AddDays(-2), _from.AddDays(4));
        narrowResponse.StatusCode.Should().Be(HttpStatusCode.OK);
        wideResponse.StatusCode.Should().Be(HttpStatusCode.OK);
        using var narrowGraph = JsonDocument.Parse(await narrowResponse.Content.ReadAsStringAsync());
        using var wideGraph = JsonDocument.Parse(await wideResponse.Content.ReadAsStringAsync());
        var narrowPoints = narrowGraph.RootElement.GetProperty("points").EnumerateArray().ToArray();
        var widePoints = wideGraph.RootElement.GetProperty("points").EnumerateArray().ToArray();
        narrowPoints.Should().HaveCount(3);
        widePoints.Should().HaveCount(6);
        for (var index = 0; index < narrowPoints.Length; index++)
        {
            var narrow = narrowPoints[index];
            var wide = widePoints[index + 2];
            narrow.GetProperty("weightKg").GetDecimal().Should().Be(75m);
            narrow.GetProperty("weightKg").GetDecimal().Should()
                .Be(wide.GetProperty("weightKg").GetDecimal());
            narrow.GetProperty("averageKg").GetDecimal().Should()
                .Be(wide.GetProperty("averageKg").GetDecimal());
            narrow.GetProperty("averageDays").GetInt32().Should()
                .Be(wide.GetProperty("averageDays").GetInt32());
            narrow.GetProperty("estimatedDays").GetInt32().Should().Be(7);
        }
    }

    [Then("the energy graph distinguishes partial, unknown, and unlogged days")]
    public async Task ThenTheEnergyGraphDistinguishesPartialUnknownAndUnloggedDays()
    {
        using var response = await context.Client.GetAsync(
            $"/api/diary-profiles/{_firstProfileId}/graphs?mode=energy&from={FormatDate(_from)}&to={FormatDate(_from.AddDays(6))}");
        response.StatusCode.Should().Be(HttpStatusCode.OK);
        using var graph = JsonDocument.Parse(await response.Content.ReadAsStringAsync());
        var points = graph.RootElement.GetProperty("points").EnumerateArray().ToArray();
        points.Should().HaveCount(2);
        ReadDate(points[0]).Should().Be(_from.AddDays(1));
        points[0].GetProperty("energyKcal").GetDecimal().Should().Be(10m);
        points[0].GetProperty("completeness").GetString().Should().Be("Partial");
        ReadDate(points[1]).Should().Be(_from.AddDays(3));
        points[1].GetProperty("energyKcal").ValueKind.Should().Be(JsonValueKind.Null);
        points[1].GetProperty("completeness").GetString().Should().Be("Unknown");
        points.Select(ReadDate)
            .Should().NotContain(_from.AddDays(2));
    }

    [Then("reversed graph ranges are rejected explicitly")]
    public async Task ThenReversedGraphRangesAreRejectedExplicitly()
    {
        using var response = await context.Client.GetAsync(
            $"/api/diary-profiles/{_firstProfileId}/graphs?mode=weight&from={FormatDate(_from.AddDays(1))}&to={FormatDate(_from)}");
        response.StatusCode.Should().Be(HttpStatusCode.BadRequest);
        using var problem = JsonDocument.Parse(await response.Content.ReadAsStringAsync());
        problem.RootElement.GetProperty("errors").TryGetProperty("from", out _).Should().BeTrue();
    }

    [Then("only the four actual weights are stored")]
    public async Task ThenOnlyTheFourActualWeightsAreStored()
    {
        await using var scope = context.Services.CreateAsyncScope();
        var records = await scope.ServiceProvider.GetRequiredService<AppDbContext>().WeightRecords
            .CountAsync(record => record.ProfileId == _firstProfileId
                || record.ProfileId == _secondProfileId
                || record.ProfileId == _anchorProfileId);
        records.Should().Be(6);
    }

    private async Task<Guid> CreateProfileAsync(string name)
    {
        using var response = await context.Client.PostAsJsonAsync(
            "/api/diary-profiles",
            new { displayName = name });
        response.StatusCode.Should().Be(HttpStatusCode.Created);
        using var document = JsonDocument.Parse(await response.Content.ReadAsStringAsync());
        return document.RootElement.GetProperty("id").GetGuid();
    }

    private async Task CreateMealAsync(DateOnly date, IReadOnlyList<DiaryEntryWriteRequest> entries)
    {
        using var response = await context.Client.PostAsJsonAsync(
            $"/api/diary-profiles/{_firstProfileId}/meals",
            new CreateDiaryMealRequest(Guid.NewGuid(), date, new TimeOnly(12, 0), entries));
        response.StatusCode.Should().Be(HttpStatusCode.Created);
    }

    private async Task SaveWeightAsync(Guid profileId, DateOnly date, decimal weightKg)
    {
        using var response = await context.Client.PutAsJsonAsync(
            $"/api/diary-profiles/{profileId}/weights/{FormatDate(date)}",
            new { weightKg, version = (uint?)null });
        response.StatusCode.Should().Be(HttpStatusCode.OK);
    }

    private Task<HttpResponseMessage> GetWeightGraphAsync(
        Guid profileId,
        DateOnly? from = null,
        DateOnly? to = null) =>
        context.Client.GetAsync(
            $"/api/diary-profiles/{profileId}/graphs?mode=weight&from={FormatDate(from ?? _from)}&to={FormatDate(to ?? _from.AddDays(6))}");

    private static string FormatDate(DateOnly date) =>
        date.ToString("yyyy-MM-dd", CultureInfo.InvariantCulture);

    private static DateOnly ReadDate(JsonElement point) =>
        DateOnly.ParseExact(point.GetProperty("date").GetString()!, "yyyy-MM-dd", CultureInfo.InvariantCulture);
}
