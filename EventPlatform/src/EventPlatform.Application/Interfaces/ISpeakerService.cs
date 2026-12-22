using EventPlatform.Application.DTOs.Speakers;
using System;
using System.Collections.Generic;
using System.Linq;
using System.Text;
using System.Threading.Tasks;

namespace EventPlatform.Application.Interfaces
{
    public interface ISpeakerService
    {
        /// <summary>Gets all speakers.</summary>
        Task<List<SpeakerResponseDto>> GetAllAsync();

        /// <summary>Gets a speaker by ID.</summary>
        Task<SpeakerResponseDto> GetByIdAsync(Guid id);

        /// <summary>Gets a speaker profile by its associated user ID.</summary>
        Task<SpeakerResponseDto> GetByUserIdAsync(Guid userId);

        /// <summary>Creates a speaker profile for a user.</summary>
        Task<SpeakerResponseDto> CreateAsync(CreateSpeakerDto dto, Guid userId);

        /// <summary>Updates a speaker profile for a user.</summary>
        Task<SpeakerResponseDto> UpdateAsync(Guid userId, UpdateSpeakerDto dto);
    }
}
