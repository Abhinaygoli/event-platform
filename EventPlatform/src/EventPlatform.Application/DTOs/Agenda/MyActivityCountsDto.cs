using System;
using System.Collections.Generic;
using System.Linq;
using System.Text;
using System.Threading.Tasks;

namespace EventPlatform.Application.DTOs.Agenda
{
    public record MyActivityCountsDto(int AgendaCount, int FavoritesCount, int RegistrationsCount);
}
