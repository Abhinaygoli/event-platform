using EventPlatform.API.Extensions;
using EventPlatform.Application.Interfaces;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;

namespace EventPlatform.API.Controllers
{
    [ApiController]
    [Route("api/[controller]")]
    [Authorize(Roles = "Attendee")]
    public class AgendaController : ControllerBase
    {
        private readonly IAgendaService _agendaService;
        public AgendaController(IAgendaService agendaService) => _agendaService = agendaService;

        /// <summary>Get my personal agenda (all authenticated roles)</summary>
        [HttpGet]
        public async Task<IActionResult> GetMyAgenda([FromQuery] DateTimeOffset from, [FromQuery] DateTimeOffset to, [FromQuery] Guid? eventId)
        {
            var userId = User.GetUserId();
            //if (to <= from || to - from > TimeSpan.FromDays(2))
            //    return BadRequest("Invalid date range.");
            if (to <= from)
                return BadRequest("Invalid date range.");
            return Ok(await _agendaService.GetMyAgendaAsync(userId, from.UtcDateTime, to.UtcDateTime, eventId));
        }

        [HttpGet("days")]  // which days have sessions: /api/agenda/days?tzOffset=330&eventId=...
        public async Task<IActionResult> GetMyAgendaDays([FromQuery] int tzOffset = 0, [FromQuery] Guid? eventId = null)
            => Ok(await _agendaService.GetAgendaDaysAsync(User.GetUserId(), Math.Clamp(tzOffset, -840, 840), eventId));

        [HttpGet("events")]  // dropdown options
        public async Task<IActionResult> GetMyAgendaEvents()
            => Ok(await _agendaService.GetAgendaEventsAsync(User.GetUserId()));

        /// <summary>Add session to agenda</summary>
        [HttpPost("{sessionId:guid}")]
        public async Task<IActionResult> AddToAgenda(Guid sessionId)
        {
            try
            {
                var userId = User.GetUserId();
                return Ok(await _agendaService.AddToAgendaAsync(sessionId, userId));
            }
            catch (KeyNotFoundException ex) { return NotFound(new { message = ex.Message }); }
            catch (InvalidOperationException ex) { return Conflict(new { message = ex.Message }); }
        }

        /// <summary>Remove session from agenda</summary>
        [HttpDelete("{sessionId:guid}")]
        public async Task<IActionResult> RemoveFromAgenda(Guid sessionId)
        {
            try
            {
                var userId = User.GetUserId();
                return Ok(await _agendaService.RemoveFromAgendaAsync(sessionId, userId));
            }
            catch (KeyNotFoundException ex) { return NotFound(new { message = ex.Message }); }
        }

        [HttpGet("my-activity-counts")]
        public async Task<IActionResult> GetMyActivityCounts(CancellationToken ct)
        {
            var userId = User.GetUserId();
            var counts = await _agendaService.GetMyActivityCountsAsync(userId, ct);
            return Ok(counts);
        }
    }
}
