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
        Task<PagedResultDto<EventResponseDto>> GetAllAsync(int page, int pageSize, Guid? currentUserId, string? status, string? searchKey);
        //Task<List<EventSummaryDto>> GetAllSummariesAsync();
        Task<EventResponseDto> GetByIdAsync(Guid id, Guid? currentUserId);
        Task<EventResponseDto> CreateAsync(CreateEventDto dto, Guid adminId);
        Task<EventResponseDto> UpdateAsync(Guid id, UpdateEventDto dto, Guid adminId);
        Task DeleteAsync(Guid id);
        Task<EventRegistrationResponseDto> RegisterAsync(Guid eventId, Guid userId);
        Task<EventRegistrationResponseDto> UnregisterAsync(Guid eventId, Guid userId);
        Task<PagedResultDto<EventResponseDto>> GetAttendeeRegisteredEventsAsync(int page, int pageSize, Guid userId, string? status, string? searchKey);

        Task<EventLocateDto?> LocateEventsAsync(Guid eventId, string status, int pageSize, string searchKey);

        Task<AdminActivityCountDto> GetSummaryAsync();
    }
}
