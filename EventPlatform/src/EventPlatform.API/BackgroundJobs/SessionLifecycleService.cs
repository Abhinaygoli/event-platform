using EventPlatform.Application.Constants;
using EventPlatform.Application.Interfaces;
using EventPlatform.Domain.Enums;
using EventPlatform.Infrastructure.Data;
using EventPlatform.Infrastructure.Services;
using Microsoft.EntityFrameworkCore;
using System.Globalization;

namespace EventPlatform.API.BackgroundJobs
{
    public class SessionLifecycleService : BackgroundService
    {
        private static readonly TimeSpan Tick = TimeSpan.FromSeconds(30);
        private static readonly TimeSpan ReminderLead = LifecycleSchedule.ReminderLead;
        private static readonly TimeSpan MaxCatchUp = TimeSpan.FromMinutes(2);

        private readonly IServiceScopeFactory _scopes;
        private readonly IRealtimePublisher _realtime;
        private readonly ILifecycleSchedule _schedule;
        private readonly ILogger<SessionLifecycleService> _logger;
        private DateTime _lastTick = DateTime.UtcNow;

        /// <summary>Creates the periodic session lifecycle worker.</summary>
        public SessionLifecycleService(IServiceScopeFactory scopes, IRealtimePublisher realtime,
            ILifecycleSchedule schedule, ILogger<SessionLifecycleService> logger)
        {
            _scopes = scopes; _realtime = realtime; _schedule = schedule; _logger = logger;
        }

        /// <summary>Runs lifecycle checks on a fixed interval until the service is stopped.</summary>
        protected override async Task ExecuteAsync(CancellationToken ct)
        {
            // Sessions scheduled outside session hours before this process started (a wake-up or a deploy)
            try { await _schedule.LoadUpcomingAsync(ct); }
            catch (Exception ex) when (ex is not OperationCanceledException)
            {
                _logger.LogError(ex, "Could not load upcoming lifecycle wake points");
            }

            using var timer = new PeriodicTimer(Tick);
            try
            {
                while (await timer.WaitForNextTickAsync(ct))
                {
                    try { await RunOnceAsync(ct); }
                    catch (Exception ex) when (ex is not OperationCanceledException)
                    {
                        _logger.LogError(ex, "Session lifecycle tick failed");
                    }
                }
            }
            catch (OperationCanceledException) { }
        }

        /// <summary>Sends reminders and publishes updates for sessions that changed time state.</summary>
        private async Task RunOnceAsync(CancellationToken ct)
        {
            var now = DateTime.UtcNow;

            // Outside session hours, and not near an off-hours session: no database work at all,
            // so the database can scale to zero while the server stays awake.
            if (!_schedule.IsActive(now)) { _lastTick = now; return; }

            // Limit catch-up to avoid replaying notifications for sessions missed during a long pause.
            var from = _lastTick > now - MaxCatchUp ? _lastTick : now - MaxCatchUp;
            _lastTick = now;

            using var scope = _scopes.CreateScope();
            var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
            var notifications = scope.ServiceProvider.GetRequiredService<INotificationService>();

            var remFrom = from + ReminderLead;
            var remTo = now + ReminderLead;
            var reminders = await db.Sessions.AsNoTracking()
                .Where(s => s.Status != SessionStatus.Cancelled && s.StartTime > remFrom && s.StartTime <= remTo)
                .Select(s => new { s.Id, s.EventId, s.Title, s.Room })
                .ToListAsync(ct);

            foreach (var s in reminders)
            {
                var where = string.IsNullOrWhiteSpace(s.Room) ? "" : $" in {s.Room}";
                await notifications.NotifySessionAgendaUsersAsync(s.Id, s.EventId, NotificationTypes.SessionReminder,
                    $"Session \"{s.Title}\" starts in {(int)ReminderLead.TotalMinutes} minutes{where}.");
            }

            var started = await db.Sessions.AsNoTracking()
                .Where(s => s.Status != SessionStatus.Cancelled
                         && s.StartTime > from && s.StartTime <= now && s.EndTime > now)
                .Select(s => new { s.Id, s.EventId, s.Title, s.Room })
                .ToListAsync(ct);

            foreach (var s in started)
            {
                var where = string.IsNullOrWhiteSpace(s.Room) ? "" : $" in {s.Room}";
                await notifications.NotifySessionAgendaUsersAsync(s.Id, s.EventId, NotificationTypes.SessionLive,
                    $"Session \"{s.Title}\" is now live{where}.");
                await _realtime.PushSessionsChangedAsync(s.EventId, s.Id, "upcoming", "live");
            }

            var ended = await db.Sessions.AsNoTracking()
                .Where(s => s.Status != SessionStatus.Cancelled && s.EndTime > from && s.EndTime <= now)
                .Select(s => new { s.Id, s.EventId, SpeakerUserId = s.Speaker != null ? (Guid?)s.Speaker.UserId : null })
                .ToListAsync(ct);

            foreach (var s in ended)

            {
                await _realtime.PushSessionsChangedAsync(s.EventId, s.Id, "live", "past");
                if (s.SpeakerUserId.HasValue)
                    await _realtime.PushSpeakerSessionsChangedAsync(s.SpeakerUserId.Value, "live", "past");
            }
        }
    }
}
