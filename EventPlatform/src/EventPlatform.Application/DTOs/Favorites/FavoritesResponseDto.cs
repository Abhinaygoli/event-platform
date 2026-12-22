using System;
using System.Collections.Generic;
using System.Linq;
using System.Text;
using System.Threading.Tasks;

namespace EventPlatform.Application.DTOs.Favorites
{
    public class FavoritesResponseDto
    {
        public int TotalCount { get; set; }                       // across all events, for the stat card
        public List<FavoriteEventOptionDto> Events { get; set; } = new();
        public List<FavoriteResponseDto> Items { get; set; } = new();   // filtered by eventId when given
    }
}
