using EventPlatform.Application.DTOs.Notifications;
using System;
using System.Collections.Generic;
using System.Linq;
using System.Text;
using System.Threading.Tasks;

namespace EventPlatform.Application.Interfaces
{
    public interface INotificationService
    {
        /// <summary>Gets a page of notifications for a user.</summary>
        Task<NotificationPageDto> GetMyAsync(Guid userId, int skip = 0, int take = 20);

        /// <summary>Gets the number of unread notifications for a user.</summary>
        Task<int> GetUnreadCountAsync(Guid userId);

        /// <summary>Marks one of the user's notifications as read.</summary>
        Task MarkReadAsync(Guid userId, Guid id);

        /// <summary>Marks all of the user's notifications as read.</summary>
        Task MarkAllReadAsync(Guid userId);

        /// <summary>Marks one of the user's notifications as unread.</summary>
        Task MarkUnreadAsync(Guid userId, Guid id);

        /// <summary>Marks all of the user's notifications as unread.</summary>
        Task MarkAllUnreadAsync(Guid userId);

        /// <summary>Deletes one of the user's notifications.</summary>
        Task DeleteAsync(Guid userId, Guid id);

        /// <summary>Deletes all of the user's notifications.</summary>
        Task DeleteAllAsync(Guid userId);

        /// <summary>Notifies users who have the session on their agenda.</summary>
        Task NotifySessionAgendaUsersAsync(Guid sessionId, Guid eventId, string type, string message);

        /// <summary>Notifies users registered for an event.</summary>
        Task NotifyEventRegistrantsAsync(Guid eventId, string type, string message, Guid? sessionId = null);

        /// <summary>Sends a notification to the specified users.</summary>
        Task NotifyUsersAsync(IReadOnlyCollection<Guid> userIds, Guid? eventId, string type, string message);

        /// <summary>Sends an announcement to an event's registrants and returns the recipient count.</summary>
        Task<int> SendEventAnnouncementAsync(Guid eventId, string message);

        /// <summary>Notifies a speaker about one of their sessions.</summary>
        Task NotifySpeakerAsync(Guid speakerId, Guid eventId, Guid sessionId, string type, string message);

        /// <summary>Notifies a speaker when a session reaches an agenda milestone.</summary>
        Task NotifySpeakerAgendaMilestoneAsync(Guid sessionId, int count);
    }
}
