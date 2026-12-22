using System;
using System.Collections.Generic;
using System.Linq;
using System.Text;
using System.Threading.Tasks;

namespace EventPlatform.Application.DTOs.Common
{
    public class PagedResultDto<T>
    {
        public List<T> Items { get; set; } = new();
        public int TotalCount { get; set; }

        public int CurrentCount { get; set; }

        public int SessionsCount { get; set; } // optional, for events listing

        public int AttendeeCount { get; set; } // optional, for events listing

        public bool IsRegistered { get; set; } // optional, for events listing

        public int RegisteredEventCount { get; set; } // optional, for user dashboard
        public int Page { get; set; }
        public int PageSize { get; set; }
        public int TotalPages { get; set; }
        public bool HasNext => Page < TotalPages;
        public bool HasPrev => Page > 1;
    }
}
