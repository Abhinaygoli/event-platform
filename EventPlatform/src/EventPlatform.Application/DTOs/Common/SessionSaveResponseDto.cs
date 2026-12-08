using System;
using System.Collections.Generic;
using System.Linq;
using System.Text;
using System.Threading.Tasks;

namespace EventPlatform.Application.DTOs.Common
{
    public class SessionSaveResponseDto
    {
        public string Message { get; set; } = string.Empty;
        public int Count { get; set; }
        public SessionSaveResponseDto(string msg, int count) { Message = msg; Count = count; }
    }
}
