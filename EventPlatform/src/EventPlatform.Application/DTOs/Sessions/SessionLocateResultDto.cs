using System;
using System.Collections.Generic;
using System.Linq;
using System.Text;
using System.Threading.Tasks;

namespace EventPlatform.Application.DTOs.Sessions
{
    public class SessionLocateResultDto
    {
        public int Page { get; set; }
        public int PageSize { get; set; }
        public Guid SessionId { get; set; }
        public string Tab { get; set; } = string.Empty;
    }
}
