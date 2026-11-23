using EventPlatform.Application.DTOs.Common;
using EventPlatform.Application.DTOs.Favorites;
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
    public class FavoriteService : IFavoriteService
    {
        private readonly AppDbContext _db;

        public FavoriteService(AppDbContext db)
        {
            _db = db;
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
                .ToListAsync();

            // Items: optionally filtered. No Include() needed, Select() projects only what it uses
            var items = await mine
                .Where(f => eventId == null || f.Session.EventId == eventId)
                .OrderBy(f => f.Session.StartTime)
                .Select(f => new FavoriteResponseDto
                {
                    Id = f.Id,
                    SessionId = f.SessionId,
                    SessionTitle = f.Session.Title,
                    EventTitle = f.Session.Event.Title,
                    StartTime = f.Session.StartTime,
                    SpeakerName = f.Session.Speaker != null ? f.Session.Speaker.User.Name : null,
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

        public async Task<MessageResponseDto> AddFavoriteAsync(Guid sessionId, Guid userId)
        {
            if (!await _db.Sessions.AnyAsync(s => s.Id == sessionId))
                throw new KeyNotFoundException("Session not found.");

            var existing = await _db.Favorites
                .IgnoreQueryFilters()
                .FirstOrDefaultAsync(f => f.UserId == userId && f.SessionId == sessionId);

            if (existing != null)
            {
                if (!existing.IsDeleted)
                    throw new InvalidOperationException("Session already in your favorites.");

                existing.IsDeleted = false;
                existing.CreatedAt = DateTime.UtcNow;
                await _db.SaveChangesAsync();
                return new MessageResponseDto("Session added to favorites.");
            }

            _db.Favorites.Add(new Favorite { UserId = userId, SessionId = sessionId });
            await _db.SaveChangesAsync();
            return new MessageResponseDto("Session added to favorites.");
        }

        public async Task<MessageResponseDto> RemoveFavoriteAsync(Guid sessionId, Guid userId)
        {
            var fav = await _db.Favorites
                .FirstOrDefaultAsync(f => f.UserId == userId && f.SessionId == sessionId)
                ?? throw new KeyNotFoundException("Session not in favorites.");

            //_db.Favorites.Remove(fav);
            fav.IsDeleted = true;
            await _db.SaveChangesAsync();
            return new MessageResponseDto("Session removed from favorites.");
        }
    }
}
