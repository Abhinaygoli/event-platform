using EventPlatform.Application.DTOs.Agenda;
using EventPlatform.Application.DTOs.Common;
using System;
using System.Collections.Generic;
using System.Linq;
using System.Text;
using System.Threading.Tasks;

namespace EventPlatform.Application.Interfaces
{
    public interface IAgendaService
    {
        /// <summary>Gets the user's agenda items in a UTC time range, optionally filtered by event.</summary>
        Task<List<AgendaItemResponseDto>> GetMyAgendaAsync(Guid userId, DateTime fromUtc, DateTime toUtc, Guid? eventId);

        /// <summary>Gets daily agenda counts using the client's timezone offset.</summary>
        Task<List<AgendaDaySummaryDto>> GetAgendaDaysAsync(Guid userId, int tzOffsetMinutes, Guid? eventId);

        /// <summary>Gets events represented in the user's agenda.</summary>
        Task<List<AgendaEventOptionDto>> GetAgendaEventsAsync(Guid userId);

        /// <summary>Adds a session to the user's agenda.</summary>
        Task<SessionSaveResponseDto> AddToAgendaAsync(Guid sessionId, Guid userId);

        /// <summary>Removes a session from the user's agenda.</summary>
        Task<SessionSaveResponseDto> RemoveFromAgendaAsync(Guid sessionId, Guid userId);

        /// <summary>Gets the user's agenda, favorite, and registration counts.</summary>
        Task<MyActivityCountsDto> GetMyActivityCountsAsync(Guid userId, CancellationToken ct = default);
    }
}
