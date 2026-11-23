using EventPlatform.Application.DTOs.Common;
using EventPlatform.Application.DTOs.Events;
using EventPlatform.Application.DTOs.Sessions;
using EventPlatform.Application.Interfaces;
using EventPlatform.Domain.Entities;
using EventPlatform.Domain.Enums;
using EventPlatform.Infrastructure.Data;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Storage.ValueConversion.Internal;
using System;
using System.Collections.Generic;
using System.Linq;
using System.Net.Sockets;
using System.Reflection.Metadata;
using System.Text;
using System.Threading.Tasks;
using EventPlatform.Application.CustomExceptions;

namespace EventPlatform.Infrastructure.Services
{
    public class EventService : IEventService
    {
        private readonly AppDbContext _db;

        public EventService(AppDbContext db)
        {
            _db = db;
        }

        // ── Get all events (paged) ────────────────────────────────
        public async Task<PagedResultDto<EventResponseDto>> GetAllAsync(
            int page, int pageSize, Guid? currentUserId, string? status, string? searchKey)
        {
            page = Math.Max(1, page);
            pageSize = Math.Clamp(pageSize, 1, 50);
            var query = _db.Events
                .Include(e => e.Sessions)
                .Include(e => e.Registrations)
                .AsNoTracking();

            var total = await query.CountAsync();
            var sessionsCount = await query.Select(e => e.Sessions.Count).ToListAsync();

            // Apply status filter
            if (!string.IsNullOrEmpty(status))
            {
                var now = DateTime.UtcNow;
                if (status == "upcoming")
                {
                    query = query.Where(e => e.StartDate > now);
                }
                if (status == "past")
                {
                    query = query.Where(e => e.EndDate < now);
                }
                if (status == "live")
                {
                    query = query.Where(e => e.StartDate <= now && e.EndDate >= now);
                }
            }

            // Apply case-insensitive search filter (matches Title or Description)
            if (!string.IsNullOrWhiteSpace(searchKey))
            {
                var key = searchKey.Trim().ToLower();
                query = query.Where(e =>
                    EF.Functions.Like(e.Title.ToLower(), $"%{key}%")
                    || (e.Description != null && EF.Functions.Like(e.Description.ToLower(), $"%{key}%"))
                );
            }

            var eventsCount = await query.CountAsync();
            var sessionsCount1 = await query.Select(e => e.Sessions.Count).ToListAsync();

            var events = await query
                .OrderBy(e => e.StartDate)
                .ThenBy(e => e.Title)
                .Skip((page - 1) * pageSize)
                .Take(pageSize)
                .ToListAsync();

            // get registered event IDs for current user
            HashSet<Guid> registeredIds = new();
            if (currentUserId.HasValue)
            {
                registeredIds = (await _db.Registrations
                    .Where(r => r.UserId == currentUserId.Value)
                    .Select(r => r.EventId)
                    .ToListAsync()).ToHashSet();
            }

            return new PagedResultDto<EventResponseDto>
            {
                Items = events.Select(e => MapToDto(e, registeredIds.Contains(e.Id))).ToList(),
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

            // Get all event IDs registered by the user
            var registeredEventIds = await _db.Registrations
                .Where(r => r.UserId == userId)
                .Select(r => r.EventId)
                .ToListAsync();

            if (registeredEventIds.Count == 0)
            {
                return new PagedResultDto<EventResponseDto>
                {
                    Items = new List<EventResponseDto>(),
                    TotalCount = 0,
                    SessionsCount = 0,
                    CurrentCount = 0,
                    Page = page,
                    PageSize = pageSize,
                    TotalPages = 0
                };
            }

            // Query only events the user is registered for
            var query = _db.Events
                .Where(e => registeredEventIds.Contains(e.Id))
                .Include(e => e.Sessions)
                .Include(e => e.Registrations)
                .AsNoTracking();

            // Apply status filter
            if (!string.IsNullOrEmpty(status))
            {
                var now = DateTime.UtcNow;
                if (status == "upcoming")
                {
                    query = query.Where(e => e.StartDate > now);
                }
                if (status == "past")
                {
                    query = query.Where(e => e.EndDate < now);
                }
                if (status == "live")
                {
                    query = query.Where(e => e.StartDate <= now && e.EndDate >= now);
                }
            }

            // Apply case-insensitive search filter (matches Title or Description)
            if (!string.IsNullOrWhiteSpace(searchKey))
            {
                var key = searchKey.Trim().ToLower();
                query = query.Where(e =>
                    EF.Functions.Like(e.Title.ToLower(), $"%{key}%")
                    || (e.Description != null && EF.Functions.Like(e.Description.ToLower(), $"%{key}%"))
                );
            }

            var filteredCount = await query.CountAsync();

            var events = await query
                .OrderBy(e => e.StartDate)
                .ThenBy(e => e.Title)
                .Skip((page - 1) * pageSize)
                .Take(pageSize)
                .ToListAsync();

            return new PagedResultDto<EventResponseDto>
            {
                Items = events.Select(e => MapToDto(e, true)).ToList(), // Always true since filtered to registered events only
                TotalCount = registeredEventIds.Count,
                SessionsCount = events.Sum(e => e.Sessions?.Count ?? 0),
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
            var ev = await _db.Events
                .Include(e => e.Sessions)
                .Include(e => e.Registrations)
                .AsNoTracking()
                .FirstOrDefaultAsync(e => e.Id == id)
                ?? throw new KeyNotFoundException("Event not found.");

            bool isRegistered = currentUserId.HasValue &&
                ev.Registrations.Any(r => r.UserId == currentUserId.Value);

            return MapToDto(ev, isRegistered);
        }

        // ── Create event (Admin) ──────────────────────────────────
        public async Task<EventResponseDto> CreateAsync(CreateEventDto dto, Guid adminId)
        {

            var missingFields = new List<string>();

            if (string.IsNullOrWhiteSpace(dto.Title))
                missingFields.Add("Title");

            if (string.IsNullOrWhiteSpace(dto.Description))
                missingFields.Add("Description");

            if (string.IsNullOrWhiteSpace(dto.Location))
                missingFields.Add("Location");

            if (dto.StartDate == default || string.IsNullOrEmpty(dto.StartDate.ToString()))
                missingFields.Add("Start date");

            if (dto.EndDate == default || string.IsNullOrEmpty(dto.EndDate.ToString()))
                missingFields.Add("End date");

            if (missingFields.Any())
            {
                throw new ArgumentException(
                    $"Please fill in the following required field(s): {string.Join(", ", missingFields)}.");
            }

            if (dto.EndDate <= dto.StartDate)
            {
                throw new ArgumentException(
                    "End date must be after start date.");
            }

            if(dto.StartDate < DateTime.UtcNow)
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
                .Include(e => e.Sessions)
                .Include(e => e.Registrations)
                .FirstOrDefaultAsync(e => e.Id == id)
                ?? throw new KeyNotFoundException("Event not found.");

            var now = DateTime.UtcNow;
            var eventStatus =
                now < ev.StartDate ? "upcoming" :
                now <= ev.EndDate ? "live" :
                                     "past";

            var missingFields = new List<string>();

            if (string.IsNullOrWhiteSpace(dto.Title))
                missingFields.Add("Title");

            if (string.IsNullOrWhiteSpace(dto.Description))
                missingFields.Add("Description");

            if (string.IsNullOrWhiteSpace(dto.Location))
                missingFields.Add("Location");

            if (dto.StartDate == default || string.IsNullOrEmpty(dto.StartDate.ToString()))
                missingFields.Add("Start date");

            if (dto.EndDate == default || string.IsNullOrEmpty(dto.EndDate.ToString()))
                missingFields.Add("End date");

            if (missingFields.Any())
            {
                throw new ArgumentException(
                    $"Please fill in the following required field(s): {string.Join(", ", missingFields)}.");
            }

            if (dto.EndDate <= dto.StartDate)
            {
                throw new ArgumentException(
                    "End date must be after start date.");
            }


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

            if (!locked && (dto.StartDate != ev.StartDate || dto.EndDate != ev.EndDate))
            {
                var conflictingSessions = await _db.Sessions
                    .Where(s => s.EventId == ev.Id &&
                                (s.StartTime < dto.StartDate || s.EndTime > dto.EndDate) && s.Status.ToString().ToLower() != "cancelled")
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
                    }
                }
            }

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
            await _db.SaveChangesAsync();
            return MapToDto(ev, false);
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
                    $"Cannot delete an event that is {eventStatus}. Archive it instead if you need to hide it.");

            // Mark the event itself
            ev.IsDeleted = true;

            // Mark all registrations for this event
            foreach (var registration in ev.Registrations)
                registration.IsDeleted = true;

            // Cascade each session using the SHARED helper —
            // the exact same logic SessionService.DeleteAsync uses
            foreach (var session in ev.Sessions)
                SessionCascadeHelper.MarkSessionDeleted(session);

            await _db.SaveChangesAsync();
        }

        // ── Register attendee to event ────────────────────────────
        public async Task<MessageResponseDto> RegisterAsync(Guid eventId, Guid userId)
        {
            if (!await _db.Events.AnyAsync(e => e.Id == eventId))
                throw new KeyNotFoundException("Event not found.");

            if (await _db.Events.AnyAsync(e => e.Id == eventId && DateTime.UtcNow > e.EndDate))
                throw new InvalidOperationException("Registration closed. Event already completed.");

            var existing = await _db.Registrations
                .IgnoreQueryFilters()
                .FirstOrDefaultAsync(r => r.UserId == userId && r.EventId == eventId);

            if (existing != null)
            {
                if (!existing.IsDeleted)
                    throw new InvalidOperationException("Already registered for this event.");
                existing.IsDeleted = false;
                existing.RegisteredAt = DateTime.UtcNow;
                await _db.SaveChangesAsync();
            }
            else
            {
                _db.Registrations.Add(new Registration { UserId = userId, EventId = eventId });
            }
            await _db.SaveChangesAsync();
            return new MessageResponseDto("Successfully registered for event.");
        }

        // ── Unregister attendee from event ────────────────────────
        public async Task<MessageResponseDto> UnregisterAsync(Guid eventId, Guid userId)
        {
            var reg = await _db.Registrations
                .FirstOrDefaultAsync(r => r.UserId == userId && r.EventId == eventId)
                ?? throw new KeyNotFoundException("Registration not found.");

            //_db.Registrations.Remove(reg);
            reg.IsDeleted = true;
            await _db.SaveChangesAsync();
            return new MessageResponseDto("Successfully unregistered from event.");
        }

        public async Task<EventLocateDto?> LocateEventsAsync(Guid eventId, string status, int pageSize, string searchKey)
        {
            pageSize = Math.Clamp(pageSize, 1, 50);

            var target = await _db.Events
                .AsNoTracking()
                .Where(e => e.Id == eventId)
                .Select(e => new { e.Id, e.StartDate, e.Title, e.EndDate })
                .FirstOrDefaultAsync();

            if (target == null)
                return null;

            IQueryable<Event> query = _db.Events.AsNoTracking();
            // Apply status filter
            if (!string.IsNullOrEmpty(status))
            {
                var now = DateTime.UtcNow;
                if (status == "upcoming")
                {
                    query = query.Where(e => e.StartDate > now);
                }
                if (status == "past")
                {
                    query = query.Where(e => e.EndDate < now);
                }
                if (status == "live")
                {
                    query = query.Where(e => e.StartDate <= now && e.EndDate >= now);
                }
            }

            // Apply case-insensitive search filter (matches Title or Description)
            if (!string.IsNullOrWhiteSpace(searchKey))
            {
                var key = searchKey.Trim().ToLower();
                query = query.Where(e =>
                    EF.Functions.Like(e.Title.ToLower(), $"%{key}%")
                    || (e.Description != null && EF.Functions.Like(e.Description.ToLower(), $"%{key}%"))
                );
            }

            var targetExistsInFilteredResult = await query.AnyAsync(e => e.Id == eventId);

            if (!targetExistsInFilteredResult)
                return null;

            query = query.OrderBy(e => e.StartDate)
                    .ThenBy(e => e.Title);
            var countBefore = await query
                .Where(e =>
                    e.StartDate < target.StartDate ||
                    (e.StartDate == target.StartDate &&
                     string.Compare(e.Title, target.Title) < 0))
                .CountAsync();

            var page = (countBefore / pageSize) + 1;

            return new EventLocateDto
            {
                Page = page,
                PageSize = pageSize,
                EventId = target.Id
            };
        }

        // ── Mapping helper ────────────────────────────────────────
        private static EventResponseDto MapToDto(Event ev, bool isRegistered) => new()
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
            SessionCount = ev.Sessions?.Count ?? 0,
            RegistrationCount = ev.Registrations?.Count ?? 0,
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

    }
}
