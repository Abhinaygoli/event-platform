using EventPlatform.Application.Interfaces;
using EventPlatform.Domain.Enums;
using EventPlatform.Infrastructure.Data;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Logging;
using System;
using System.Collections.Generic;
using System.Globalization;
using System.Linq;
using System.Text;
using System.Threading.Tasks;

namespace EventPlatform.Infrastructure.Services
{
    /// <summary>
    /// Config (all optional; with no ActiveFrom/ActiveTo the job simply always runs):
    ///   Lifecycle:ActiveFrom / ActiveTo       e.g. "09:00" / "18:00", local time of day
    ///   Lifecycle:UtcOffsetMinutes            e.g. 330
    ///   Lifecycle:MaxExtraWakePointsPerDay    default 24 (about 8 off-hours sessions a day)
    /// </summary>
    public class LifecycleSchedule : ILifecycleSchedule
    {
        /// <summary>How long before a session starts its reminder goes out (the job uses the same value).</summary>
        public static readonly TimeSpan ReminderLead = TimeSpan.FromMinutes(15);

        // Wider than the job's 30 second tick, so at least one tick always lands inside the window.
        private static readonly TimeSpan Slack = TimeSpan.FromSeconds(45);

        private readonly IServiceScopeFactory _scopes;
        private readonly ILogger<LifecycleSchedule> _logger;
        private readonly TimeSpan? _from;
        private readonly TimeSpan? _to;
        private readonly TimeSpan _offset;
        private readonly int _maxPointsPerDay;

        private readonly object _gate = new();
        private readonly SortedSet<DateTime> _points = new();   // UTC, rounded to the minute

        public LifecycleSchedule(IServiceScopeFactory scopes, IConfiguration config, ILogger<LifecycleSchedule> logger)
        {
            _scopes = scopes;
            _logger = logger;
            _from = TimeSpan.TryParse(config["Lifecycle:ActiveFrom"], CultureInfo.InvariantCulture, out var f) ? f : null;
            _to = TimeSpan.TryParse(config["Lifecycle:ActiveTo"], CultureInfo.InvariantCulture, out var t) ? t : null;
            _offset = TimeSpan.FromMinutes(int.TryParse(config["Lifecycle:UtcOffsetMinutes"], out var m) ? m : 0);
            _maxPointsPerDay = int.TryParse(config["Lifecycle:MaxExtraWakePointsPerDay"], out var c) ? c : 24;
        }

        public bool IsActive(DateTime utcNow)
        {
            if (_from is null || _to is null) return true;   // no window configured: always run
            if (InBaseWindow(utcNow)) return true;

            lock (_gate)
            {
                // Remove any wake points that are already past, then check if the next one is within the slack window.
                while (_points.Count > 0 && _points.Min < utcNow - Slack)
                    _points.Remove(_points.Min);
                // The job is active if the next wake point is within the slack window.
                return _points.Count > 0 && _points.Min <= utcNow + Slack;
            }
        }

        public void Register(DateTime startUtc, DateTime endUtc)
        {
            if (_from is null || _to is null) return;

            var now = DateTime.UtcNow;

            // The three moments the job has to be awake for: the reminder, the start and the end.
            foreach (var raw in new[] { startUtc - ReminderLead, startUtc, endUtc })
            {
                var t = new DateTime(raw.Ticks - raw.Ticks % TimeSpan.TicksPerMinute, DateTimeKind.Utc);
                if (t < now - Slack || InBaseWindow(t)) continue;   // already past, or covered by the normal window

                lock (_gate)
                {
                    if (_points.Contains(t)) continue;

                    var day = (t + _offset).Date;
                    var used = _points.Count(p => (p + _offset).Date == day);
                    if (used >= _maxPointsPerDay)
                    {
                        _logger.LogWarning(
                            "Lifecycle wake point for {Time:u} skipped: {Max} extra wake points already registered for that day",
                            t, _maxPointsPerDay);
                        continue;
                    }

                    _points.Add(t);
                    _logger.LogInformation("Lifecycle wake point registered for {Time:u}", t);
                }
            }
        }

        public async Task LoadUpcomingAsync(CancellationToken ct)
        {
            if (_from is null || _to is null) return;

            using var scope = _scopes.CreateScope();
            var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();

            var now = DateTime.UtcNow;
            var horizon = now.AddDays(14);

            var upcoming = await db.Sessions.AsNoTracking()
                .Where(s => s.Status != SessionStatus.Cancelled && s.EndTime > now && s.StartTime < horizon)
                .Select(s => new { s.StartTime, s.EndTime })
                .ToListAsync(ct);

            foreach (var s in upcoming) Register(s.StartTime, s.EndTime);

            int count;
            lock (_gate) count = _points.Count;
            _logger.LogInformation("Lifecycle schedule loaded: {Count} extra wake points for the next 14 days", count);
        }

        private bool InBaseWindow(DateTime utc)
        {
            var local = (utc + _offset).TimeOfDay;
            return _from!.Value <= _to!.Value
                ? local >= _from.Value && local < _to.Value
                : local >= _from.Value || local < _to.Value;   // window crossing midnight
        }
    }
}
