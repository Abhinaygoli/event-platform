using EventPlatform.Application.Constants;
using EventPlatform.Application.DTOs.Notifications;
using EventPlatform.Application.Interfaces;
using EventPlatform.Domain.Entities;
using EventPlatform.Infrastructure.Data;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Logging;
using System;
using System.Collections.Generic;
using System.Linq;
using System.Text;
using System.Threading.Tasks;

namespace EventPlatform.Infrastructure.Services
{
    public class NotificationService : INotificationService
    {
        private readonly AppDbContext _db;
        private readonly IRealtimePublisher _realtime;
        private readonly ILogger<NotificationService> _logger;

        public NotificationService(AppDbContext db, IRealtimePublisher realtime, ILogger<NotificationService> logger)
        {
            _db = db; _realtime = realtime; _logger = logger;
        }

        public async Task<NotificationPageDto> GetMyAsync(Guid userId, int skip = 0, int take = 20)
        {
            // fetch one extra row so we know whether more exist, without a second COUNT query
            var rows = await _db.Notifications.AsNoTracking()
                .Where(n => n.UserId == userId)
                .OrderByDescending(n => n.CreatedAt).ThenByDescending(n => n.Id)   // Id breaks ties so paging is stable
                .Skip(skip).Take(take + 1)
                .Select(n => new NotificationDto(n.Id, n.Type, n.Message, n.EventId, n.SessionId, n.IsRead, n.CreatedAt))
                .ToListAsync();

            var hasMore = rows.Count > take;
            if (hasMore) rows.RemoveAt(rows.Count - 1);
            return new NotificationPageDto(rows, hasMore);
        }
        public Task<int> GetUnreadCountAsync(Guid userId) =>
            _db.Notifications.CountAsync(n => n.UserId == userId && !n.IsRead);

        public Task MarkReadAsync(Guid userId, Guid id) =>
            _db.Notifications.Where(n => n.Id == id && n.UserId == userId)
                .ExecuteUpdateAsync(s => s.SetProperty(n => n.IsRead, true));

        public Task MarkAllReadAsync(Guid userId) =>
            _db.Notifications.Where(n => n.UserId == userId && !n.IsRead)
                .ExecuteUpdateAsync(s => s.SetProperty(n => n.IsRead, true));

        public Task MarkUnreadAsync(Guid userId, Guid id) =>
            _db.Notifications.Where(n => n.Id == id && n.UserId == userId)
                .ExecuteUpdateAsync(s => s.SetProperty(n => n.IsRead, false));

        // "All" now means all, including notifications the user hasn't scrolled to yet
        public Task MarkAllUnreadAsync(Guid userId) =>
            _db.Notifications.Where(n => n.UserId == userId && n.IsRead)
                .ExecuteUpdateAsync(s => s.SetProperty(n => n.IsRead, false));

        public async Task NotifySessionAgendaUsersAsync(Guid sessionId, Guid eventId, string type, string message)
        {
            try
            {
                var userIds = await _db.AgendaItems.Where(a => a.SessionId == sessionId) //soft deleted agenda items are ignored
                    .Select(a => a.UserId).Distinct().ToListAsync();
                await CreateAndPushAsync(userIds, eventId, sessionId, type, message);
            }
            catch (Exception ex) { _logger.LogError(ex, "Failed to notify agenda users of session {SessionId}", sessionId); }
        }

        public async Task NotifyEventRegistrantsAsync(Guid eventId, string type, string message, Guid? sessionId = null)
        {
            try
            {
                var userIds = await _db.Registrations.Where(r => r.EventId == eventId)
                    .Select(r => r.UserId).Distinct().ToListAsync();
                await CreateAndPushAsync(userIds, eventId, sessionId, type, message);
            }
            catch (Exception ex) { _logger.LogError(ex, "Failed to notify registrants of event {EventId}", eventId); }
        }

        public async Task NotifyUsersAsync(IReadOnlyCollection<Guid> userIds, Guid? eventId, string type, string message)
        {
            try { await CreateAndPushAsync(userIds.ToList(), eventId, null, type, message); }
            catch (Exception ex) { _logger.LogError(ex, "Failed to notify users ({Type})", type); }
        }
        public async Task<int> SendEventAnnouncementAsync(Guid eventId, string message)
        {
            message = (message ?? "").Trim();
            if (message.Length == 0) throw new ArgumentException("Announcement message is required.");
            if (message.Length > 300) throw new ArgumentException("Announcement must be 300 characters or fewer.");

            var ev = await _db.Events.AsNoTracking().FirstOrDefaultAsync(e => e.Id == eventId)
                ?? throw new KeyNotFoundException("Event not found.");

            if (ev.EndDate < DateTime.UtcNow)
                throw new InvalidOperationException("Cannot send announcements for an event that has ended.");

            var userIds = await _db.Registrations
                .Where(r => r.EventId == eventId)
                .Select(r => r.UserId).Distinct().ToListAsync();

            if (userIds.Count == 0) return 0;

            await CreateAndPushAsync(userIds, eventId, null, NotificationTypes.Announcement, $"{ev.Title}: {message}");
            return userIds.Count;
        }

        private async Task CreateAndPushAsync(List<Guid> userIds, Guid? eventId, Guid? sessionId, string type, string message)
        {
            if (userIds.Count == 0) return;

            var now = DateTime.UtcNow;
            var rows = userIds.Select(uid => new Notification
            {
                Id = Guid.NewGuid(),
                UserId = uid,
                Type = type,
                Message = message,
                EventId = eventId,
                SessionId = sessionId,
                IsRead = false,
                CreatedAt = now
            }).ToList();

            _db.Notifications.AddRange(rows);
            await _db.SaveChangesAsync();

            foreach (var n in rows)
                await _realtime.PushNotificationAsync(n.UserId,
                    new NotificationDto(n.Id, n.Type, n.Message, n.EventId, n.SessionId, false, n.CreatedAt));
        }
    }
}
