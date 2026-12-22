using EventPlatform.API.Extensions;
using EventPlatform.Application.DTOs.Notifications;
using EventPlatform.Application.Interfaces;
using EventPlatform.Domain.Entities;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;

namespace EventPlatform.API.Controllers
{
    [ApiController]
    [Route("api/notifications")]
    [Authorize]
    public class NotificationsController : ControllerBase
    {
        private readonly INotificationService _notifications;
        public NotificationsController(INotificationService notifications) => _notifications = notifications;

        [HttpGet]
        [HttpGet]
        public async Task<IActionResult> GetMine([FromQuery] int skip = 0, [FromQuery] int take = 20)
        {
            skip = Math.Max(0, skip);
            take = Math.Clamp(take, 1, 50);          // never let a client ask for everything
            var userId = User.GetUserId();
            var page = await _notifications.GetMyAsync(userId, skip, take);
            return Ok(new
            {
                unreadCount = await _notifications.GetUnreadCountAsync(userId),
                items = page.Items,
                hasMore = page.HasMore
            });
        }

        [HttpGet("unread-count")]
        public async Task<IActionResult> UnreadCount() =>
            Ok(new { unreadCount = await _notifications.GetUnreadCountAsync(User.GetUserId()) });

        [HttpPatch("{id:guid}/read")]
        public async Task<IActionResult> MarkRead(Guid id)
        {
            await _notifications.MarkReadAsync(User.GetUserId(), id);
            return NoContent();
        }

        [HttpPatch("read-all")]
        public async Task<IActionResult> MarkAllRead()
        {
            await _notifications.MarkAllReadAsync(User.GetUserId());
            return NoContent();
        }

        [HttpPatch("{id:guid}/unread")]
        public async Task<IActionResult> MarkUnread(Guid id)
        {
            await _notifications.MarkUnreadAsync(User.GetUserId(), id);
            return NoContent();
        }

        [HttpPatch("unread-all")]
        public async Task<IActionResult> MarkAllUnread()
        {
            await _notifications.MarkAllUnreadAsync(User.GetUserId());
            return NoContent();
        }
        [HttpDelete("{id:guid}")]
        public async Task<IActionResult> Delete(Guid id) 
        {
            await _notifications.DeleteAsync(User.GetUserId(), id); 
            return NoContent(); 
        }

        [HttpDelete]
        public async Task<IActionResult> DeleteAll() 
        { 
            await _notifications.DeleteAllAsync(User.GetUserId()); 
            return NoContent(); 
        }

        [HttpPost("{eventId:guid}/announcements")]
        [Authorize(Roles = "Admin")]       // same attribute your other admin endpoints use
        public async Task<IActionResult> Announce(Guid eventId, [FromBody] AnnouncementDto dto)
        {
            var sent = await _notifications.SendEventAnnouncementAsync(eventId, dto.Message);
            return Ok(new
            {
                recipients = sent,
                message = sent == 0
                    ? "No registered attendees to notify yet."
                    : $"Announcement sent to {sent} attendee{(sent == 1 ? "" : "s")}."
            });
        }
    }
}
