using EventPlatform.Application.DTOs.Analytics;
using EventPlatform.Application.Interfaces;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;

namespace EventPlatform.API.Controllers
{
    [ApiController]
    [Route("api/admin/analytics")]
    [Authorize(Roles = "Admin")] // match whatever your other admin controllers use
    public class AnalyticsController : ControllerBase
    {
        private static readonly int[] AllowedDays = { 7, 30, 90 };
        private const int MinOffsetMinutes = -720;
        private const int MaxOffsetMinutes = 840;

        private readonly IAnalyticsService _analytics;

        public AnalyticsController(IAnalyticsService analytics)
        {
            _analytics = analytics;
        }

        /// <summary>
        /// Dashboard overview: summary totals, registration trend, session fill rates, top favorites.
        /// </summary>
        /// <param name="eventId">Optional event filter. Omit for all events.</param>
        /// <param name="days">Trend window: 7, 30 or 90.</param>
        /// <param name="tzOffsetMinutes">Client offset from UTC in minutes (IST = 330). Defaults to UTC.</param>
        [HttpGet]
        [ProducesResponseType(typeof(AnalyticsOverviewDto), StatusCodes.Status200OK)]
        [ProducesResponseType(StatusCodes.Status400BadRequest)]
        [ProducesResponseType(StatusCodes.Status401Unauthorized)]
        [ProducesResponseType(StatusCodes.Status403Forbidden)]
        public async Task<ActionResult<AnalyticsOverviewDto>> GetOverview(
            [FromQuery] Guid? eventId,
            [FromQuery] int days = 30,
            [FromQuery] int tzOffsetMinutes = 0,
            CancellationToken ct = default)
        {
            if (!AllowedDays.Contains(days))
                return BadRequest(new { message = "days must be 7, 30 or 90." });

            if (tzOffsetMinutes < MinOffsetMinutes || tzOffsetMinutes > MaxOffsetMinutes)
                return BadRequest(new { message = "tzOffsetMinutes must be between -720 and 840." });

            var result = await _analytics.GetOverviewAsync(eventId, days, tzOffsetMinutes, ct);
            return Ok(result);
        }
    }
}
