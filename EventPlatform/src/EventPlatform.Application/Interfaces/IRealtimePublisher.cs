using EventPlatform.Application.DTOs.Notifications;
using System;
using System.Collections.Generic;
using System.Linq;
using System.Text;
using System.Threading.Tasks;

namespace EventPlatform.Application.Interfaces
{
    public interface IRealtimePublisher
    {
        /// <summary>Pushes a notification to a user's connected clients.</summary>
        Task PushNotificationAsync(Guid userId, NotificationDto notification);

        /// <summary>Pushes updated counts for an event session.</summary>
        Task PushSessionCountsAsync(Guid eventId, SessionCountsDto counts);

        /// <summary>Pushes a session change to clients, optionally including tab and count updates.</summary>
        Task PushSessionsChangedAsync(Guid eventId, Guid sessionId, string? fromTab = null, string? toTab = null, int? sessionCount = null);

        /// <summary>Pushes a user's notification state and unread count.</summary>
        Task PushNotificationsChangedAsync(Guid userId, Guid? id, bool isRead, int unreadCount);

        /// <summary>Pushes a change to a user's agenda or favorites.</summary>
        Task PushMyListChangedAsync(Guid userId, string kind, Guid sessionId, bool added);

        /// <summary>Pushes an update to a speaker's session list.</summary>
        Task PushSpeakerSessionsChangedAsync(Guid speakerUserId, string? fromTab, string? toTab);

        /// <summary>Pushes a notification deletion and the updated unread count.</summary>
        Task PushNotificationsDeletedAsync(Guid userId, Guid? id, int unreadCount);
    }
}
