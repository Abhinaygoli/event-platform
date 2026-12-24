using System;
using System.Collections.Generic;
using System.Linq;
using System.Text;
using System.Threading.Tasks;

namespace EventPlatform.Application.Interfaces
{
    /// <summary>
    /// Decides when the session lifecycle job may touch the database. Outside the configured session
    /// hours it stays idle (so the database can scale to zero), except around the reminder, start and
    /// end of sessions that were scheduled outside those hours.
    /// </summary>
    public interface ILifecycleSchedule
    {
        /// <summary>True when the job should do its database work at this moment.</summary>
        bool IsActive(DateTime utcNow);

        /// <summary>Call after a session is created or rescheduled. Does nothing for sessions inside the normal window.</summary>
        void Register(DateTime startUtc, DateTime endUtc);

        /// <summary>Registers sessions that were scheduled before this process started (it runs once at startup).</summary>
        Task LoadUpcomingAsync(CancellationToken ct);
    }
}
