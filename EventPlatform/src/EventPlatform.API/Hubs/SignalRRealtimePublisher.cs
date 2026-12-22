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

        /// <summary>Creates the publisher used to send realtime updates to SignalR groups.</summary>
        public SignalRRealtimePublisher(IHubContext<NotificationHub> hub, ILogger<SignalRRealtimePublisher> logger, IHttpContextAccessor http)
        { _hub = hub; _logger = logger; _http = http; }

        /// <summary>Sends a notification to the specified user's group.</summary>
        public Task PushNotificationAsync(Guid userId, NotificationDto n) =>
            SafeSend(NotificationHub.UserGroup(userId), "ReceiveNotification", n);

        /// <summary>Sends updated session counts to an event group, excluding the originating connection.</summary>
        public Task PushSessionCountsAsync(Guid eventId, SessionCountsDto c) =>
            SafeSend(NotificationHub.EventGroup(eventId), "SessionCountsChanged", c, excludeOrigin: true);

        /// <summary>Publishes a session's tab transition and optional count to an event group.</summary>
        public Task PushSessionsChangedAsync(Guid eventId, Guid sessionId, string? fromTab = null, string? toTab = null, int? sessionCount = null) =>
            SafeSend(NotificationHub.EventGroup(eventId), "SessionsChanged",
             new { eventId, sessionId, fromTab, toTab, sessionCount }, excludeOrigin: true);

        /// <summary>Publishes a user's notification state change to other connections.</summary>
        public Task PushNotificationsChangedAsync(Guid userId, Guid? id, bool isRead, int unreadCount) =>
            SafeSend(NotificationHub.UserGroup(userId), "NotificationsChanged", new { id, isRead, unreadCount }, excludeOrigin: true);

        /// <summary>Publishes a user's notification deletion to other connections.</summary>
        public Task PushNotificationsDeletedAsync(Guid userId, Guid? id, int unreadCount) =>
            SafeSend(NotificationHub.UserGroup(userId), "NotificationsDeleted", new { id, unreadCount }, excludeOrigin: true);

        /// <summary>Publishes a change to a user's agenda or favorites list.</summary>
        public Task PushMyListChangedAsync(Guid userId, string kind, Guid sessionId, bool added) =>
            SafeSend(NotificationHub.UserGroup(userId), "MyListChanged", new { kind, sessionId, added }, excludeOrigin: true);

        /// <summary>Publishes a speaker's session tab changes to that user's group.</summary>
        public Task PushSpeakerSessionsChangedAsync(Guid speakerUserId, string? fromTab, string? toTab) =>
            SafeSend(NotificationHub.UserGroup(speakerUserId), "SpeakerSessionsChanged", new { fromTab, toTab });

        /// <summary>Sends a SignalR message and logs failures without interrupting the caller.</summary>
        private async Task SafeSend(string group, string method, object payload, bool excludeOrigin = false)
        {
            try
            {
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
