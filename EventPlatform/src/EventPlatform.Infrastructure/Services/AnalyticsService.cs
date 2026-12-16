using EventPlatform.Application.DTOs.Analytics;
using EventPlatform.Application.Interfaces;
using EventPlatform.Infrastructure.Data;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Caching.Memory;
using System;
using System.Collections.Generic;
using System.Linq;
using System.Text;
using System.Threading.Tasks;

namespace EventPlatform.Infrastructure.Services
{
    public class AnalyticsService : IAnalyticsService
    {
        private static readonly TimeSpan CacheDuration = TimeSpan.FromSeconds(60);
        private const int TopN = 10;
        private const int MinDays = 7;
        private const int MaxDays = 90;

        // UTC-12:00 .. UTC+14:00 covers every real-world offset.
        private const int MinOffsetMinutes = -720;
        private const int MaxOffsetMinutes = 840;

        private readonly AppDbContext _db;
        private readonly IMemoryCache _cache;

        public AnalyticsService(AppDbContext db, IMemoryCache cache)
        {
            _db = db;
            _cache = cache;
        }

        public async Task<AnalyticsOverviewDto> GetOverviewAsync(
            Guid? eventId, int days, int tzOffsetMinutes = 0, CancellationToken ct = default)
        {
            days = Math.Clamp(days, MinDays, MaxDays);
            tzOffsetMinutes = Math.Clamp(tzOffsetMinutes, MinOffsetMinutes, MaxOffsetMinutes);

            // The offset changes which bucket a registration lands in, so it is part of the key.
            var cacheKey = $"analytics:{eventId?.ToString() ?? "all"}:{days}:{tzOffsetMinutes}";

            var result = await _cache.GetOrCreateAsync(cacheKey, async entry =>
            {
                entry.AbsoluteExpirationRelativeToNow = CacheDuration;
                return await BuildOverviewAsync(eventId, days, TimeSpan.FromMinutes(tzOffsetMinutes), ct);
            });

            return result!;
        }

        private async Task<AnalyticsOverviewDto> BuildOverviewAsync(
            Guid? eventId, int days, TimeSpan clientOffset, CancellationToken ct)
        {
            // One query against the view. Fill rates, top favorites and the
            // summary totals are all derived from these rows in memory.
            // (Sequential awaits on purpose: DbContext is not thread-safe.)
            var sessions = await _db.SessionAnalytics
                .AsNoTracking()
                .Where(s => eventId == null || s.EventId == eventId)
                .ToListAsync(ct);

            var trend = await BuildRegistrationTrendAsync(eventId, days, clientOffset, ct);

            var fillRates = sessions
                .OrderByDescending(s => s.FillRate)
                .ThenByDescending(s => s.AgendaCount)
                .ThenBy(s => s.SessionTitle)
                .Take(TopN)
                .Select(s => new SessionFillRateDto(
                    s.SessionId, s.SessionTitle, s.EventTitle,
                    s.AgendaCount, s.MaxCapacity, s.FillRate))
                .ToList();

            var topFavorites = sessions
                .Where(s => s.FavoriteCount > 0)
                .OrderByDescending(s => s.FavoriteCount)
                .ThenBy(s => s.SessionTitle)
                .Take(TopN)
                .Select(s => new TopFavoriteDto(
                    s.SessionId, s.SessionTitle, s.EventTitle, s.FavoriteCount))
                .ToList();

            var summary = new AnalyticsSummaryDto(
                TotalRegistrations: trend.Sum(t => t.Count),
                TotalSessions: sessions.Count,
                TotalFavorites: sessions.Sum(s => s.FavoriteCount),
                AverageFillRate: sessions.Count == 0
                    ? 0m
                    : Math.Round(sessions.Average(s => s.FillRate), 1));

            // Event filter options travel with the overview, so the dashboard needs no extra API call.
            // (assumes the DbSet is named Events; the Event soft-delete filter applies automatically)
            var events = await _db.Events
                .AsNoTracking()
                .OrderBy(e => e.Title)
                .Select(e => new AnalyticsEventOptionDto(e.Id, e.Title))
                .ToListAsync(ct);

            return new AnalyticsOverviewDto(summary, trend, fillRates, topFavorites, events);
        }

        private async Task<List<RegistrationTrendPointDto>> BuildRegistrationTrendAsync(
            Guid? eventId, int days, TimeSpan clientOffset, CancellationToken ct)
        {
            // Everything stored and queried stays in UTC. The offset is used only to
            // decide which *calendar day* a UTC timestamp belongs to for this client.

            // "Today" on the client's wall clock, and the first day of the window.
            var todayLocal = DateOnly.FromDateTime(DateTime.UtcNow + clientOffset);
            var firstDayLocal = todayLocal.AddDays(-(days - 1));

            // Local midnight of the first day, converted back to UTC for the query.
            var startUtc = DateTime.SpecifyKind(
                firstDayLocal.ToDateTime(TimeOnly.MinValue) - clientOffset,
                DateTimeKind.Utc);

            // The Registration soft-delete filter is applied automatically.
            var registeredAt = await _db.Registrations
                .AsNoTracking()
                .Where(r => r.RegisteredAt >= startUtc)
                .Where(r => eventId == null || r.EventId == eventId)
                .Where(r => !r.Event.IsDeleted)
                .Select(r => r.RegisteredAt)
                .ToListAsync(ct);

            // Bucket by the client's local day
            var perDay = registeredAt
                .GroupBy(utc => DateOnly.FromDateTime(utc + clientOffset))
                .ToDictionary(g => g.Key, g => g.Count());

            // Gap-fill: every day in the window appears, with 0 when nothing happened.
            var points = new List<RegistrationTrendPointDto>(days);
            for (var d = firstDayLocal; d <= todayLocal; d = d.AddDays(1))
            {
                points.Add(new RegistrationTrendPointDto(d, perDay.GetValueOrDefault(d)));
            }

            return points;
        }
    }
}
