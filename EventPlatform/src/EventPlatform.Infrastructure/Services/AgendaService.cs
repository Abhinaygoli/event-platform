using EventPlatform.Application.DTOs.Agenda;
using EventPlatform.Application.DTOs.Common;
using EventPlatform.Application.Interfaces;
using EventPlatform.Domain.Entities;
using EventPlatform.Domain.Enums;
using EventPlatform.Infrastructure.Data;
using EventPlatform.Infrastructure.Helpers;
using Microsoft.EntityFrameworkCore;
using System;
using System.Collections.Generic;
using System.Linq;
using System.Text;
using System.Threading.Tasks;

namespace EventPlatform.Infrastructure.Services
{
    public class AgendaService : IAgendaService
    {
        private readonly AppDbContext _db;
        private readonly IRealtimePublisher _realtime;

        private readonly INotificationService _notifications;
        private static readonly int[] Milestones = { 10, 25, 50, 100 };

        /// <summary>Initializes agenda operations with persistence, realtime, and notification services.</summary>
        public AgendaService(AppDbContext db, IRealtimePublisher realtime, INotificationService notifications)
        {
            _db = db;
            _realtime = realtime;
            _notifications = notifications;
        }

        /// <summary>Returns the user's agenda entries within the requested UTC time range.</summary>
        public async Task<List<AgendaItemResponseDto>> GetMyAgendaAsync(Guid userId, DateTime fromUtc, DateTime toUtc, Guid? eventId)
        {
            return await UserAgenda(userId, eventId)
                .Where(a => a.Session.StartTime >= fromUtc && a.Session.StartTime < toUtc)
                .OrderBy(a => a.Session.StartTime)
                .ThenBy(a => a.Session.Title)
                .ThenBy(a => a.AddedAt)
                .ThenBy(a => a.Id)
                .Select(a => new AgendaItemResponseDto
                {
                    Id = a.Id,
                    SessionId = a.SessionId,
                    SessionTitle = a.Session.Title,
                    EventTitle = a.Session.Event.Title,
                    StartTime = a.Session.StartTime,
                    EndTime = a.Session.EndTime,
                    Room = a.Session.Room,
                    SpeakerName = a.Session.Speaker != null ? a.Session.Speaker.User.Name : null,
                    Status = a.Session.Status.ToString(),
                    AddedAt = a.AddedAt
                })
                .ToListAsync();
        }

        /// <summary>Summarizes the user's agenda by local calendar day.</summary>
        public async Task<List<AgendaDaySummaryDto>> GetAgendaDaysAsync(Guid userId, int tzOffsetMinutes, Guid? eventId)
        {
            var rows = await UserAgenda(userId, eventId)
                .GroupBy(a => a.Session.StartTime.AddMinutes(tzOffsetMinutes).Date)   // group by the user's local day
                .Select(g => new
                {
                    Day = g.Key,
                    Count = g.Count(),
                    Cancelled = g.Count(a => a.Session.Status == SessionStatus.Cancelled),
                    LastEnd = g.Max(a => a.Session.EndTime)
                })
                .OrderBy(x => x.Day)
                .ToListAsync();

            return rows.Select(r => new AgendaDaySummaryDto(
                r.Day.ToString("yyyy-MM-dd"), r.Count, r.Cancelled,
                DateTime.SpecifyKind(r.LastEnd, DateTimeKind.Utc))).ToList();
        }

        /// <summary>Returns events the user is registered for, with each event's agenda count.</summary>
        public async Task<List<AgendaEventOptionDto>> GetAgendaEventsAsync(Guid userId)
        {
            var events = await _db.Registrations.AsNoTracking()
                .Where(r => r.UserId == userId)
                .Select(r => new { r.EventId, r.Event.Title, r.Event.StartDate, r.Event.EndDate })
                .Distinct()
                .OrderBy(e => e.StartDate)
                .ThenBy(e => e.Title)
                .ThenBy(e => e.EventId)
                .ToListAsync();

            var agendaItemCounts = await _db.AgendaItems.AsNoTracking()
                .Where(a => a.UserId == userId)
                .GroupBy(a => a.Session.EventId)
                .Select(g => new { EventId = g.Key, Count = g.Count() })
                .ToListAsync();

            var countDict = agendaItemCounts.ToDictionary(x => x.EventId, x => x.Count);

            return events.Select(e => new AgendaEventOptionDto(
                e.EventId,
                e.Title,
                e.StartDate,
                e.EndDate,
                countDict.GetValueOrDefault(e.EventId, 0)
            )).ToList();
        }

        /// <summary>Adds a session to the user's agenda or restores its previously removed entry.</summary>
        public async Task<SessionSaveResponseDto> AddToAgendaAsync(Guid sessionId, Guid userId)
        {
            await SessionAccess.EnsureCanSaveSessionAsync(_db, sessionId, userId);

            var existing = await _db.AgendaItems
                .IgnoreQueryFilters()
                .FirstOrDefaultAsync(a => a.UserId == userId && a.SessionId == sessionId);

            // Already saved (for example from another tab): success, so the UI converges
            if (existing is { IsDeleted: false })
                return new SessionSaveResponseDto("Session is already in your agenda.", await AgendaCountAsync(sessionId));

            if (existing != null)
            {
                // Previously removed: restore it instead of inserting a new row
                existing.IsDeleted = false;
                existing.AddedAt = DateTime.UtcNow;
                existing.LastModified = DateTime.UtcNow;
            }
            else
            {
                _db.AgendaItems.Add(new AgendaItem { UserId = userId, SessionId = sessionId });
            }

            await _db.SaveChangesAsync();
            var count = await AgendaCountAsync(sessionId);
            if (Milestones.Contains(count))
                await _notifications.NotifySpeakerAgendaMilestoneAsync(sessionId, count);
            await SessionRealtime.PushCountsAsync(_db, _realtime, sessionId, count, null, userId, true);
            return new SessionSaveResponseDto("Session added to your agenda.", count);
        }

        /// <summary>Soft-deletes the user's agenda entry for a session, if present.</summary>
        public async Task<SessionSaveResponseDto> RemoveFromAgendaAsync(Guid sessionId, Guid userId)
        {
            var item = await _db.AgendaItems
                .FirstOrDefaultAsync(a => a.UserId == userId && a.SessionId == sessionId);

            if (item != null) 
            { 
                item.IsDeleted = true;
                item.LastModified = DateTime.UtcNow;
                await _db.SaveChangesAsync(); 
            }
            var count = await AgendaCountAsync(sessionId);
            if (item != null) await SessionRealtime.PushCountsAsync(_db, _realtime, sessionId, count, null, userId, false);
            return new SessionSaveResponseDto("Session removed from your agenda.", count);
        }

        /// <summary>Counts the user's active agenda entries, favorites, and registrations.</summary>
        public async Task<MyActivityCountsDto> GetMyActivityCountsAsync(Guid userId, CancellationToken ct = default)
        {
            // Awaited one after another on purpose: a DbContext instance does not support parallel queries.
            // The agenda count must follow the same rules as /api/agenda/days, because the client sums those day counts too.
            var agenda = await _db.AgendaItems.CountAsync(a => a.UserId == userId, ct);
            var favorites = await _db.Favorites.CountAsync(f => f.UserId == userId, ct);
            var registrations = await _db.Registrations.CountAsync(r => r.UserId == userId, ct);

            return new MyActivityCountsDto(agenda, favorites, registrations);
        }

        /// <summary>Builds the user's active agenda query, optionally restricted to one event.</summary>
        private IQueryable<AgendaItem> UserAgenda(Guid userId, Guid? eventId) =>
            _db.AgendaItems.AsNoTracking()
                .Where(a => a.UserId == userId && (eventId == null || a.Session.EventId == eventId));

        /// <summary>Counts active agenda entries for the session.</summary>
        private Task<int> AgendaCountAsync(Guid sessionId) =>
            _db.AgendaItems.CountAsync(a => a.SessionId == sessionId);
    }
}
