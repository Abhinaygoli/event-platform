using EventPlatform.Application.Constants;
using EventPlatform.Application.CustomExceptions;
using EventPlatform.Application.DTOs.Admin;
using EventPlatform.Application.DTOs.Common;
using EventPlatform.Application.DTOs.Events;
using EventPlatform.Application.DTOs.Registrations;
using EventPlatform.Application.DTOs.Sessions;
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
using static Microsoft.EntityFrameworkCore.DbLoggerCategory;

namespace EventPlatform.Infrastructure.Services
{
    public class EventService : IEventService
    {
        private readonly AppDbContext _db;
        private readonly INotificationService _notifications;
        private readonly IRealtimePublisher _realtime;

        public EventService(AppDbContext db, INotificationService notifications, IRealtimePublisher realtime)
        {
            _db = db;
            _notifications = notifications;
            _realtime = realtime;
        }

        // ── Get all events (paged) ────────────────────────────────
        public async Task<PagedResultDto<EventResponseDto>> GetAllAsync(
            int page, int pageSize, Guid? currentUserId, string? status, string? searchKey)
        {
            page = Math.Max(1, page);
            pageSize = Math.Clamp(pageSize, 1, 50);
            var query = _db.Events.AsNoTracking();

            var total = await query.CountAsync();
            var sessionsCount = await query.Select(e => e.Sessions.Count).ToListAsync();

            query = ApplyEventFilters(query, status, searchKey);

            var eventsCount = await query.CountAsync();

            var rows = await OrderEvents(query)
                .Skip((page - 1) * pageSize)
                .Take(pageSize)
                .Select(e => new
                {
                    Event = e,
                    SessionCount = e.Sessions.Count(),
                    RegistrationCount = e.Registrations.Count()
                })
                .ToListAsync();

            // get registered event IDs for current user
            // which of THIS page's events the current user is registered for
            HashSet<Guid> registeredIds = new();
            if (currentUserId.HasValue)
            {
                var pageIds = rows.Select(r => r.Event.Id).ToList();
                registeredIds = (await _db.Registrations
                    .Where(r => r.UserId == currentUserId.Value && pageIds.Contains(r.EventId))
                    .Select(r => r.EventId)
                    .ToListAsync()).ToHashSet();
            }

            return new PagedResultDto<EventResponseDto>
            {
                Items = rows.Select(r => MapToDto(r.Event, registeredIds.Contains(r.Event.Id),
                                                  r.SessionCount, r.RegistrationCount)).ToList(),
                TotalCount = total,
                SessionsCount = sessionsCount.Sum(),
                CurrentCount = eventsCount,
                Page = page,
                PageSize = pageSize,
                TotalPages = (int)Math.Ceiling(eventsCount / (double)pageSize)
            };
        }

        // ── Get attendee's registered events (paged) ──────────────

        public async Task<PagedResultDto<EventResponseDto>> GetAttendeeRegisteredEventsAsync(
            int page, int pageSize, Guid userId, string? status, string? searchKey)
        {
            page = Math.Max(1, page);
            pageSize = Math.Clamp(pageSize, 1, 50);

            var query = _db.Events.AsNoTracking()
                .Where(e => e.Registrations.Any(r => r.UserId == userId));

            var total = await query.CountAsync();      // all the user's registered events, before tab and search

            if (total == 0)
            {
                return new PagedResultDto<EventResponseDto>
                {
                    Items = new List<EventResponseDto>(),
                    TotalCount = 0,
                    CurrentCount = 0,
                    Page = page,
                    PageSize = pageSize,
                    TotalPages = 0
                };
            }

            query = ApplyEventFilters(query, status, searchKey);

            var filteredCount = await query.CountAsync();

            var rows = await OrderEvents(query)
                .Skip((page - 1) * pageSize)
                .Take(pageSize)
                .Select(e => new
                {
                    Event = e,
                    SessionCount = e.Sessions.Count(),
                    RegistrationCount = e.Registrations.Count()
                })
                .ToListAsync();

            return new PagedResultDto<EventResponseDto>
            {
                Items = rows.Select(r => MapToDto(r.Event, true, r.SessionCount, r.RegistrationCount)).ToList(),
                TotalCount = total,
                SessionsCount = rows.Sum(r => r.SessionCount),
                CurrentCount = filteredCount,
                Page = page,
                PageSize = pageSize,
                TotalPages = (int)Math.Ceiling(filteredCount / (double)pageSize)
            };
        }

        // ── Get all event summaries (public) ───────────────────────
        //public async Task<List<EventSummaryDto>> GetAllSummariesAsync()
        //{
        //    var events = await _db.Events
        //        .AsNoTracking()
        //        .Select(e => new EventSummaryDto
        //        {
        //            Id = e.Id,
        //            Title = e.Title
        //        })
        //        .ToListAsync();
        //    return events;
        //}

        // ── Get single event ──────────────────────────────────────
        public async Task<EventResponseDto> GetByIdAsync(Guid id, Guid? currentUserId)
        {
            var uid = currentUserId ?? Guid.Empty;     // Guid.Empty never matches a real user

            var row = await _db.Events.AsNoTracking()
                .Where(e => e.Id == id)
                .Select(e => new
                {
                    Event = e,
                    SessionCount = e.Sessions.Count(),
                    RegistrationCount = e.Registrations.Count(),
                    IsRegistered = e.Registrations.Any(r => r.UserId == uid)
                })
                .FirstOrDefaultAsync()
                ?? throw new KeyNotFoundException("Event not found.");

            return MapToDto(row.Event, row.IsRegistered, row.SessionCount, row.RegistrationCount);
        }

        // ── Create event (Admin) ──────────────────────────────────
        public async Task<EventResponseDto> CreateAsync(CreateEventDto dto, Guid adminId)
        {

            ValidateEventFields(dto.Title, dto.Description, dto.Location, dto.StartDate, dto.EndDate);

            if (dto.StartDate < DateTime.UtcNow)
            {
                throw new ArgumentException(
                    "Start date cannot be in the past.");
            }

            var ev = new Event
            {
                Title = dto.Title.Trim(),
                Description = dto.Description,
                StartDate = dto.StartDate,
                EndDate = dto.EndDate,
                Location = dto.Location,
                BannerUrl = dto.BannerUrl,
                CreatedBy = adminId
            };

            _db.Events.Add(ev);
            await _db.SaveChangesAsync();
            return MapToDto(ev, false);
        }

        // ── Update event (Admin) ──────────────────────────────────
        public async Task<EventResponseDto> UpdateAsync(Guid id, UpdateEventDto dto, Guid adminId)
        {
            var ev = await _db.Events
                .FirstOrDefaultAsync(e => e.Id == id)
                ?? throw new KeyNotFoundException("Event not found.");

            var now = DateTime.UtcNow;
            var eventStatus =
                now < ev.StartDate ? "upcoming" :
                now <= ev.EndDate ? "live" :
                                     "past";

            ValidateEventFields(dto.Title, dto.Description, dto.Location, dto.StartDate, dto.EndDate);

            // ---- Status-gated field restrictions ----

            bool locked = eventStatus is "live" or "past";
            bool isUpcoming = eventStatus == "upcoming";

            if (locked && (dto.StartDate != ev.StartDate || dto.EndDate != ev.EndDate))
                throw new InvalidOperationException(
                    $"Cannot change event dates once the event is {eventStatus}.");

            if (locked && dto.Location != ev.Location)
                throw new InvalidOperationException(
                    $"Cannot change the location once the event is {eventStatus}.");

            if (eventStatus == "past" && dto.Title.Trim() != ev.Title)
                throw new InvalidOperationException("Cannot change the title after the event has ended.");

            //if(isUpcoming && ev.EndDate > dto.EndDate)
            //    throw new InvalidOperationException("End date cannot be earlier than the original end date.");

            if(isUpcoming && dto.StartDate <= DateTime.UtcNow)
                throw new InvalidOperationException("Start date cannot be in the past.");
            var cancelledSessions = new List<(Guid Id, string Title)>();
            if (!locked && (dto.StartDate != ev.StartDate || dto.EndDate != ev.EndDate))
            {
                var conflictingSessions = await _db.Sessions
                    .Where(s => s.EventId == ev.Id &&
                                (s.StartTime < dto.StartDate || s.EndTime > dto.EndDate) && s.Status != SessionStatus.Cancelled)
                    .Select(s => new { s.Id, s.Title, s.StartTime, s.EndTime })
                    .ToListAsync();

                if (conflictingSessions.Any() && !dto.ForceResolveSessionConflicts)
                {
                    // 409-style structured response, not a generic exception —
                    // the frontend needs the list to show the admin, not just an error string.
                    throw new SessionDateConflictException(conflictingSessions.Select(c => new ConflictingSessionInfo(c.Id, c.Title, c.StartTime, c.EndTime)).ToList());
                }

                if (conflictingSessions.Any() && dto.ForceResolveSessionConflicts)
                {
                    // Explicit opt-in: admin has seen the list and chosen to proceed.
                    // Cancel the affected sessions rather than silently retiming them —
                    // retiming assumes a new time the admin never chose.
                    foreach (var s in await _db.Sessions
                        .Where(s => conflictingSessions.Select(c => c.Id).Contains(s.Id))
                        .ToListAsync())
                    {
                        s.Status = SessionStatus.Cancelled; // adjust to your actual status mechanism
                        cancelledSessions.Add((s.Id, s.Title));
                    }
                }
            }
            var detailsChanged = dto.StartDate != ev.StartDate || dto.EndDate != ev.EndDate || dto.Location != ev.Location;
            // ---- Apply only what's allowed ----

            if (eventStatus != "past")
                ev.Title = dto.Title.Trim();

            ev.Description = dto.Description;   // always editable
            ev.BannerUrl = dto.BannerUrl;        // always editable

            if (!locked)
            {
                ev.StartDate = dto.StartDate;
                ev.EndDate = dto.EndDate;
                ev.Location = dto.Location;
            }
            ev.LastModified = DateTime.UtcNow;
            await _db.SaveChangesAsync();
            // sessions cancelled by the date change: tell the people who had them in their agenda
            foreach (var cs in cancelledSessions)
                await _notifications.NotifySessionAgendaUsersAsync(cs.Id, ev.Id,
                    NotificationTypes.SessionCancelled, $"Session \"{cs.Title}\" has been cancelled.");

            foreach (var cs in cancelledSessions)
                await _realtime.PushSessionsChangedAsync(ev.Id, cs.Id, "upcoming", "cancelled");
            // if the event's dates or location changed, notify all registrants
            if (detailsChanged)
                await _notifications.NotifyEventRegistrantsAsync(ev.Id,
                    NotificationTypes.EventUpdated, $"Event \"{ev.Title}\" has new dates or location.");
            return MapToDto(ev, false, await _db.Sessions.CountAsync(s => s.EventId == id),await RegistrationCountAsync(id));
        }

        // ── Delete event — FULL CASCADE SOFT DELETE (Admin) ──────────────────────────────────
        public async Task DeleteAsync(Guid id)
        {
            var ev = await _db.Events
            .Include(e => e.Sessions)
                .ThenInclude(s => s.AgendaItems)
            .Include(e => e.Sessions)
                .ThenInclude(s => s.Favorites)
            .Include(e => e.Registrations)
            .FirstOrDefaultAsync(e => e.Id == id)
            ?? throw new KeyNotFoundException("Event not found.");

            var now = DateTime.UtcNow;
            var eventStatus = GetDynamicStatus(ev);

            if (eventStatus == EventStatus.Completed || eventStatus == EventStatus.Live)
                throw new InvalidOperationException(
                    $"Cannot delete an event that is {eventStatus}.");

            var registrantIds = ev.Registrations.Select(r => r.UserId).Distinct().ToList();
            // Mark the event itself
            ev.IsDeleted = true;

            // Mark all registrations for this event
            foreach (var registration in ev.Registrations)
            {
                registration.IsDeleted = true;
                registration.LastModified = DateTime.UtcNow;
            }

            // Cascade each session using the SHARED helper —
            // the exact same logic SessionService.DeleteAsync uses
            foreach (var session in ev.Sessions)
                SessionCascadeHelper.MarkSessionDeleted(session);
            ev.LastModified = DateTime.UtcNow;
            await _db.SaveChangesAsync();
            await _notifications.NotifyUsersAsync(registrantIds, null,
                NotificationTypes.EventCancelled, $"Event \"{ev.Title}\" has been cancelled.");
        }

        // ── Register attendee to event ────────────────────────────
        public async Task<EventRegistrationResponseDto> RegisterAsync(Guid eventId, Guid userId)
        {
            var ev = await _db.Events.AsNoTracking()
                .Where(e => e.Id == eventId)
                .Select(e => new { e.EndDate })
                .FirstOrDefaultAsync()
                ?? throw new KeyNotFoundException("Event not found.");

            if (DateTime.UtcNow > ev.EndDate)
                throw new InvalidOperationException("Registration closed. Event already completed.");

            var existing = await _db.Registrations
                .IgnoreQueryFilters()
                .FirstOrDefaultAsync(r => r.UserId == userId && r.EventId == eventId);

            // Already registered (for example from another tab): success, so the UI converges
            if (existing is { IsDeleted: false })
                return new EventRegistrationResponseDto("You are already registered for this event.", await RegistrationCountAsync(eventId));

            if (existing != null)
            {
                existing.IsDeleted = false;
                existing.RegisteredAt = DateTime.UtcNow;
                existing.LastModified = DateTime.UtcNow;
            }
            else
            {
                _db.Registrations.Add(new Registration { UserId = userId, EventId = eventId });
            }

            await _db.SaveChangesAsync();
            return new EventRegistrationResponseDto("Successfully registered for event.", await RegistrationCountAsync(eventId));
        }

        // ── Unregister attendee from event ────────────────────────
        public async Task<EventRegistrationResponseDto> UnregisterAsync(Guid eventId, Guid userId)
        {
            var reg = await _db.Registrations
                .FirstOrDefaultAsync(r => r.UserId == userId && r.EventId == eventId);

            if (reg != null)                      // already unregistered elsewhere: still a success
            {
                var agenda = await _db.AgendaItems
                    .Where(a => a.UserId == userId && a.Session.EventId == eventId).ToListAsync();
                var favs = await _db.Favorites
                    .Where(f => f.UserId == userId && f.Session.EventId == eventId).ToListAsync();
                foreach (var a in agenda) 
                { 
                    a.IsDeleted = true;
                    a.LastModified = DateTime.UtcNow;
                }
                foreach (var f in favs) 
                { 
                    f.IsDeleted = true;
                    f.LastModified = DateTime.UtcNow;
                }

                reg.IsDeleted = true;
                reg.LastModified = DateTime.UtcNow;
                await _db.SaveChangesAsync();
            }
            return new EventRegistrationResponseDto("Successfully unregistered from event.", await RegistrationCountAsync(eventId));
        }

        public async Task<EventLocateDto?> LocateEventsAsync(Guid eventId, string status, int pageSize, string searchKey)
        {
            pageSize = Math.Clamp(pageSize, 1, 50);

            var target = await _db.Events
                .AsNoTracking()
                .Where(e => e.Id == eventId)
                .Select(e => new { e.Id, e.StartDate, e.Title, e.EndDate, e.CreatedAt })
                .FirstOrDefaultAsync();

            if (target == null)
                return null;

            var query = ApplyEventFilters(_db.Events.AsNoTracking(), status, searchKey);
            var matchesSearch = await query.AnyAsync(e => e.Id == eventId);

            // position within the search results if it matches, otherwise within the whole tab
            if (!matchesSearch)
            {
                query = ApplyEventFilters(_db.Events.AsNoTracking(), status, null);
                // The search text hides it. Is it at least in this tab?
                if (!await query.AnyAsync(e => e.Id == eventId))
                    return null;                              // not in this tab either: nothing to locate (same as before)
            }

            //query = query.OrderBy(e => e.StartDate).ThenBy(e => e.Title);
            //var countBefore = await query
            //    .Where(e =>
            //        e.StartDate < target.StartDate ||
            //        (e.StartDate == target.StartDate &&
            //         string.Compare(e.Title, target.Title) < 0))
            //    .CountAsync();
            // events that sort strictly before the target on (StartDate, Title, CreatedAt)
            // events that sort strictly before the target, in the same order as the list
            var countBefore = await query.CountAsync(e =>
                e.StartDate < target.StartDate ||
                (e.StartDate == target.StartDate && string.Compare(e.Title, target.Title) < 0) ||
                (e.StartDate == target.StartDate && e.Title == target.Title && e.CreatedAt < target.CreatedAt));

            var page = (countBefore / pageSize) + 1;

            return new EventLocateDto
            {
                EventId = target.Id,
                Page = page,
                PageSize = pageSize,
                MatchesSearch = matchesSearch
            };
        }

        public async Task<AdminActivityCountDto> GetSummaryAsync()
        {
            // one DbContext can't run queries in parallel, so these run one after another
            var events = await _db.Events.CountAsync();
            var sessions = await _db.Sessions.CountAsync();
            var speakers = await _db.Speakers.CountAsync();
            return new AdminActivityCountDto(events, sessions, speakers);
        }

        // Same expression GetByEventAsync uses for attendees, so the numbers agree
        private Task<int> RegistrationCountAsync(Guid eventId) =>
            _db.Registrations.Where(r => r.EventId == eventId).Select(r => r.UserId).Distinct().CountAsync();

        // ── Mapping helper ────────────────────────────────────────
        private static EventResponseDto MapToDto(Event ev, bool isRegistered, int? sessionCount = null, int? registrationCount = null) => new()
        {
            Id = ev.Id,
            Title = ev.Title,
            Description = ev.Description,
            StartDate = ev.StartDate,
            EndDate = ev.EndDate,
            Status = GetDynamicStatus(ev).ToString(),
            Location = ev.Location,
            BannerUrl = ev.BannerUrl,
            CreatedBy = ev.CreatedBy,
            CreatedAt = ev.CreatedAt,
            SessionCount = sessionCount ?? ev.Sessions?.Count ?? 0,
            RegistrationCount = registrationCount ?? ev.Registrations?.Count ?? 0,
            IsRegistered = isRegistered
        };

        private static EventStatus GetDynamicStatus(Event ev)
        {
            var now = DateTime.UtcNow;

            // Event hasn't started yet
            if (now < ev.StartDate)
                return EventStatus.Upcoming;

            // Event is currently running
            if (now >= ev.StartDate && now <= ev.EndDate)
                return EventStatus.Live;

            // Event has finished
            return EventStatus.Completed;
        }

        private static IQueryable<Event> ApplyEventFilters(IQueryable<Event> query, string? status, string? searchKey)
        {
            if (!string.IsNullOrEmpty(status))
            {
                var now = DateTime.UtcNow;
                if (status == "upcoming") query = query.Where(e => e.StartDate > now);
                if (status == "past") query = query.Where(e => e.EndDate < now);
                if (status == "live") query = query.Where(e => e.StartDate <= now && e.EndDate >= now);
            }

            if (!string.IsNullOrWhiteSpace(searchKey))
            {
                var key = searchKey.Trim().ToLower();
                query = query.Where(e =>
                    EF.Functions.Like(e.Title.ToLower(), $"%{key}%")
                    || (e.Description != null && EF.Functions.Like(e.Description.ToLower(), $"%{key}%")));
            }
            return query;
        }

        private static void ValidateEventFields(string? title, string? description, string? location, DateTime startDate, DateTime endDate)
        {
            var missing = new List<string>();
            if (string.IsNullOrWhiteSpace(title)) missing.Add("Title");
            if (string.IsNullOrWhiteSpace(description)) missing.Add("Description");
            if (string.IsNullOrWhiteSpace(location)) missing.Add("Location");
            if (startDate == default || string.IsNullOrEmpty(startDate.ToString())) missing.Add("Start date");
            if (endDate == default || string.IsNullOrEmpty(endDate.ToString())) missing.Add("End date");

            if (missing.Count > 0)
                throw new ArgumentException(
                    $"Please fill in the following required field(s): {string.Join(", ", missing)}.");

            if (endDate <= startDate)
                throw new ArgumentException("End date must be after start date.");
        }

        private static IOrderedQueryable<Event> OrderEvents(IQueryable<Event> q) =>
            q.OrderBy(e => e.StartDate)
             .ThenBy(e => e.Title)
             .ThenBy(e => e.CreatedAt);     // same date and title: oldest first
    }
}
