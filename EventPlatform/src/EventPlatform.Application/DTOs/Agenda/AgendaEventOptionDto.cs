using System;
using System.Collections.Generic;
using System.Linq;
using System.Text;
using System.Threading.Tasks;

namespace EventPlatform.Application.DTOs.Agenda
{
    public record AgendaEventOptionDto(Guid Id, string Title, DateTime StartDate, DateTime EndDate, int SessionCount);
}
