using System;
using System.Collections.Generic;
using System.Linq;
using System.Text;
using System.Threading.Tasks;

namespace EventPlatform.Application.DTOs.Favorites
{
    public class FavoriteEventOptionDto
    {
        public Guid Id { get; set; }
        public string Title { get; set; } = "";
        public int Count { get; set; }
    }
}
