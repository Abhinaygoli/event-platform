using EventPlatform.Application.DTOs.Common;
using EventPlatform.Application.DTOs.Sessions;
using EventPlatform.Application.Interfaces;
using EventPlatform.Domain.Entities;
using EventPlatform.Domain.Enums;
using EventPlatform.Infrastructure.Data;
using Microsoft.EntityFrameworkCore;
using Microsoft.IdentityModel.Tokens.Experimental;
using System;
using System.Collections.Generic;
using System.Linq;
using System.Net.NetworkInformation;
using System.Text;
using System.Threading.Tasks;
using static System.Collections.Specialized.BitVector32;

namespace EventPlatform.Infrastructure.Services
{
    public class SessionService : ISessionService
    {
        private readonly AppDbContext _db;

        public SessionService(AppDbContext db)
        {
            _db = db;
        }

        // ── Get sessions by event (paged) ─────────────────────────
        public async Task<PagedResultDto<SessionResponseDto>> GetByEventAsync(
            Guid eventId, int page, int pageSize, Guid? userId, string? status)
        {
            page = Math.Max(1, page);
            pageSize = Math.Clamp(pageSize, 1, 50);

            var query = _db.Sessions
                .Include(s => s.Speaker).ThenInclude(sp => sp!.User)
                .Include(s => s.Event)
                .Include(s => s.AgendaItems)
                .Include(s => s.Favorites)
                .Where(s => s.EventId == eventId)
                .OrderBy(s => s.StartTime)
                .ThenBy(s => s.Title)
                .AsNoTracking();

            var attendeesCount = await _db.Registrations
                .Where(a => a.EventId == eventId)
                .Select(a => a.UserId)
                .Distinct()
                .CountAsync();

            var total = await query.CountAsync();

            if (!string.IsNullOrEmpty(status))
            {
                var now = DateTime.UtcNow;
                if (status == "upcoming")
                {
                    query = query.Where(
                      e => e.StartTime > now && e.Status != SessionStatus.Cancelled
                    );
                }
                if (status == "past")
                {
                    query = query.Where(
                      e => e.EndTime < now && e.Status != SessionStatus.Cancelled
                    );
                }
                if (status == "live")
                {
                    query = query.Where(
                      e => e.StartTime <= now &&
                           e.EndTime >= now && e.Status != SessionStatus.Cancelled
                    );
                }
                if (status == "cancelled")
                {
                    query = query.Where(
                      e => e.Status == SessionStatus.Cancelled
                    );
                }
            }

            var sessions = await query
                .OrderBy(s => s.StartTime)
                .ThenBy(s => s.Title)
                .Skip((page - 1) * pageSize)
                .Take(pageSize)
                .ToListAsync();

            var sessionsCount = await query.CountAsync();

            // user-specific flags
            HashSet<Guid> agendaIds = new();
            HashSet<Guid> favoriteIds = new();

            if (userId.HasValue)
            {
                agendaIds = (await _db.AgendaItems
                    .Where(a => a.UserId == userId.Value)
                    .Select(a => a.SessionId).ToListAsync()).ToHashSet();

                favoriteIds = (await _db.Favorites
                    .Where(f => f.UserId == userId.Value)
                    .Select(f => f.SessionId).ToListAsync()).ToHashSet();
            }

            return new PagedResultDto<SessionResponseDto>
            {
                Items = sessions.Select(s => MapToDto(s, agendaIds.Contains(s.Id),
                                                              favoriteIds.Contains(s.Id))).ToList(),
                CurrentCount = sessionsCount,

                TotalCount = total,
                Page = page,
                AttendeeCount = attendeesCount,
                PageSize = pageSize,
                TotalPages = (int)Math.Ceiling(sessionsCount / (double)pageSize)
            };
        }

        /// <summary>
        /// Get sessions for a specific speaker (paged) with optional status filter.
        /// </summary>
        public async Task<PagedResultDto<SessionResponseDto>> GetMySessionsAsync(
                int page,
                int pageSize,
                Guid? userId,
                string? status)
        {
            page = Math.Max(1, page);
            pageSize = Math.Clamp(pageSize, 1, 50);

            var query = _db.Sessions
                .Include(s => s.Speaker)
                    .ThenInclude(sp => sp!.User)
                .Include(s => s.Event)
                .Include(s => s.AgendaItems)
                .Include(s => s.Favorites)
                .Where(s => s.Speaker != null && s.Speaker.UserId == userId)
                .AsNoTracking();

            var total = await query.CountAsync();
            if (!string.IsNullOrEmpty(status))
            {
                var now = DateTime.UtcNow;
                if (status == "upcoming")
                {
                    query = query.Where(s =>
                        s.StartTime > now && s.Status != SessionStatus.Cancelled);
                }
                if (status == "live")
                {
                    query = query.Where(s =>
                        s.StartTime <= now &&
                        s.EndTime >= now && s.Status != SessionStatus.Cancelled);
                }
                if (status == "past")
                {
                    query = query.Where(s =>
                        s.EndTime < now && s.Status != SessionStatus.Cancelled);
                }
                if (status == "cancelled")
                {
                    query = query.Where(s =>
                        s.Status == SessionStatus.Cancelled);
                }
            }
            var sessions = await query
                .OrderBy(s => s.StartTime)
                .ThenBy(s => s.Title)
                .Skip((page - 1) * pageSize)
                .Take(pageSize)
                .ToListAsync();

            var sessionsCount = await query.CountAsync();

            return new PagedResultDto<SessionResponseDto>
            {
                Items = sessions.Select(s => MapToDto(s, false, false)).ToList(),
                TotalCount = total,
                Page = page,
                PageSize = pageSize,
                CurrentCount = sessionsCount,
                TotalPages = (int)Math.Ceiling(sessionsCount / (double)pageSize)
            };
        }

        // ── Get single session ────────────────────────────────────
        public async Task<SessionResponseDto> GetByIdAsync(Guid id, Guid? userId)
        {
            var s = await _db.Sessions
                .Include(s => s.Speaker).ThenInclude(sp => sp!.User)
                .Include(s => s.Event)
                .Include(s => s.AgendaItems)
                .Include(s => s.Favorites)
                .AsNoTracking()
                .FirstOrDefaultAsync(s => s.Id == id)
                ?? throw new KeyNotFoundException("Session not found.");

            bool inAgenda = userId.HasValue && s.AgendaItems.Any(a => a.UserId == userId.Value);
            bool isFavorite = userId.HasValue && s.Favorites.Any(f => f.UserId == userId.Value);

            return MapToDto(s, inAgenda, isFavorite);
        }

        // ── Create session (Admin) ────────────────────────────────
        public async Task<SessionResponseDto> CreateAsync(CreateSessionDto dto)
        {
            var parentEvent = await _db.Events.FindAsync(dto.EventId);
            if (parentEvent == null)
                throw new KeyNotFoundException("Event not found.");

            if (dto.StartTime < parentEvent.StartDate || dto.EndTime > parentEvent.EndDate)
            {
                throw new ArgumentException(
                    $"Session must be scheduled within the event's dates " +
                    $"({parentEvent.StartDate:g} – {parentEvent.EndDate:g}).");
            }

            if (dto.SpeakerId.HasValue &&
                !await _db.Speakers.AnyAsync(sp => sp.Id == dto.SpeakerId))
                throw new KeyNotFoundException("Speaker not found.");

            var validationErrors = new List<string>();

            // Required fields
            if (string.IsNullOrWhiteSpace(dto.Title))
                validationErrors.Add("Title is required");

            if (string.IsNullOrWhiteSpace(dto.Room))
                validationErrors.Add("Room is required");

            // Date validation
            if (dto.StartTime == default || string.IsNullOrEmpty(dto.StartTime.ToString()))
                validationErrors.Add("Start time is required");

            if (dto.EndTime == default || string.IsNullOrEmpty(dto.EndTime.ToString()))
                validationErrors.Add("End time is required");

            // Numeric validation
            if (dto.MaxCapacity <= 0)
                validationErrors.Add("Max capacity must be a positive number");

            // Return all validation errors together
            if (validationErrors.Any())
            {
                throw new ArgumentException(
                    string.Join(". ", validationErrors) + ".");
            }

            // Validate date order only after checking that both dates exist
            if (dto.EndTime <= dto.StartTime)
            {
                throw new ArgumentException(
                    "End time must be after start time.");
            }

            if(dto.StartTime < DateTime.UtcNow)
            {
                throw new ArgumentException(
                    "Start time cannot be in the past.");
            }

            var session = new Session
            {
                EventId = dto.EventId,
                SpeakerId = dto.SpeakerId,
                Title = dto.Title.Trim(),
                Description = dto.Description,
                Tags = dto.Tags,
                StartTime = dto.StartTime,
                EndTime = dto.EndTime,
                Room = dto.Room,
                MaxCapacity = dto.MaxCapacity,
                Status = SessionStatus.Upcoming
            };

            _db.Sessions.Add(session);
            await _db.SaveChangesAsync();

            // reload with includes
            return await GetByIdAsync(session.Id, null);
        }

        // ── Update session (Admin) ────────────────────────────────
        public async Task<SessionResponseDto> UpdateAsync(Guid id, UpdateSessionDto dto)
        {
            var parentEvent = await _db.Events.FindAsync(dto.EventId);
            if (parentEvent == null)
                throw new KeyNotFoundException("Event not found.");

            if (dto.StartTime < parentEvent.StartDate || dto.EndTime > parentEvent.EndDate)
            {
                throw new ArgumentException(
                    $"Session must be scheduled within the event's dates " +
                    $"({parentEvent.StartDate:g} – {parentEvent.EndDate:g}).");
            }

            var session = await _db.Sessions.FirstOrDefaultAsync(s => s.Id == id)
                ?? throw new KeyNotFoundException("Session not found.");

            if (dto.SpeakerId.HasValue &&
                !await _db.Speakers.AnyAsync(sp => sp.Id == dto.SpeakerId))
                throw new KeyNotFoundException("Speaker not found.");

            var validationErrors = new List<string>();

            // Required fields
            if (string.IsNullOrWhiteSpace(dto.Title))
                validationErrors.Add("Title is required");

            if (string.IsNullOrWhiteSpace(dto.Room))
                validationErrors.Add("Room is required");

            // Date validation
            if (dto.StartTime == default || string.IsNullOrEmpty(dto.StartTime.ToString()))
                validationErrors.Add("Start time is required");

            if (dto.EndTime == default || string.IsNullOrEmpty(dto.EndTime.ToString()))
                validationErrors.Add("End time is required");

            // Numeric validation
            if (dto.MaxCapacity <= 0)
                validationErrors.Add("Max capacity must be a positive number");

            // Return all validation errors together
            if (validationErrors.Any())
            {
                throw new ArgumentException(
                    string.Join(". ", validationErrors) + ".");
            }

            // Validate date order only after checking that both dates exist
            if (dto.EndTime <= dto.StartTime)
            {
                throw new ArgumentException(
                    "End time must be after start time.");
            }

            var now = DateTime.UtcNow;
            var isCancelled = session.Status == SessionStatus.Cancelled;
            var sessionStatus =
                isCancelled ? "Cancelled" :
                now < session.StartTime ? "Upcoming" :
                now >= session.StartTime && now <= session.EndTime ? "Live" :
                                                                  "Completed";

            var locked = sessionStatus is "Live" or "Completed" or "Cancelled";
            var isPast = sessionStatus is "Completed" or "Cancelled";

            if (locked && (dto.StartTime != session.StartTime || dto.EndTime != session.EndTime))
                throw new InvalidOperationException(
                    $"Cannot change session timing once it is {sessionStatus}.");

            if (locked && dto.Room != session.Room)
                throw new InvalidOperationException(
                    $"Cannot change the room once the session is {sessionStatus}.");

            if (isPast && dto.Title.Trim() != session.Title)
                throw new InvalidOperationException("Cannot change the title after the session has ended.");

            if (isPast && dto.MaxCapacity != session.MaxCapacity)
                throw new InvalidOperationException("Cannot change capacity after the session has ended.");

            var maxCapacity = session.MaxCapacity;
            if (sessionStatus == "Live" && dto.MaxCapacity < maxCapacity)
                throw new InvalidOperationException(
                    $"Capacity can't be reduced below current ({maxCapacity}) capacity.");

            if(locked && dto.SpeakerId != session.SpeakerId)
                throw new InvalidOperationException(
                    $"Cannot change the speaker once the session is {sessionStatus}.");

            // ---- Apply only what's allowed ----
            session.Description = dto.Description; // always editable
            session.Tags = dto.Tags;                 // always editable

            if (!isPast)
                session.Title = dto.Title.Trim();

            if (!locked)
            {
                session.SpeakerId = dto.SpeakerId;
                session.StartTime = dto.StartTime;
                session.EndTime = dto.EndTime;
                session.Room = dto.Room;
            }

            if (!isPast)
                session.MaxCapacity = dto.MaxCapacity;

            await _db.SaveChangesAsync();
            return await GetByIdAsync(session.Id, null);
        }

        // ── Update session status (Admin) ─────────────────────────
        // Can optionally update dates when marking as Upcoming
        public async Task<MessageResponseDto> UpdateStatusAsync(Guid id, UpdateSessionStatusDto dto)
        {
            var session = await _db.Sessions.FindAsync(id)
                ?? throw new KeyNotFoundException("Session not found.");

            var parentEvent = await _db.Events.FindAsync(dto.EventId);
            if (parentEvent == null)
                throw new KeyNotFoundException("Event not found.");

            if (dto.StartTime < parentEvent.StartDate || dto.EndTime > parentEvent.EndDate)
            {
                throw new ArgumentException(
                    $"Session must be scheduled within the event's dates " +
                    $"({parentEvent.StartDate:g} – {parentEvent.EndDate:g}).");
            }

            if (string.IsNullOrWhiteSpace(dto.Status))
                throw new ArgumentException("Status is required");

            if (!Enum.TryParse<SessionStatus>(dto.Status, true, out var parsed))
                throw new ArgumentException($"Invalid status. Valid: Upcoming, Live, Completed, Cancelled");

            // If dates provided, validate and update them
            if (dto.StartTime.HasValue && dto.EndTime.HasValue)
            {
                var now = DateTime.UtcNow;
                if (dto.StartTime >= dto.EndTime)
                    throw new ArgumentException("Start time must be before end time.");
                else if (dto.Status == "Upcoming" && !(dto.StartTime > now && dto.EndTime > now))
                    throw new ArgumentException("Start and end times must be in the future.");
                else if (dto.Status == "Live" && !(dto.StartTime <= now && dto.EndTime > now))
                    throw new ArgumentException("Start time must be before end time.");

                session.StartTime = dto.StartTime.Value;
                session.EndTime = dto.EndTime.Value;
            }

            session.Status = parsed;
            await _db.SaveChangesAsync();
            return new MessageResponseDto($"Session status updated to {parsed}.");
        }

        // ── Delete session (Admin) ────────────────────────────────
        public async Task DeleteAsync(Guid id)
        {
            var session = await _db.Sessions
                .Include(s => s.AgendaItems)
                .Include(s => s.Favorites)
                .FirstOrDefaultAsync(s => s.Id == id)
                ?? throw new KeyNotFoundException("Session not found.");

            var now = DateTime.UtcNow;
            var sessionStatus = GetDynamicStatus(session);

            if (sessionStatus  == SessionStatus.Cancelled || sessionStatus == SessionStatus.Completed || sessionStatus == SessionStatus.Live)
                throw new InvalidOperationException(
                    $"Cannot delete an event that is {sessionStatus}. Archive it instead if you need to hide it.");

            // Reuse the EXACT same cascade logic EventService uses —
            // defined once in SessionCascadeHelper, never duplicated
            SessionCascadeHelper.MarkSessionDeleted(session);

            await _db.SaveChangesAsync();
        }

        // ── Locate session in paginated list ───────────────────────
        public async Task<SessionLocateResultDto?> LocateSessionAsync(
    Guid eventId, Guid sessionId, string status, int pageSize)
        {
            pageSize = Math.Clamp(pageSize, 1, 50);

            var target = await _db.Sessions
                .Where(s => s.Id == sessionId && s.EventId == eventId)
                .Select(s => new { s.Id, s.StartTime, s.EndTime, s.Status })
                .FirstOrDefaultAsync();

            if (target == null)
                return null;

            var query = _db.Sessions
                .Where(s => s.EventId == eventId)
                .OrderBy(s => s.StartTime)
                .ThenBy(s => s.Title)
                .AsNoTracking();

            // Must mirror GetByEventAsync's status filter exactly.
            if (!string.IsNullOrEmpty(status))
            {
                var now = DateTime.UtcNow;
                if (status == "upcoming")
                {
                    query = query.Where(e => e.StartTime > now && e.Status != SessionStatus.Cancelled);
                }
                if (status == "past")
                {
                    query = query.Where(e => e.EndTime < now && e.Status != SessionStatus.Cancelled);
                }
                if (status == "live")
                {
                    query = query.Where(e => e.StartTime <= now && e.EndTime >= now && e.Status != SessionStatus.Cancelled);
                }
                if (status == "cancelled")
                {
                    query = query.Where(e => e.Status == SessionStatus.Cancelled);
                }
            }

            // Must mirror GetByEventAsync's sort key (OrderBy StartTime).
            var countBefore = await query
                .Where(s => s.StartTime < target.StartTime)
                .CountAsync();

            var page = (countBefore / pageSize) + 1;

            return new SessionLocateResultDto
            {
                Page = page,
                PageSize = pageSize,
                SessionId = target.Id
            };
        }

        // ── Mapping helper ────────────────────────────────────────
        private static SessionResponseDto MapToDto(Session s, bool inAgenda, bool isFavorite) => new()
        {
            Id = s.Id,
            EventId = s.EventId,
            EventTitle = s.Event?.Title ?? string.Empty,
            EventStartDate = s.Event?.StartDate,
            EventEndDate = s.Event?.EndDate,
            SpeakerId = s.SpeakerId,
            SpeakerName = s.Speaker?.User?.Name,
            SpeakerCompany = s.Speaker?.Company,
            SpeakerPhotoUrl = s.Speaker?.PhotoUrl,
            Title = s.Title,
            Description = s.Description,
            Tags = s.Tags,
            StartTime = s.StartTime,
            EndTime = s.EndTime,
            Room = s.Room,
            //Status = s.Status.ToString(),
            Status = GetDynamicStatus(s).ToString(),
            MaxCapacity = s.MaxCapacity,
            AgendaCount = s.AgendaItems?.Count ?? 0,
            FavoriteCount = s.Favorites?.Count ?? 0,
            IsInAgenda = inAgenda,
            IsFavorited = isFavorite,
            CreatedAt = s.CreatedAt
        };

        /// <summary>
        /// Computes the display status from current UTC time.
        /// Cancelled is the ONLY status that comes from DB — it is an
        /// explicit Admin override that time cannot undo automatically.
        /// All other statuses are derived from StartTime and EndTime.
        /// </summary>
        private static SessionStatus GetDynamicStatus(Session session)
        {
            // Admin explicitly cancelled this session — respect that override
            // regardless of what the time says
            if (session.Status == SessionStatus.Cancelled)
                return SessionStatus.Cancelled;

            var now = DateTime.UtcNow;

            // Session hasn't started yet
            if (now < session.StartTime)
                return SessionStatus.Upcoming;

            // Session is currently running
            if (now >= session.StartTime && now <= session.EndTime)
                return SessionStatus.Live;

            // Session has finished
            return SessionStatus.Completed;
        }
    }
}
