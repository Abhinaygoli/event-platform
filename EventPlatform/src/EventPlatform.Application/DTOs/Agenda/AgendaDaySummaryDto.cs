using System;
using System.Collections.Generic;
using System.Linq;
using System.Text;
using System.Threading.Tasks;

namespace EventPlatform.Application.DTOs.Agenda
{
    public record AgendaDaySummaryDto(string Date, int Count, int CancelledCount, DateTime LastEndTime);
}
