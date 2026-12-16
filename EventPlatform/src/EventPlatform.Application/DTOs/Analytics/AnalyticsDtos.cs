using System;
using System.Collections.Generic;
using System.Linq;
using System.Text;
using System.Threading.Tasks;

namespace EventPlatform.Application.DTOs.Analytics
{
    /// <summary>Everything the Analytics section needs, in one payload.</summary>
    public record AnalyticsOverviewDto(
    AnalyticsSummaryDto Summary,
    IReadOnlyList<RegistrationTrendPointDto> RegistrationTrend,
    IReadOnlyList<SessionFillRateDto> SessionFillRates,
    IReadOnlyList<TopFavoriteDto> TopFavorites,
    IReadOnlyList<AnalyticsEventOptionDto> Events);

    /// <summary>Id + title of every event, for the dashboard's event filter.</summary>
    public record AnalyticsEventOptionDto(Guid Id, string Title);

    /// <param name="TotalRegistrations">Active registrations inside the selected date range.</param>
    /// <param name="TotalSessions">Sessions matching the event filter (not date-limited).</param>
    /// <param name="TotalFavorites">Active favorites across those sessions.</param>
    /// <param name="AverageFillRate">Mean fill rate (%) across those sessions, 1 decimal.</param>
    public record AnalyticsSummaryDto(
        int TotalRegistrations,
        int TotalSessions,
        int TotalFavorites,
        decimal AverageFillRate);

    /// <summary>One day of the trend line. Date is the IST calendar day.</summary>
    public record RegistrationTrendPointDto(DateOnly Date, int Count);

    public record SessionFillRateDto(
        Guid SessionId,
        string SessionTitle,
        string EventTitle,
        int AgendaCount,
        int MaxCapacity,
        decimal FillRate);

    public record TopFavoriteDto(
        Guid SessionId,
        string SessionTitle,
        string EventTitle,
        int FavoriteCount);
}
