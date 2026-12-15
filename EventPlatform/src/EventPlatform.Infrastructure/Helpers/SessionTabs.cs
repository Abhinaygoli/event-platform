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
        // the tab a session currently appears under on the event page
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
