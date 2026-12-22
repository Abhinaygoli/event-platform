using EventPlatform.Application.DTOs.Common;
using EventPlatform.Application.DTOs.Favorites;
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
    public class FavoriteService : IFavoriteService
    {
        private readonly AppDbContext _db;
        private readonly IRealtimePublisher _realtime;

        public FavoriteService(AppDbContext db, IRealtimePublisher realtime)
        {
            _db = db;
            _realtime = realtime;
        }

        public async Task<FavoritesResponseDto> GetMyFavoritesAsync(Guid userId, Guid? eventId)
        {
            var mine = _db.Favorites.AsNoTracking().Where(f => f.UserId == userId);

            // Dropdown options: always built from ALL of the user's favorites, ordered by the event's first favorited session
            var eventRows = await mine
                .GroupBy(f => new { f.Session.EventId, f.Session.Event.Title })
                .Select(g => new
                {
                    Id = g.Key.EventId,
                    g.Key.Title,
                    Count = g.Count(),
                    First = g.Min(f => f.Session.StartTime)
                })
                .OrderBy(x => x.First)
                .ThenBy(x => x.Title)
                .ThenBy(x => x.Id)
                .ToListAsync();

            // Items: optionally filtered. No Include() needed, Select() projects only what it uses
            var items = await mine
                .Where(f => eventId == null || f.Session.EventId == eventId)
                .OrderBy(f => f.Session.StartTime)
                .ThenBy(f => f.Session.Title)
                .ThenBy(f => f.CreatedAt)     // same time and title: the order they were favorited
                .ThenBy(f => f.Id)
                .Select(f => new FavoriteResponseDto
                {
                    Id = f.Id,
                    SessionId = f.SessionId,
                    SessionTitle = f.Session.Title,
                    EventTitle = f.Session.Event.Title,
                    StartTime = f.Session.StartTime,
                    SpeakerName = f.Session.Speaker != null ? f.Session.Speaker.User.Name : null,
                    IsCancelled = f.Session.Status == SessionStatus.Cancelled,
                    Tags = f.Session.Tags,
                    CreatedAt = f.CreatedAt
                })
                .ToListAsync();

            return new FavoritesResponseDto
            {
                TotalCount = eventRows.Sum(e => e.Count),
                Events = eventRows.Select(e => new FavoriteEventOptionDto { Id = e.Id, Title = e.Title, Count = e.Count }).ToList(),
                Items = items
            };
        }

        public async Task<SessionSaveResponseDto> AddFavoriteAsync(Guid sessionId, Guid userId)
        {
            await SessionAccess.EnsureCanSaveSessionAsync(_db, sessionId, userId);

            var existing = await _db.Favorites
                .IgnoreQueryFilters()
                .FirstOrDefaultAsync(f => f.UserId == userId && f.SessionId == sessionId);

            if (existing is { IsDeleted: false })
                return new SessionSaveResponseDto("Session is already in your favorites.", await FavoriteCountAsync(sessionId));

            if (existing != null)
            {
                existing.IsDeleted = false;
                existing.CreatedAt = DateTime.UtcNow;
                existing.LastModified = DateTime.UtcNow;
            }
            else
            {
                _db.Favorites.Add(new Favorite { UserId = userId, SessionId = sessionId });
            }

            await _db.SaveChangesAsync();
            var count = await FavoriteCountAsync(sessionId);
            await SessionRealtime.PushCountsAsync(_db, _realtime, sessionId, null, count, userId, true);
            return new SessionSaveResponseDto("Session added to favorites.", count);
        }

        public async Task<SessionSaveResponseDto> RemoveFavoriteAsync(Guid sessionId, Guid userId)
        {
            var fav = await _db.Favorites
                .FirstOrDefaultAsync(f => f.UserId == userId && f.SessionId == sessionId);

            if (fav != null) 
            { 
                fav.IsDeleted = true;
                fav.LastModified = DateTime.UtcNow;
                await _db.SaveChangesAsync(); 
            }
            var count = await FavoriteCountAsync(sessionId);
            if (fav != null) await SessionRealtime.PushCountsAsync(_db, _realtime, sessionId, null, count, userId, false);
            return new SessionSaveResponseDto("Session removed from favorites.", count);
        }

        private Task<int> FavoriteCountAsync(Guid sessionId) =>
            _db.Favorites.CountAsync(f => f.SessionId == sessionId);
    }
}
