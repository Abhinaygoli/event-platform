using EventPlatform.Application.Constants;
using EventPlatform.Application.DTOs.Auth;
using EventPlatform.Application.Interfaces;
using EventPlatform.Domain.Entities;
using EventPlatform.Domain.Enums;
using EventPlatform.Infrastructure.Data;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Configuration;
using Microsoft.IdentityModel.Tokens;
using System;
using System.Collections.Generic;
using System.IdentityModel.Tokens.Jwt;
using System.Linq;
using System.Security.Claims;
using System.Security.Cryptography;
using System.Text;
using System.Threading.Tasks;

namespace EventPlatform.Infrastructure.Services
{
    public class AuthService : IAuthService
    {
        private readonly AppDbContext _db;
        private readonly IConfiguration _config;
        private readonly INotificationService _notifications;

        /// <summary>Initializes authentication operations with persistence, configuration, and notifications.</summary>
        public AuthService(AppDbContext db, IConfiguration config, INotificationService notifications)
        {
            _db = db;
            _config = config;
            _notifications = notifications;
        }

        /// <summary>Creates an account and returns its access and refresh tokens.</summary>
        public async Task<(AuthResponseDto response, string refreshToken)> RegisterAsync(RegisterDto dto)
        {
            var email = dto.Email.Trim().ToLowerInvariant();
            if (string.IsNullOrEmpty(email) || string.IsNullOrEmpty(dto.Password) || string.IsNullOrEmpty(dto.Name) || string.IsNullOrEmpty(dto.Role))
                throw new ArgumentException("Email, password, name, and role are required.");

            if (await _db.Users.AnyAsync(u => u.Email == dto.Email.ToLower()))
                throw new InvalidOperationException("Email already registered.");

            if (!Enum.TryParse<UserRole>(dto.Role, true, out var role))
                role = UserRole.Attendee;

            var user = new User
            {
                Name = dto.Name.Trim(),
                Email = dto.Email.ToLower().Trim(),
                PasswordHash = BCrypt.Net.BCrypt.HashPassword(dto.Password),
                Role = role
            };

            _db.Users.Add(user);
            _db.UserActivities.Add(new UserActivity
            {
                UserId = user.Id,
                Type = UserActivityType.Registered,
                OccurredAtUtc = user.CreatedAt
            });
            await _db.SaveChangesAsync();
            if (user.Role == UserRole.Attendee)
                await _notifications.NotifyUsersAsync(new[] { user.Id }, null, NotificationTypes.Welcome,
                    "Welcome to EventPlatform! Browse upcoming events and register to build your agenda.");
            return await GenerateTokensAsync(user);
        }

        /// <summary>Validates credentials and returns a new access and refresh token pair.</summary>
        public async Task<(AuthResponseDto response, string refreshToken)> LoginAsync(LoginDto dto)
        {
            var email = dto.Email.Trim().ToLower();
            if (string.IsNullOrEmpty(email) || string.IsNullOrEmpty(dto.Password))
                throw new ArgumentException("Email and password are required.");

            var user = await _db.Users
                .FirstOrDefaultAsync(u => u.Email == dto.Email.ToLower().Trim());

            if (user == null || !BCrypt.Net.BCrypt.Verify(dto.Password, user.PasswordHash))
                throw new UnauthorizedAccessException("Invalid email or password.");
            if (user.Role == UserRole.Attendee &&
                !await _db.Notifications.IgnoreQueryFilters().AnyAsync(n => n.UserId == user.Id && n.Type == NotificationTypes.Welcome))
                            await _notifications.NotifyUsersAsync(new[] { user.Id }, null, NotificationTypes.Welcome,
                                "Welcome to EventPlatform! Browse upcoming events and register to build your agenda.");
            _db.UserActivities.Add(new UserActivity
            {
                UserId = user.Id,
                Type = UserActivityType.Login,
                OccurredAtUtc = DateTime.UtcNow
            });
            return await GenerateTokensAsync(user);
        }

        /// <summary>Validates and rotates a refresh token, revoking expired matching sessions.</summary>
        public async Task<(AuthResponseDto response, string newRefreshToken)> RefreshTokenAsync(
            string refreshToken)
        {
            if (string.IsNullOrEmpty(refreshToken))
                throw new UnauthorizedAccessException("No active session. Please log in.");
            // Look for a user with this exact token that is still valid
            var user = await _db.Users
                .FirstOrDefaultAsync(u =>
                    u.RefreshToken == refreshToken &&
                    u.RefreshTokenExpiry > DateTime.UtcNow);

            if (user == null)
            {
                // Token not found as valid — check if it exists but expired
                // This indicates possible token reuse/theft scenario
                var suspectedUser = await _db.Users
                    .FirstOrDefaultAsync(u => u.RefreshToken == refreshToken);

                if (suspectedUser != null)
                        {
                            // Attacker may have used a stolen token after it expired.
                            // Revoke the entire session to protect the legitimate user.
                            suspectedUser.RefreshToken = null;
                            suspectedUser.RefreshTokenExpiry = null;
                            suspectedUser.LastModified = DateTime.UtcNow;
                            await _db.SaveChangesAsync();
                        }

                throw new UnauthorizedAccessException("Invalid or expired refresh token.");
            }

            // Token is valid — rotate it immediately
            // Old token is overwritten, so it can never be used again
            return await GenerateTokensAsync(user);
        }

        /// <summary>Revokes the session associated with a refresh token when it exists.</summary>
        public async Task RevokeRefreshTokenAsync(string refreshToken)
        {
            var user = await _db.Users
                .FirstOrDefaultAsync(u => u.RefreshToken == refreshToken);

            if (user == null) return;

            user.RefreshToken = null;
            user.RefreshTokenExpiry = null;
            user.LastModified = DateTime.UtcNow;
            _db.UserActivities.Add(new UserActivity
            {
                UserId = user.Id,
                Type = UserActivityType.Logout,
                OccurredAtUtc = DateTime.UtcNow
            });
            await _db.SaveChangesAsync();
        }

        /// <summary>Creates a signed access token and persists a newly rotated refresh token.</summary>
        private async Task<(AuthResponseDto response, string refreshToken)> GenerateTokensAsync(
            User user)
        {
            var jwtSettings = _config.GetSection("JwtSettings");
            var secretKey = jwtSettings["Secret"]!;
            var issuer = jwtSettings["Issuer"]!;
            var audience = jwtSettings["Audience"]!;
            var expiryMin = int.Parse(jwtSettings["ExpiryMinutes"] ?? "60");
            var refreshExpiryDays = int.Parse(jwtSettings["RefreshExpiryDays"] ?? "7");

            var key = new SymmetricSecurityKey(Encoding.UTF8.GetBytes(secretKey));
            var creds = new SigningCredentials(key, SecurityAlgorithms.HmacSha256);

            var claims = new[]
            {
            new Claim(JwtRegisteredClaimNames.Sub,   user.Id.ToString()),
            new Claim(JwtRegisteredClaimNames.Email, user.Email),
            new Claim(ClaimTypes.NameIdentifier,     user.Id.ToString()),
            new Claim(ClaimTypes.Name,               user.Name),
            new Claim(ClaimTypes.Role,               user.Role.ToString()),
            new Claim(JwtRegisteredClaimNames.Jti,   Guid.NewGuid().ToString())
        };

            var expiry = DateTime.UtcNow.AddMinutes(expiryMin);
            var jwtToken = new JwtSecurityToken(
                issuer: issuer,
                audience: audience,
                claims: claims,
                expires: expiry,
                signingCredentials: creds
            );

            var accessToken = new JwtSecurityTokenHandler().WriteToken(jwtToken);
            var refreshToken = GenerateRefreshToken();

            // Rotation: overwrite old refresh token in DB with new one
            user.RefreshToken = refreshToken;
            user.RefreshTokenExpiry = DateTime.UtcNow.AddDays(refreshExpiryDays);
            user.LastModified = DateTime.UtcNow;
            await _db.SaveChangesAsync();

            var response = new AuthResponseDto
            {
                AccessToken = accessToken,
                Name = user.Name,
                Email = user.Email,
                Role = user.Role.ToString(),
                ExpiresAt = expiry
            };

            return (response, refreshToken);
        }

        /// <summary>Generates a cryptographically random refresh token.</summary>
        private static string GenerateRefreshToken()
        {
            var bytes = RandomNumberGenerator.GetBytes(64);
            return Convert.ToBase64String(bytes);
        }
    }
}
