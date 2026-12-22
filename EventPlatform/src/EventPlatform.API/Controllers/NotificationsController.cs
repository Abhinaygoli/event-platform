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

        /// <summary>Gets a page of the user's notifications with its unread count.</summary>
        [HttpGet]
        [HttpGet]
        public async Task<IActionResult> GetMine([FromQuery] int skip = 0, [FromQuery] int take = 20)
        {
            skip = Math.Max(0, skip);
            take = Math.Clamp(take, 1, 50);
            var userId = User.GetUserId();
            var page = await _notifications.GetMyAsync(userId, skip, take);
            return Ok(new
            {
                unreadCount = await _notifications.GetUnreadCountAsync(userId),
                items = page.Items,
                hasMore = page.HasMore
            });
        }

        /// <summary>Gets the number of unread notifications for the current user.</summary>
        [HttpGet("unread-count")]
        public async Task<IActionResult> UnreadCount() =>
            Ok(new { unreadCount = await _notifications.GetUnreadCountAsync(User.GetUserId()) });

        /// <summary>Marks a notification as read.</summary>
        [HttpPatch("{id:guid}/read")]
        public async Task<IActionResult> MarkRead(Guid id)
        {
            await _notifications.MarkReadAsync(User.GetUserId(), id);
            return NoContent();
        }

        /// <summary>Marks all notifications as read.</summary>
        [HttpPatch("read-all")]
        public async Task<IActionResult> MarkAllRead()
        {
            await _notifications.MarkAllReadAsync(User.GetUserId());
            return NoContent();
        }

        /// <summary>Marks a notification as unread.</summary>
        [HttpPatch("{id:guid}/unread")]
        public async Task<IActionResult> MarkUnread(Guid id)
        {
            await _notifications.MarkUnreadAsync(User.GetUserId(), id);
            return NoContent();
        }

        /// <summary>Marks all notifications as unread.</summary>
        [HttpPatch("unread-all")]
        public async Task<IActionResult> MarkAllUnread()
        {
            await _notifications.MarkAllUnreadAsync(User.GetUserId());
            return NoContent();
        }
        /// <summary>Deletes a notification belonging to the current user.</summary>
        [HttpDelete("{id:guid}")]
        public async Task<IActionResult> Delete(Guid id) 
        {
            await _notifications.DeleteAsync(User.GetUserId(), id); 
            return NoContent(); 
        }

        /// <summary>Deletes all notifications belonging to the current user.</summary>
        [HttpDelete]
        public async Task<IActionResult> DeleteAll() 
        { 
            await _notifications.DeleteAllAsync(User.GetUserId()); 
            return NoContent(); 
        }

        /// <summary>Sends an announcement to attendees registered for an event.</summary>
        [HttpPost("{eventId:guid}/announcements")]
        [Authorize(Roles = "Admin")]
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
