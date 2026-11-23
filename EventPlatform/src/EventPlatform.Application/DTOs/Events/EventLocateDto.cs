using System;
using System.Collections.Generic;
using System.Linq;
using System.Text;
using System.Threading.Tasks;

namespace EventPlatform.Application.DTOs.Events
{
    public class EventLocateDto
    {
        public int Page { get; set; }
        public int PageSize { get; set; }
        public Guid EventId { get; set; }
    }
}
