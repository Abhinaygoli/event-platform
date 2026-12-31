using EventPlatform.Application.DTOs.Common;
using EventPlatform.Application.DTOs.Sessions;
using System;
using System.Collections.Generic;
using System.Linq;
using System.Text;
using System.Threading.Tasks;

namespace EventPlatform.Application.Interfaces
{
    public interface ISessionService
    {
        /// <summary>Gets a page of sessions for an event, optionally filtered by status.</summary>
        Task<PagedResultDto<SessionResponseDto>> GetByEventAsync(Guid eventId, int page, int pageSize, Guid? userId, string? status);

        /// <summary>Gets a page of public, non-cancelled sessions assigned to a speaker.</summary>
        Task<PagedResultDto<SessionResponseDto>> GetBySpeakerAsync(Guid speakerId, int page, int pageSize);

        /// <summary>Gets a page of sessions assigned to a speaker, optionally filtered by status.</summary>
        Task<PagedResultDto<SessionResponseDto>> GetMySessionsAsync(int page, int pageSize, Guid? speakerId, string? status);

        /// <summary>Gets a session by ID, including user-specific state when a user is provided.</summary>
        Task<SessionResponseDto> GetByIdAsync(Guid id, Guid? userId);

        /// <summary>Creates a session.</summary>
        Task<SessionResponseDto> CreateAsync(CreateSessionDto dto);

        /// <summary>Updates a session.</summary>
        Task<SessionResponseDto> UpdateAsync(Guid id, UpdateSessionDto dto);

        /// <summary>Updates a session's status and any supplied dates.</summary>
        Task<MessageResponseDto> UpdateStatusAsync(Guid id, UpdateSessionStatusDto dto);

        /// <summary>Deletes a session by ID.</summary>
        Task DeleteAsync(Guid id);

        /// <summary>Finds a session's page position in an event's session listing.</summary>
        Task<SessionLocateResultDto?> LocateSessionAsync(Guid eventId, Guid sessionId, string? status, int pageSize);
    }
}
