using EventPlatform.Application.DTOs.Common;
using EventPlatform.Application.DTOs.Events;
using EventPlatform.Application.DTOs.Registrations;
using EventPlatform.Application.DTOs.Admin;
using System;
using System.Collections.Generic;
using System.Linq;
using System.Text;
using System.Threading.Tasks;

namespace EventPlatform.Application.Interfaces
{
    public interface IEventService
    {
        /// <summary>Gets a page of events matching the optional status and search filters.</summary>
        Task<PagedResultDto<EventResponseDto>> GetAllAsync(int page, int pageSize, Guid? currentUserId, string? status, string? searchKey);

        /// <summary>Gets an event by ID, including the current user's registration state when available.</summary>
        Task<EventResponseDto> GetByIdAsync(Guid id, Guid? currentUserId);

        /// <summary>Creates an event on behalf of an administrator.</summary>
        Task<EventResponseDto> CreateAsync(CreateEventDto dto, Guid adminId);

        /// <summary>Updates an event on behalf of an administrator.</summary>
        Task<EventResponseDto> UpdateAsync(Guid id, UpdateEventDto dto, Guid adminId);

        /// <summary>Deletes an event by ID.</summary>
        Task DeleteAsync(Guid id);

        /// <summary>Registers a user for an event.</summary>
        Task<EventRegistrationResponseDto> RegisterAsync(Guid eventId, Guid userId);

        /// <summary>Cancels a user's event registration.</summary>
        Task<EventRegistrationResponseDto> UnregisterAsync(Guid eventId, Guid userId);

        /// <summary>Gets a page of events the user is registered for.</summary>
        Task<PagedResultDto<EventResponseDto>> GetAttendeeRegisteredEventsAsync(int page, int pageSize, Guid userId, string? status, string? searchKey);

        /// <summary>Finds an event's page position in the event listing.</summary>
        Task<EventLocateDto?> LocateEventsAsync(Guid eventId, string status, int pageSize, string searchKey);

        /// <summary>Gets event, session, and speaker totals for the administrator dashboard.</summary>
        Task<AdminActivityCountDto> GetSummaryAsync();
    }
}
