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
        Task<NotificationPageDto> GetMyAsync(Guid userId, int skip = 0, int take = 20);
        Task<int> GetUnreadCountAsync(Guid userId);
        Task MarkReadAsync(Guid userId, Guid id);
        Task MarkAllReadAsync(Guid userId);
        Task MarkUnreadAsync(Guid userId, Guid id);
        Task MarkAllUnreadAsync(Guid userId);
        Task DeleteAsync(Guid userId, Guid id);
        Task DeleteAllAsync(Guid userId);

        // Triggers. They never throw: a notification failure must not fail the admin's action.
        Task NotifySessionAgendaUsersAsync(Guid sessionId, Guid eventId, string type, string message);
        Task NotifyEventRegistrantsAsync(Guid eventId, string type, string message, Guid? sessionId = null);
        Task NotifyUsersAsync(IReadOnlyCollection<Guid> userIds, Guid? eventId, string type, string message);
        Task<int> SendEventAnnouncementAsync(Guid eventId, string message);
        Task NotifySpeakerAsync(Guid speakerId, Guid eventId, Guid sessionId, string type, string message);
        Task NotifySpeakerAgendaMilestoneAsync(Guid sessionId, int count);
    }
}
