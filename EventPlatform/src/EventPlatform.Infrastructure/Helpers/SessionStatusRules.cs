using EventPlatform.Domain.Enums;
using System;
using System.Collections.Generic;
using System.Linq;
using System.Text;
using System.Threading.Tasks;

namespace EventPlatform.Infrastructure.Helpers
{
    public static class SessionStatusRules
    {
        /// <summary>Returns the time-derived status while preserving an explicit cancellation.</summary>
        public static SessionStatus Compute(SessionStatus stored, DateTime startTime, DateTime endTime)
        {
            if (stored == SessionStatus.Cancelled) return SessionStatus.Cancelled;

            var now = DateTime.UtcNow;
            if (now < startTime) return SessionStatus.Upcoming;
            if (now <= endTime) return SessionStatus.Live;
            return SessionStatus.Completed;
        }
    }
}
