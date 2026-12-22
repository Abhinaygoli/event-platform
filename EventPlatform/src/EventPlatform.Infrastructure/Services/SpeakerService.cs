using EventPlatform.Application.DTOs.Speakers;
using EventPlatform.Application.Interfaces;
using EventPlatform.Domain.Entities;
using EventPlatform.Infrastructure.Data;
using Microsoft.EntityFrameworkCore;
using System;
using System.Collections.Generic;
using System.Linq;
using System.Linq.Expressions;
using System.Threading.Tasks;

namespace EventPlatform.Infrastructure.Services
{
    public class SpeakerService : ISpeakerService
    {
        private readonly AppDbContext _db;

        public SpeakerService(AppDbContext db)
        {
            _db = db;
        }

        public async Task<List<SpeakerResponseDto>> GetAllAsync()
        {
            return await _db.Speakers
                .AsNoTracking()
                .Select(ToDto)
                .ToListAsync();
        }

        public async Task<SpeakerResponseDto> GetByIdAsync(Guid id)
        {
            return await _db.Speakers
                .AsNoTracking()
                .Where(s => s.Id == id)
                .Select(ToDto)
                .FirstOrDefaultAsync()
                ?? throw new KeyNotFoundException("Speaker not found.");
        }

        public async Task<SpeakerResponseDto> GetByUserIdAsync(Guid userId)
        {
            return await _db.Speakers
                .AsNoTracking()
                .Where(s => s.UserId == userId)
                .Select(ToDto)
                .FirstOrDefaultAsync()
                ?? throw new KeyNotFoundException("Speaker profile not found.");
        }

        public async Task<SpeakerResponseDto> CreateAsync(CreateSpeakerDto dto, Guid userId)
        {
            ValidateProfile(dto.Bio, dto.Company, dto.Designation);
            // Verify user exists and has Speaker role
            if (!await _db.Users.AnyAsync(u => u.Id == userId))
                throw new KeyNotFoundException("User not found.");

            if (await _db.Speakers.AnyAsync(s => s.UserId == userId))
                throw new InvalidOperationException("Speaker profile already exists.");

            var speaker = new Speaker
            {
                UserId = userId,
                Bio = dto.Bio,
                Company = dto.Company,
                Designation = dto.Designation,
                PhotoUrl = dto.PhotoUrl,
                LinkedInUrl = dto.LinkedInUrl
            };

            _db.Speakers.Add(speaker);
            await _db.SaveChangesAsync();
            return await GetByUserIdAsync(userId);
        }

        public async Task<SpeakerResponseDto> UpdateAsync(Guid userId, UpdateSpeakerDto dto)
        {
            ValidateProfile(dto.Bio, dto.Company, dto.Designation);
            var speaker = await _db.Speakers
                .FirstOrDefaultAsync(s => s.UserId == userId)
                ?? throw new KeyNotFoundException("Speaker profile not found.");

            speaker.Bio = dto.Bio;
            speaker.Company = dto.Company;
            speaker.Designation = dto.Designation;
            speaker.PhotoUrl = dto.PhotoUrl;
            speaker.LinkedInUrl = dto.LinkedInUrl;
            speaker.LastModified = DateTime.UtcNow;

            await _db.SaveChangesAsync();
            return await GetByUserIdAsync(userId);
        }

        private static readonly Expression<Func<Speaker, SpeakerResponseDto>> ToDto = s => new SpeakerResponseDto
        {
            Id = s.Id,
            UserId = s.UserId,
            Name = s.User.Name ?? string.Empty,
            Email = s.User.Email ?? string.Empty,
            Bio = s.Bio,
            Company = s.Company,
            Designation = s.Designation,
            PhotoUrl = s.PhotoUrl,
            LinkedInUrl = s.LinkedInUrl,
            SessionCount = s.Sessions.Count()
        };

        private static void ValidateProfile(string? bio, string? company, string? designation)
        {
            var missing = new List<string>();

            if (string.IsNullOrWhiteSpace(bio)) missing.Add("Bio");
            if (string.IsNullOrWhiteSpace(company)) missing.Add("Company");
            if (string.IsNullOrWhiteSpace(designation)) missing.Add("Designation");

            if (missing.Count > 0)
                throw new ArgumentException(
                    $"Please fill in the following required field(s): {string.Join(", ", missing)}.");
        }
    }
}
