using EventPlatform.Domain.Enums;
using EventPlatform.Infrastructure.Data;
using Microsoft.EntityFrameworkCore;
using System;
using System.Collections.Generic;
using System.Linq;
using System.Text;
using System.Threading.Tasks;

namespace EventPlatform.Infrastructure.Helpers
{
    public static class SessionAccess
    {
        /// <summary>Ensures the user is registered for the event and the session is still available.</summary>
        public static async Task EnsureCanSaveSessionAsync(this AppDbContext db, Guid sessionId, Guid userId)
        {
            var session = await db.Sessions.AsNoTracking()
                .Where(s => s.Id == sessionId)
                .Select(s => new { s.EventId, s.Status, s.EndTime })
                .FirstOrDefaultAsync()
                ?? throw new KeyNotFoundException("Session not found.");

            var registered = await db.Registrations
                .AnyAsync(r => r.UserId == userId && r.EventId == session.EventId);
            if (!registered)
                throw new InvalidOperationException("Register for this event to add its sessions.");

            if (session.Status == SessionStatus.Cancelled || session.EndTime < DateTime.UtcNow)
                throw new InvalidOperationException("This session is no longer available.");
        }
    }
}
