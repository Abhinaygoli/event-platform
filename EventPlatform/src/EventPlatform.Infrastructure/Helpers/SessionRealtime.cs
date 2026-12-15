using EventPlatform.Application.DTOs.Notifications;
using EventPlatform.Application.Interfaces;
using EventPlatform.Infrastructure.Data;
using Microsoft.EntityFrameworkCore;
using System;
using System.Collections.Generic;
using System.Linq;
using System.Text;
using System.Threading.Tasks;

namespace EventPlatform.Infrastructure.Helpers
{
    public static class SessionRealtime
    {
        // Best-effort: a live-count push must never fail the user's agenda/favorite action
        public static async Task PushCountsAsync(AppDbContext db, IRealtimePublisher realtime,
            Guid sessionId, int? agendaCount, int? favoriteCount)
        {
            try
            {
                var eventId = await db.Sessions.Where(s => s.Id == sessionId)
                    .Select(s => s.EventId).FirstOrDefaultAsync();
                if (eventId != Guid.Empty)
                    await realtime.PushSessionCountsAsync(eventId, new SessionCountsDto(sessionId, agendaCount, favoriteCount));
            }
            catch { /* ignore: counts re-sync on the next page load */ }
        }
    }
}
