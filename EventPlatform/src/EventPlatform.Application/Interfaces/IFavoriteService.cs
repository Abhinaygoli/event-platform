using EventPlatform.Application.DTOs.Common;
using EventPlatform.Application.DTOs.Favorites;
using System;
using System.Collections.Generic;
using System.Linq;
using System.Text;
using System.Threading.Tasks;

namespace EventPlatform.Application.Interfaces
{
    public interface IFavoriteService
    {
        /// <summary>Gets the user's favorite sessions, optionally filtered by event.</summary>
        Task<FavoritesResponseDto> GetMyFavoritesAsync(Guid userId, Guid? eventId);

        /// <summary>Adds a session to the user's favorites.</summary>
        Task<SessionSaveResponseDto> AddFavoriteAsync(Guid sessionId, Guid userId);

        /// <summary>Removes a session from the user's favorites.</summary>
        Task<SessionSaveResponseDto> RemoveFavoriteAsync(Guid sessionId, Guid userId);
    }
}
