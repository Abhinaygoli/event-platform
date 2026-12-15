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
    }
}
