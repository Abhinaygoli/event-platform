using System;
using System.Collections.Generic;
using System.Linq;
using System.Text;
using System.Threading.Tasks;

namespace EventPlatform.Application.DTOs.Registrations
{
    public class EventRegistrationResponseDto
    {
        public string Message { get; set; } = string.Empty;
        public int RegistrationCount { get; set; }
        public EventRegistrationResponseDto(string msg, int count) { Message = msg; RegistrationCount = count; }

    }
}
