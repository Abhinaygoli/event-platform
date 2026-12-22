using EventPlatform.Domain.Enums;
using System;
using System.Collections.Generic;
using System.Linq;
using System.Text;
using System.Threading.Tasks;

namespace EventPlatform.Infrastructure.Helpers
{
    public static class SessionTabs
    {
        /// <summary>Maps a session's current status to its event-page tab key.</summary>
        public static string Of(SessionStatus stored, DateTime start, DateTime end) =>
            SessionStatusRules.Compute(stored, start, end) switch
            {
                SessionStatus.Live => "live",
                SessionStatus.Completed => "past",
                SessionStatus.Cancelled => "cancelled",
                _ => "upcoming"
            };
    }
}
