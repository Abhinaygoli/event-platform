using EventPlatform.Application.Constants;
using EventPlatform.Application.DTOs.Common;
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
using System.Linq.Expressions;
using System.Net.NetworkInformation;
using System.Text;
using System.Threading.Tasks;
using static Microsoft.EntityFrameworkCore.DbLoggerCategory;
using static System.Collections.Specialized.BitVector32;

namespace EventPlatform.Infrastructure.Services
{
    public class SessionService : ISessionService
    {
        private readonly AppDbContext _db;
        private readonly INotificationService _notifications;

        private readonly IRealtimePublisher _realtime;

        public SessionService(AppDbContext db, INotificationService notifications, IRealtimePublisher realtime)
        {
            _db = db;
            _notifications = notifications;
            _realtime = realtime;
        }

        // ── Get sessions by event (paged) ─────────────────────────
        public async Task<PagedResultDto<SessionResponseDto>> GetByEventAsync(
            Guid eventId, int page, int pageSize, Guid? userId, string? status)
        {
            page = Math.Max(1, page);
            pageSize = Math.Clamp(pageSize, 1, 50);

            var all = _db.Sessions.AsNoTracking().Where(s => s.EventId == eventId);

            var attendeesCount = await _db.Registrations
                .Where(a => a.EventId == eventId)
                .Select(a => a.UserId)
                .Distinct()
                .CountAsync();

            var total = await all.CountAsync();

            var query = ApplySessionStatusFilter(all, status);
            var sessionsCount = await query.CountAsync();

            // registration gate: only registered users get their own agenda/favorite flags
            var isRegistered = userId.HasValue &&
                await _db.Registrations.AnyAsync(r => r.EventId == eventId && r.UserId == userId.Value);

            // One query returns the page with speaker, event, counts and this user's flags
            var items = await OrderSessions(query)
                .Skip((page - 1) * pageSize)
                .Take(pageSize)
                .Select(ToDto(isRegistered ? userId!.Value : Guid.Empty))
                .ToListAsync();

            return new PagedResultDto<SessionResponseDto>
            {
                Items = items.Select(WithDynamicStatus).ToList(),
                CurrentCount = sessionsCount,
                TotalCount = total,
                Page = page,
                AttendeeCount = attendeesCount,
                PageSize = pageSize,
                TotalPages = (int)Math.Ceiling(sessionsCount / (double)pageSize),
                IsRegistered = isRegistered
            };

            //var sessions = await query
            //    .OrderBy(s => s.StartTime)
            //    .ThenBy(s => s.Title)
            //    .Skip((page - 1) * pageSize)
            //    .Take(pageSize)
            //    .ToListAsync();

            //var pageIds = sessions.Select(s => s.Id).ToList();

            //// counts for this page only, grouped in SQL (the soft-delete filter still applies)
            //var agendaCounts = await _db.AgendaItems
            //    .Where(a => pageIds.Contains(a.SessionId))
            //    .GroupBy(a => a.SessionId)
            //    .Select(g => new { SessionId = g.Key, Count = g.Count() })
            //    .ToDictionaryAsync(x => x.SessionId, x => x.Count);

            //var favoriteCounts = await _db.Favorites
            //    .Where(f => pageIds.Contains(f.SessionId))
            //    .GroupBy(f => f.SessionId)
            //    .Select(g => new { SessionId = g.Key, Count = g.Count() })
            //    .ToDictionaryAsync(x => x.SessionId, x => x.Count);

            //// registration gate + this user's flags, only for registered users
            //var isRegistered = userId.HasValue &&
            //    await _db.Registrations.AnyAsync(r => r.EventId == eventId && r.UserId == userId.Value);

            //HashSet<Guid> agendaIds = new();
            //HashSet<Guid> favoriteIds = new();

            //if (isRegistered)
            //{
            //    agendaIds = (await _db.AgendaItems
            //        .Where(a => a.UserId == userId!.Value && pageIds.Contains(a.SessionId))
            //        .Select(a => a.SessionId).ToListAsync()).ToHashSet();

            //    favoriteIds = (await _db.Favorites
            //        .Where(f => f.UserId == userId!.Value && pageIds.Contains(f.SessionId))
            //        .Select(f => f.SessionId).ToListAsync()).ToHashSet();
            //}

            //return new PagedResultDto<SessionResponseDto>
            //{
            //    Items = sessions.Select(s => MapToDto(s,
            //                agendaIds.Contains(s.Id),
            //                favoriteIds.Contains(s.Id),
            //                agendaCounts.GetValueOrDefault(s.Id),
            //                favoriteCounts.GetValueOrDefault(s.Id))).ToList(),
            //    CurrentCount = sessionsCount,
            //    TotalCount = total,
            //    Page = page,
            //    AttendeeCount = attendeesCount,
            //    PageSize = pageSize,
            //    TotalPages = (int)Math.Ceiling(sessionsCount / (double)pageSize),
            //    IsRegistered = isRegistered
            //};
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

            var all = _db.Sessions
                .AsNoTracking()
                .Where(s => s.Speaker != null && s.Speaker.UserId == userId);

            //var query = _db.Sessions
            //    .Include(s => s.Speaker)
            //        .ThenInclude(sp => sp!.User)
            //    .Include(s => s.Event)
            //    .Include(s => s.AgendaItems)
            //    .Include(s => s.Favorites)
            //    .Where(s => s.Speaker != null && s.Speaker.UserId == userId)
            //    .AsNoTracking();

            var total = await all.CountAsync();
            var query = ApplySessionStatusFilter(all, status);
            var sessionsCount = await query.CountAsync();
            // Guid.Empty: no user-specific flags here (they were always false)
            var items = await OrderSessions(query)
                .Skip((page - 1) * pageSize)
                .Take(pageSize)
                .Select(ToDto(Guid.Empty))
                .ToListAsync();

            return new PagedResultDto<SessionResponseDto>
            {
                Items = items.Select(WithDynamicStatus).ToList(),
                TotalCount = total,
                Page = page,
                PageSize = pageSize,
                CurrentCount = sessionsCount,
                TotalPages = (int)Math.Ceiling(sessionsCount / (double)pageSize)
            };

            //return new PagedResultDto<SessionResponseDto>
            //{
            //    Items = sessions.Select(s => MapToDto(s, false, false)).ToList(),
            //    TotalCount = total,
            //    Page = page,
            //    PageSize = pageSize,
            //    CurrentCount = sessionsCount,
            //    TotalPages = (int)Math.Ceiling(sessionsCount / (double)pageSize)
            //};
        }

        // ── Get single session ────────────────────────────────────
        public async Task<SessionResponseDto> GetByIdAsync(Guid id, Guid? userId)
        {
            var dto = await _db.Sessions
                .AsNoTracking()
                .Where(s => s.Id == id)
                .Select(ToDto(userId ?? Guid.Empty))
                .FirstOrDefaultAsync()
                ?? throw new KeyNotFoundException("Session not found.");

            return WithDynamicStatus(dto);

            //var s = await _db.Sessions
            //    .Include(s => s.Speaker).ThenInclude(sp => sp!.User)
            //    .Include(s => s.Event)
            //    .Include(s => s.AgendaItems)
            //    .Include(s => s.Favorites)
            //    .AsNoTracking()
            //    .FirstOrDefaultAsync(s => s.Id == id)
            //    ?? throw new KeyNotFoundException("Session not found.");

            //bool inAgenda = userId.HasValue && s.AgendaItems.Any(a => a.UserId == userId.Value);
            //bool isFavorite = userId.HasValue && s.Favorites.Any(f => f.UserId == userId.Value);

            //return MapToDto(s, inAgenda, isFavorite);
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

            ValidateSessionFields(dto.Title, dto.Room, dto.StartTime, dto.EndTime, dto.MaxCapacity);
            await EnsureNoScheduleConflictAsync(dto.EventId, dto.SpeakerId, dto.Room, dto.StartTime, dto.EndTime);
            if (dto.StartTime < DateTime.UtcNow)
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
            await _notifications.NotifyEventRegistrantsAsync(session.EventId,
                NotificationTypes.SessionAdded, $"New session added: \"{session.Title}\".", session.Id);
            await _realtime.PushSessionsChangedAsync(session.EventId, session.Id, null, "upcoming",
            await _db.Sessions.CountAsync(s => s.EventId == session.EventId));
            if (session.SpeakerId.HasValue)
                await _notifications.NotifySpeakerAsync(session.SpeakerId.Value, session.EventId, session.Id,
                    NotificationTypes.SpeakerAssigned, $"You've been assigned to the session \"{session.Title}\".");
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

            ValidateSessionFields(dto.Title, dto.Room, dto.StartTime, dto.EndTime, dto.MaxCapacity);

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

            var scheduleChanged = !locked && (
                dto.SpeakerId != session.SpeakerId || dto.Room != session.Room ||
                dto.StartTime != session.StartTime || dto.EndTime != session.EndTime);

            if (scheduleChanged)
                await EnsureNoScheduleConflictAsync(session.EventId, dto.SpeakerId, dto.Room,
                    dto.StartTime, dto.EndTime, session.Id);

            var timeChanged = !locked && (dto.StartTime != session.StartTime || dto.EndTime != session.EndTime);
            var fromTab = SessionTabs.Of(session.Status, session.StartTime, session.EndTime);
            var roomChanged = !locked && dto.Room != session.Room;
            var oldSpeakerId = session.SpeakerId;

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
            session.LastModified = DateTime.UtcNow;
            await _db.SaveChangesAsync();
            var change = (timeChanged, roomChanged) switch
            {
                (true, true) => $"has been rescheduled and moved to {(string.IsNullOrWhiteSpace(session.Room) ? "a new room" : session.Room)}",
                (true, false) => "has been rescheduled",
                (false, true) => $"has moved to {(string.IsNullOrWhiteSpace(session.Room) ? "a new room" : session.Room)}",
                _ => null
            };
            if (change != null)
                await _notifications.NotifySessionAgendaUsersAsync(session.Id, session.EventId,
                    NotificationTypes.SessionUpdated, $"Session \"{session.Title}\" {change}.");
            await _realtime.PushSessionsChangedAsync(session.EventId, session.Id, fromTab, SessionTabs.Of(session.Status, session.StartTime, session.EndTime));
            if (!locked && oldSpeakerId != session.SpeakerId)
            {
                if (oldSpeakerId.HasValue)
                    await _notifications.NotifySpeakerAsync(oldSpeakerId.Value, session.EventId, session.Id,
                        NotificationTypes.SessionUpdated, $"You're no longer assigned to the session \"{session.Title}\".");
                if (session.SpeakerId.HasValue)
                    await _notifications.NotifySpeakerAsync(session.SpeakerId.Value, session.EventId, session.Id,
                        NotificationTypes.SpeakerAssigned, $"You've been assigned to the session \"{session.Title}\".");
            }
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
            var fromTab = SessionTabs.Of(session.Status, session.StartTime, session.EndTime);

            var oldStart = session.StartTime;
            var oldEnd = session.EndTime;
            var wasCancelled = session.Status == SessionStatus.Cancelled;

            // If dates provided, validate and update them
            if (dto.StartTime.HasValue && dto.EndTime.HasValue)
            {
                var now = DateTime.UtcNow;
                if (dto.StartTime >= dto.EndTime)
                    throw new ArgumentException("Start time must be before end time.");
                else if (dto.Status == "Upcoming" && !(dto.StartTime > now && dto.EndTime > now))
                    throw new ArgumentException("Start and end times must be in the future.");
                else if (dto.Status == "Live" && !(dto.StartTime <= now && dto.EndTime > now))
                    throw new ArgumentException("Start and end times must be in the live.");

                session.StartTime = dto.StartTime.Value;
                session.EndTime = dto.EndTime.Value;
            }
            var timesChanged = session.StartTime != oldStart || session.EndTime != oldEnd;
            var reactivated = wasCancelled && parsed != SessionStatus.Cancelled;

            if (parsed != SessionStatus.Cancelled && (timesChanged || reactivated))
                await EnsureNoScheduleConflictAsync(session.EventId, session.SpeakerId, session.Room,
                    session.StartTime, session.EndTime, session.Id);
            var previous = session.Status;
            session.Status = parsed;
            session.LastModified = DateTime.UtcNow;
            await _db.SaveChangesAsync();

            if (previous != parsed)
            {
                var (type, msg) = parsed switch
                {
                    SessionStatus.Live => (NotificationTypes.SessionLive, $"Session \"{session.Title}\" is now live."),
                    SessionStatus.Cancelled => (NotificationTypes.SessionCancelled, $"Session \"{session.Title}\" has been cancelled."),
                    SessionStatus.Upcoming when previous == SessionStatus.Cancelled
                                            => (NotificationTypes.SessionUpdated, $"Session \"{session.Title}\" is back on the schedule."),
                    _ => (null, null)
                };
                if (type != null)
                    await _notifications.NotifySessionAgendaUsersAsync(session.Id, session.EventId, type, msg!);
            }
            await _realtime.PushSessionsChangedAsync(session.EventId, session.Id, fromTab, SessionTabs.Of(session.Status, session.StartTime, session.EndTime));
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

            var sessionStatus = GetDynamicStatus(session);

            if (sessionStatus  == SessionStatus.Cancelled || sessionStatus == SessionStatus.Completed || sessionStatus == SessionStatus.Live)
                throw new InvalidOperationException(
                    $"Cannot delete a session that is {sessionStatus}.");

            // Reuse the EXACT same cascade logic EventService uses —
            // defined once in SessionCascadeHelper, never duplicated
            var agendaUserIds = session.AgendaItems.Select(a => a.UserId).Distinct().ToList();
            var title = session.Title;
            var eventId = session.EventId;
            var fromTab = SessionTabs.Of(session.Status, session.StartTime, session.EndTime);

            var speakerUserId = await _db.Sessions.Where(s => s.Id == id && s.Speaker != null)
                .Select(s => (Guid?)s.Speaker!.UserId).FirstOrDefaultAsync();
            if (speakerUserId.HasValue && !agendaUserIds.Contains(speakerUserId.Value))
                agendaUserIds.Add(speakerUserId.Value);

            SessionCascadeHelper.MarkSessionDeleted(session);

            await _db.SaveChangesAsync();

            // after the save:
            await _notifications.NotifyUsersAsync(agendaUserIds, eventId,
                NotificationTypes.SessionCancelled, $"Session \"{title}\" has been removed from the schedule.");
            await _realtime.PushSessionsChangedAsync(eventId, id, fromTab, null,
            await _db.Sessions.CountAsync(s => s.EventId == eventId));
        }

        // ── Locate session in paginated list ───────────────────────
        public async Task<SessionLocateResultDto?> LocateSessionAsync(
            Guid eventId, Guid sessionId, string? status, int pageSize)
        {
            pageSize = Math.Clamp(pageSize, 1, 50);

            var target = await _db.Sessions
               .AsNoTracking()
               .Where(s => s.Id == sessionId && s.EventId == eventId)
               .Select(s => new { s.Id, s.StartTime, s.EndTime, s.Status, s.Title, s.CreatedAt })
               .FirstOrDefaultAsync();

            if (target == null)
                return null;

            // No tab given (notification links): work out the tab the session is in right now
            if (string.IsNullOrWhiteSpace(status))
                status = SessionTabs.Of(target.Status, target.StartTime, target.EndTime);

            var query = ApplySessionStatusFilter(
                 _db.Sessions.AsNoTracking().Where(s => s.EventId == eventId), status);

            // Must mirror GetByEventAsync's sort key (OrderBy StartTime).
            var countBefore = await query.CountAsync(s =>
               s.StartTime < target.StartTime ||
               (s.StartTime == target.StartTime && string.Compare(s.Title, target.Title) < 0) ||
               (s.StartTime == target.StartTime && s.Title == target.Title && s.CreatedAt < target.CreatedAt));

            var page = (countBefore / pageSize) + 1;

            return new SessionLocateResultDto
            {
                Page = page,
                PageSize = pageSize,
                SessionId = target.Id,
                Tab = status
            };
        }

        // ── Shared helpers ────────────────────────────────────────

        // Status tabs: the single definition used by the event list, the speaker list and locate
        private static IQueryable<Session> ApplySessionStatusFilter(IQueryable<Session> query, string? status)
        {
            if (string.IsNullOrEmpty(status)) return query;

            var now = DateTime.UtcNow;
            return status switch
            {
                "upcoming" => query.Where(s => s.StartTime > now && s.Status != SessionStatus.Cancelled),
                "past" => query.Where(s => s.EndTime < now && s.Status != SessionStatus.Cancelled),
                "live" => query.Where(s => s.StartTime <= now && s.EndTime >= now && s.Status != SessionStatus.Cancelled),
                "cancelled" => query.Where(s => s.Status == SessionStatus.Cancelled),
                _ => query
            };
        }

        // The list order. LocateSessionAsync's predicate must follow the same keys.
        private static IOrderedQueryable<Session> OrderSessions(IQueryable<Session> q) =>
            q.OrderBy(s => s.StartTime)
             .ThenBy(s => s.Title)
             .ThenBy(s => s.CreatedAt);       // same time and title: oldest first

        // Projection computed in SQL: only the needed columns, plus counts and this user's flags.
        // userId = Guid.Empty means "no user": the flags come back false.
        private static Expression<Func<Session, SessionResponseDto>> ToDto(Guid userId) => s => new SessionResponseDto
        {
            Id = s.Id,
            EventId = s.EventId,
            EventTitle = s.Event != null ? s.Event.Title : string.Empty,
            EventStartDate = s.Event != null ? (DateTime?)s.Event.StartDate : null,
            EventEndDate = s.Event != null ? (DateTime?)s.Event.EndDate : null,
            SpeakerId = s.SpeakerId,
            SpeakerName = s.Speaker != null ? s.Speaker.User.Name : null,
            SpeakerCompany = s.Speaker != null ? s.Speaker.Company : null,
            SpeakerPhotoUrl = s.Speaker != null ? s.Speaker.PhotoUrl : null,
            Title = s.Title,
            Description = s.Description,
            Tags = s.Tags,
            StartTime = s.StartTime,
            EndTime = s.EndTime,
            Room = s.Room,
            // SQL only reports whether the admin cancelled it; WithDynamicStatus finishes the job
            Status = s.Status == SessionStatus.Cancelled ? "Cancelled" : string.Empty,
            MaxCapacity = s.MaxCapacity,
            AgendaCount = s.AgendaItems.Count(),
            FavoriteCount = s.Favorites.Count(),
            IsInAgenda = s.AgendaItems.Any(a => a.UserId == userId),
            IsFavorited = s.Favorites.Any(f => f.UserId == userId),
            CreatedAt = s.CreatedAt
        };

        // Display status from the clock: Cancelled is the ONLY status that comes from the DB.
        // Same rule as GetDynamicStatus (both go through SessionStatusRules).
        private static SessionResponseDto WithDynamicStatus(SessionResponseDto d)
        {
            var stored = d.Status == nameof(SessionStatus.Cancelled) ? SessionStatus.Cancelled : SessionStatus.Upcoming;
            d.Status = SessionStatusRules.Compute(stored, d.StartTime, d.EndTime).ToString();
            return d;
        }

        // Create and Update share the same required-field rules and messages
        private static void ValidateSessionFields(string? title, string? room, DateTime startTime, DateTime endTime, int maxCapacity)
        {
            var errors = new List<string>();

            if (string.IsNullOrWhiteSpace(title)) errors.Add("Title is required");
            if (string.IsNullOrWhiteSpace(room)) errors.Add("Room is required");
            if (startTime == default) errors.Add("Start time is required");
            if (endTime == default) errors.Add("End time is required");
            if (maxCapacity <= 0) errors.Add("Max capacity must be a positive number");

            // Return all validation errors together
            if (errors.Count > 0)
                throw new ArgumentException(string.Join(". ", errors) + ".");

            // Validate date order only after checking that both dates exist
            if (endTime <= startTime)
                throw new ArgumentException("End time must be after start time.");
        }

        /// <summary>
        /// Computes the display status from current UTC time.
        /// Cancelled is the ONLY status that comes from DB — it is an
        /// explicit Admin override that time cannot undo automatically.
        /// All other statuses are derived from StartTime and EndTime.
        /// </summary>
        private static SessionStatus GetDynamicStatus(Session session) =>
            SessionStatusRules.Compute(session.Status, session.StartTime, session.EndTime);

        private async Task EnsureNoScheduleConflictAsync(
            Guid eventId, Guid? speakerId, string? room,
            DateTime start, DateTime end, Guid? excludeSessionId = null)
        {
            var overlapping = _db.Sessions.Where(s =>
                s.Status != SessionStatus.Cancelled &&
                s.StartTime < end && s.EndTime > start &&
                (excludeSessionId == null || s.Id != excludeSessionId));

            if (speakerId.HasValue &&
                await overlapping.AnyAsync(s => s.SpeakerId == speakerId))
                throw new InvalidOperationException(
                    "This speaker already has another session at this time.");

            var roomKey = room?.Trim().ToLower();
            if (!string.IsNullOrEmpty(roomKey) &&
                await overlapping.AnyAsync(s =>
                    s.EventId == eventId && s.Room != null && s.Room.ToLower() == roomKey))
                throw new InvalidOperationException(
                    $"Room \"{room!.Trim()}\" is already booked at this time.");
        }
    }
}
