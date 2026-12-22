using EventPlatform.Application.DTOs.Auth;
using System;
using System.Collections.Generic;
using System.Linq;
using System.Text;
using System.Threading.Tasks;

namespace EventPlatform.Application.Interfaces
{
    public interface IAuthService
    {
        /// <summary>Registers a user and returns authentication details with a refresh token.</summary>
        Task<(AuthResponseDto response, string refreshToken)> RegisterAsync(RegisterDto dto);

        /// <summary>Authenticates a user and returns authentication details with a refresh token.</summary>
        Task<(AuthResponseDto response, string refreshToken)> LoginAsync(LoginDto dto);

        /// <summary>Validates and rotates a refresh token, returning updated authentication details.</summary>
        Task<(AuthResponseDto response, string newRefreshToken)> RefreshTokenAsync(string refreshToken);

        /// <summary>Revokes a refresh token during logout.</summary>
        Task RevokeRefreshTokenAsync(string refreshToken);
    }
}
