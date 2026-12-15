using EventPlatform.API.Extensions;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.SignalR;
using Microsoft.EntityFrameworkCore;
using System.Text.RegularExpressions;

namespace EventPlatform.API.Hubs
{
    [Authorize]
    public class NotificationHub : Hub
    {
        public static string UserGroup(Guid userId) => $"user-{userId}";
        public static string EventGroup(Guid eventId) => $"event-{eventId}";

        public override async Task OnConnectedAsync()
        {
            await Groups.AddToGroupAsync(Context.ConnectionId, UserGroup(Context.User!.GetUserId()));
            await base.OnConnectedAsync();
        }

        // Used only for live session counts on the event detail page
        public Task JoinEvent(Guid eventId) => Groups.AddToGroupAsync(Context.ConnectionId, EventGroup(eventId));
        public Task LeaveEvent(Guid eventId) => Groups.RemoveFromGroupAsync(Context.ConnectionId, EventGroup(eventId));
    }
}
