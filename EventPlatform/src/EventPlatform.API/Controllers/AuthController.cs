using static System.Net.Mime.MediaTypeNames;
using EventPlatform.Application.DTOs.Auth;
using EventPlatform.Application.Interfaces;
using Microsoft.AspNetCore.Mvc;
namespace EventPlatform.API.Controllers
{
    [ApiController]
    [Route("api/[controller]")]
    public class AuthController : ControllerBase
    {
        private readonly IAuthService _authService;
        private readonly IConfiguration _config;
        public AuthController(IAuthService authService, IConfiguration config)
        {
            _authService = authService;
            _config = config;
        }

        /// <summary>
        /// Registers a user, returning an access token and setting a refresh-token cookie.
        /// </summary>
        [HttpPost("register")]
        public async Task<IActionResult> Register([FromBody] RegisterDto dto)
        {
            try
            {
                var (response, refreshToken) = await _authService.RegisterAsync(dto);
                SetRefreshTokenCookie(refreshToken);
                return Ok(response);
            }
            catch (ArgumentException ex)
            {
                return BadRequest(new { message = ex.Message });
            }
            catch (InvalidOperationException ex)
            {
                return Conflict(new { message = ex.Message });
            }
        }

        /// <summary>
        /// Authenticates a user, returning an access token and setting a refresh-token cookie.
        /// </summary>
        [HttpPost("login")]
        public async Task<IActionResult> Login([FromBody] LoginDto dto)
        {
            try
            {
                var (response, refreshToken) = await _authService.LoginAsync(dto);
                SetRefreshTokenCookie(refreshToken);
                return Ok(response);
            }
            catch (ArgumentException ex) { return BadRequest(new { message = ex.Message }); }
            catch (UnauthorizedAccessException ex) { return Unauthorized(new { message = ex.Message }); }
        }

        /// <summary>
        /// Exchanges the refresh-token cookie for a new access token and rotated cookie.
        /// </summary>
        [HttpPost("refresh")]
        public async Task<IActionResult> Refresh()
        {
            var refreshToken = Request.Cookies["ep_refresh_token"];

            if (string.IsNullOrEmpty(refreshToken))
                return Unauthorized(new { message = "No refresh token cookie found." });

            try
            {
                var (response, newRefreshToken) = await _authService.RefreshTokenAsync(refreshToken);
                SetRefreshTokenCookie(newRefreshToken);
                return Ok(response);
            }
            catch (UnauthorizedAccessException ex)
            {
                DeleteRefreshTokenCookie();
                return Unauthorized(new { message = ex.Message });
            }
        }

        /// <summary>
        /// Revokes the refresh token, if present, and deletes its cookie.
        /// </summary>
        [HttpPost("logout")]
        public async Task<IActionResult> Logout()
        {
            var refreshToken = Request.Cookies["ep_refresh_token"];

            if (!string.IsNullOrEmpty(refreshToken))
                await _authService.RevokeRefreshTokenAsync(refreshToken);

            DeleteRefreshTokenCookie();
            return Ok(new { message = "Logged out successfully." });
        }

        /// <summary>Sets the refresh-token cookie using environment-specific security options.</summary>
        private void SetRefreshTokenCookie(string refreshToken)
        {
            var envFromConfig = _config["ASPNETCORE_ENVIRONMENT"];
            var envFromEnvVar = Environment.GetEnvironmentVariable("ASPNETCORE_ENVIRONMENT");
            var isProd = string.Equals(envFromConfig, "Production", StringComparison.OrdinalIgnoreCase)
                      || string.Equals(envFromEnvVar, "Production", StringComparison.OrdinalIgnoreCase);

            double refreshExpiryDays = 7;
            var refreshExpiryValue = _config["JwtSettings:RefreshExpiryDays"];
            if (!string.IsNullOrEmpty(refreshExpiryValue) && double.TryParse(refreshExpiryValue, out var parsedDays))
            {
                refreshExpiryDays = parsedDays;
            }

            Response.Cookies.Append("ep_refresh_token", refreshToken, new CookieOptions
            {
                HttpOnly = true,   // JS cannot read this — prevents XSS theft
                Secure = isProd, // HTTPS only in production
                SameSite = isProd
                    ? SameSiteMode.None  // required for cross-origin on Render
                    : SameSiteMode.Lax,  // relaxed for localhost development
                Expires = DateTime.UtcNow.AddDays(refreshExpiryDays),
                Path = "/api/auth"
            });
        }

        /// <summary>Deletes the refresh-token cookie using matching environment-specific options.</summary>
        private void DeleteRefreshTokenCookie()
        {
            var envFromConfig = _config["ASPNETCORE_ENVIRONMENT"];
            var envFromEnvVar = Environment.GetEnvironmentVariable("ASPNETCORE_ENVIRONMENT");
            var isProd = string.Equals(envFromConfig, "Production", StringComparison.OrdinalIgnoreCase)
                      || string.Equals(envFromEnvVar, "Production", StringComparison.OrdinalIgnoreCase);

            Response.Cookies.Delete("ep_refresh_token", new CookieOptions
            {
                HttpOnly = true,
                Secure = isProd,
                SameSite = isProd ? SameSiteMode.None : SameSiteMode.Lax,
                Path = "/api/auth"
            });
        }
    }
}
