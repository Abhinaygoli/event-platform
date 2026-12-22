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
        Task PushNotificationAsync(Guid userId, NotificationDto notification);
        Task PushSessionCountsAsync(Guid eventId, SessionCountsDto counts);
        Task PushSessionsChangedAsync(Guid eventId, Guid sessionId, string? fromTab = null, string? toTab = null, int? sessionCount = null);
        Task PushNotificationsChangedAsync(Guid userId, Guid? id, bool isRead, int unreadCount);
        Task PushMyListChangedAsync(Guid userId, string kind, Guid sessionId, bool added);
        Task PushSpeakerSessionsChangedAsync(Guid speakerUserId, string? fromTab, string? toTab);
        Task PushNotificationsDeletedAsync(Guid userId, Guid? id, int unreadCount);
    }
}
