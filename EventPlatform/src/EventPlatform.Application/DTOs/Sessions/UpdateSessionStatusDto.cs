using System;
using System.Collections.Generic;
using System.Linq;
using System.Text;
using System.Threading.Tasks;

namespace EventPlatform.Application.DTOs.Sessions
{
    public class UpdateSessionStatusDto
    {
        /// <summary>
        /// Admin can only set: Cancelled | Upcoming (to un-cancel a session).
        /// Live and Completed are computed automatically from session times.
        /// </summary>
        public string Status { get; set; } = string.Empty; // Upcoming|Live|Completed|Cancelled

        public Guid EventId { get; set; }
        /// <summary>
        /// Optional: When marking session as Upcoming, admin can provide updated dates.
        /// Both dates must be in the future.
        /// </summary>
        public DateTime? StartTime { get; set; }
        public DateTime? EndTime { get; set; }
    }
}
