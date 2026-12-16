using EventPlatform.Application.Constants;
using EventPlatform.Application.Interfaces;
using EventPlatform.Domain.Enums;
using EventPlatform.Infrastructure.Data;
using Microsoft.EntityFrameworkCore;

namespace EventPlatform.API.BackgroundJobs
{
    public class SessionLifecycleService : BackgroundService
    {
        private static readonly TimeSpan Tick = TimeSpan.FromSeconds(30);
        private static readonly TimeSpan ReminderLead = TimeSpan.FromMinutes(15);
        private static readonly TimeSpan MaxCatchUp = TimeSpan.FromMinutes(2);   // never replay old events

        private readonly IServiceScopeFactory _scopes;
        private readonly IRealtimePublisher _realtime;
        private readonly ILogger<SessionLifecycleService> _logger;
        private DateTime _lastTick = DateTime.UtcNow;

        public SessionLifecycleService(IServiceScopeFactory scopes, IRealtimePublisher realtime, ILogger<SessionLifecycleService> logger)
        {
            _scopes = scopes; _realtime = realtime; _logger = logger;
        }

        protected override async Task ExecuteAsync(CancellationToken ct)
        {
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
            catch (OperationCanceledException) { /* shutting down */ }
        }

        private async Task RunOnceAsync(CancellationToken ct)
        {
            var now = DateTime.UtcNow;
            var from = _lastTick > now - MaxCatchUp ? _lastTick : now - MaxCatchUp;
            _lastTick = now;

            using var scope = _scopes.CreateScope();
            var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
            var notifications = scope.ServiceProvider.GetRequiredService<INotificationService>();

            // 1) Starting in ~15 minutes -> reminder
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

            // 2) Just started -> "now live" + refresh open pages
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

            // 3) Just ended -> refresh open pages (event page viewers + the speaker's My Sessions). No notification.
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
