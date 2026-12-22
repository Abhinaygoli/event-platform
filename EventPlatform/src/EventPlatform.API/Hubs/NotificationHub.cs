using EventPlatform.API.Extensions;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.SignalR;

namespace EventPlatform.API.Hubs
{
    [Authorize]
    public class NotificationHub : Hub
    {
        /// <summary>Returns the SignalR group name for a user's notifications.</summary>
        public static string UserGroup(Guid userId) => $"user-{userId}";

        /// <summary>Returns the SignalR group name for an event's live updates.</summary>
        public static string EventGroup(Guid eventId) => $"event-{eventId}";

        /// <summary>Adds the authenticated connection to its personal notification group.</summary>
        public override async Task OnConnectedAsync()
        {
            await Groups.AddToGroupAsync(Context.ConnectionId, UserGroup(Context.User!.GetUserId()));
            await base.OnConnectedAsync();
        }

        /// <summary>Subscribes the connection to live updates for an event.</summary>
        public Task JoinEvent(Guid eventId) => Groups.AddToGroupAsync(Context.ConnectionId, EventGroup(eventId));

        /// <summary>Unsubscribes the connection from live updates for an event.</summary>
        public Task LeaveEvent(Guid eventId) => Groups.RemoveFromGroupAsync(Context.ConnectionId, EventGroup(eventId));
    }
}
