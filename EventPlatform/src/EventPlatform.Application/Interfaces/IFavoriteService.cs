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
        Task<FavoritesResponseDto> GetMyFavoritesAsync(Guid userId, Guid? eventId);
        Task<SessionSaveResponseDto> AddFavoriteAsync(Guid sessionId, Guid userId);
        Task<SessionSaveResponseDto> RemoveFavoriteAsync(Guid sessionId, Guid userId);
    }
}
