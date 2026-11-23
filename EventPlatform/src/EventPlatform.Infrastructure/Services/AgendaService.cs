using EventPlatform.Application.DTOs.Agenda;
using EventPlatform.Application.DTOs.Common;
using EventPlatform.Application.Interfaces;
using EventPlatform.Domain.Entities;
using EventPlatform.Infrastructure.Data;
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

        public AgendaService(AppDbContext db)
        {
            _db = db;
        }

        public async Task<List<AgendaItemResponseDto>> GetMyAgendaAsync(Guid userId, DateTime fromUtc, DateTime toUtc, Guid? eventId)
        {
            return await UserAgenda(userId, eventId)
                .Where(a => a.Session.StartTime >= fromUtc && a.Session.StartTime < toUtc)
                .OrderBy(a => a.Session.StartTime)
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
                    Status = a.Session.Status.ToString(),   // optional now; the UI computes status from dates
                    AddedAt = a.AddedAt
                })
                .ToListAsync();
        }

        public async Task<List<AgendaDaySummaryDto>> GetAgendaDaysAsync(Guid userId, int tzOffsetMinutes, Guid? eventId)
        {
            var rows = await UserAgenda(userId, eventId)
                .GroupBy(a => a.Session.StartTime.AddMinutes(tzOffsetMinutes).Date)   // group by the user's local day
                .Select(g => new { Day = g.Key, Count = g.Count(), LastEnd = g.Max(a => a.Session.EndTime) })
                .OrderBy(x => x.Day)
                .ToListAsync();

            return rows.Select(r => new AgendaDaySummaryDto(
                r.Day.ToString("yyyy-MM-dd"), r.Count,
                DateTime.SpecifyKind(r.LastEnd, DateTimeKind.Utc))).ToList();
        }

        public async Task<List<AgendaEventOptionDto>> GetAgendaEventsAsync(Guid userId)
        {
            // Fetch registrations and events
            var events = await _db.Registrations.AsNoTracking()
                .Where(r => r.UserId == userId)
                .Select(r => new { r.EventId, r.Event.Title, r.Event.StartDate, r.Event.EndDate })
                .Distinct()
                .OrderBy(e => e.StartDate)
                .ToListAsync();

            // Fetch agenda items count for this user
            //Instead of fetching session from _db we have already include session in agenda item so we can use that to get event id and count of agenda items for each event

            var agendaItemCounts = await _db.AgendaItems.AsNoTracking()
                .Where(a => a.UserId == userId)
                .GroupBy(a => a.Session.EventId)
                .Select(g => new { EventId = g.Key, Count = g.Count() })
                .ToListAsync();

            var countDict = agendaItemCounts.ToDictionary(x => x.EventId, x => x.Count);

            // Build result DTOs
            return events.Select(e => new AgendaEventOptionDto(
                e.EventId,
                e.Title,
                e.StartDate,
                e.EndDate,
                countDict.GetValueOrDefault(e.EventId, 0)
            )).ToList();
        }

        public async Task<MessageResponseDto> AddToAgendaAsync(Guid sessionId, Guid userId)
        {
            if (!await _db.Sessions.AnyAsync(s => s.Id == sessionId))
                throw new KeyNotFoundException("Session not found.");

            // Check including soft-deleted rows (IgnoreQueryFilters)
            var existing = await _db.AgendaItems
                .IgnoreQueryFilters()
                .FirstOrDefaultAsync(a => a.UserId == userId && a.SessionId == sessionId);

            if (existing != null)
            {
                if (!existing.IsDeleted)
                    throw new InvalidOperationException("Session already in your agenda.");

                // Previously removed — restore it instead of inserting new
                existing.IsDeleted = false;
                existing.AddedAt = DateTime.UtcNow;
                await _db.SaveChangesAsync();
                return new MessageResponseDto("Session added to your agenda.");
            }

            _db.AgendaItems.Add(new AgendaItem { UserId = userId, SessionId = sessionId });
            await _db.SaveChangesAsync();
            return new MessageResponseDto("Session added to your agenda.");
        }

        public async Task<MessageResponseDto> RemoveFromAgendaAsync(Guid sessionId, Guid userId)
        {
            var item = await _db.AgendaItems
                .FirstOrDefaultAsync(a => a.UserId == userId && a.SessionId == sessionId)
                ?? throw new KeyNotFoundException("Session not in your agenda.");

            //_db.AgendaItems.Remove(item);
            item.IsDeleted = true;
            await _db.SaveChangesAsync();
            return new MessageResponseDto("Session removed from your agenda.");
        }

        private IQueryable<AgendaItem> UserAgenda(Guid userId, Guid? eventId) =>
            _db.AgendaItems.AsNoTracking()
                .Where(a => a.UserId == userId && (eventId == null || a.Session.EventId == eventId));
    }
}
