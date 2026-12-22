using System;
using System.Collections.Generic;
using System.Linq;
using System.Text;
using System.Threading.Tasks;

namespace EventPlatform.Application.DTOs.Admin
{
    public record AdminActivityCountDto(int EventsCount, int SessionsCount, int SpeakersCount);
}
