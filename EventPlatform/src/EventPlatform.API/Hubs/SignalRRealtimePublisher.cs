using EventPlatform.Application.DTOs.Notifications;
using EventPlatform.Application.Interfaces;
using Microsoft.AspNetCore.SignalR;

namespace EventPlatform.API.Hubs
{
    public class SignalRRealtimePublisher : IRealtimePublisher
    {
        private readonly IHubContext<NotificationHub> _hub;
        private readonly ILogger<SignalRRealtimePublisher> _logger;
        private readonly IHttpContextAccessor _http;

        public SignalRRealtimePublisher(IHubContext<NotificationHub> hub, ILogger<SignalRRealtimePublisher> logger, IHttpContextAccessor http)
        { _hub = hub; _logger = logger; _http = http; }

        public Task PushNotificationAsync(Guid userId, NotificationDto n) =>
            SafeSend(NotificationHub.UserGroup(userId), "ReceiveNotification", n);

        public Task PushSessionCountsAsync(Guid eventId, SessionCountsDto c) =>
            SafeSend(NotificationHub.EventGroup(eventId), "SessionCountsChanged", c, excludeOrigin: true);

        public Task PushSessionsChangedAsync(Guid eventId, Guid sessionId, string? fromTab = null, string? toTab = null, int? sessionCount = null) =>
            SafeSend(NotificationHub.EventGroup(eventId), "SessionsChanged",
             new { eventId, sessionId, fromTab, toTab, sessionCount }, excludeOrigin: true);

        public Task PushNotificationsChangedAsync(Guid userId, Guid? id, bool isRead, int unreadCount) =>
            SafeSend(NotificationHub.UserGroup(userId), "NotificationsChanged", new { id, isRead, unreadCount }, excludeOrigin: true);

        public Task PushNotificationsDeletedAsync(Guid userId, Guid? id, int unreadCount) =>
            SafeSend(NotificationHub.UserGroup(userId), "NotificationsDeleted", new { id, unreadCount }, excludeOrigin: true);

        public Task PushMyListChangedAsync(Guid userId, string kind, Guid sessionId, bool added) =>
            SafeSend(NotificationHub.UserGroup(userId), "MyListChanged", new { kind, sessionId, added }, excludeOrigin: true);

        public Task PushSpeakerSessionsChangedAsync(Guid speakerUserId, string? fromTab, string? toTab) =>
            SafeSend(NotificationHub.UserGroup(speakerUserId), "SpeakerSessionsChanged", new { fromTab, toTab });

        private async Task SafeSend(string group, string method, object payload, bool excludeOrigin = false)
        {
            try
            {
                // the connection that made this HTTP request (null for the background service)
                var origin = excludeOrigin
                    ? _http.HttpContext?.Request.Headers["X-Connection-Id"].FirstOrDefault()
                    : null;

                IClientProxy target = string.IsNullOrEmpty(origin)
                    ? _hub.Clients.Group(group)
                    : _hub.Clients.GroupExcept(group, new[] { origin });

                await target.SendAsync(method, payload);
            }
            catch (Exception ex) { _logger.LogWarning(ex, "SignalR push {Method} to {Group} failed", method, group); }
        }
    }
}
