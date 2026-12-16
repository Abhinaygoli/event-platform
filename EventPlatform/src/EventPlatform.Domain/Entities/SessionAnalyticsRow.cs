using System;
using System.Collections.Generic;
using System.Linq;
using System.Text;
using System.Threading.Tasks;

namespace EventPlatform.Domain.Entities
{
    /// <summary>
    /// Read-only row from the vw_session_analytics PostgreSQL view.
    /// Keyless: no table, no migrations for it, never saved through EF.
    /// </summary>
    public class SessionAnalyticsRow
    {
        public Guid SessionId { get; set; }
        public Guid EventId { get; set; }
        public string EventTitle { get; set; } = string.Empty;
        public string SessionTitle { get; set; } = string.Empty;
        public DateTime StartTime { get; set; }
        public string? Room { get; set; }
        public int MaxCapacity { get; set; }
        public int AgendaCount { get; set; }
        public int FavoriteCount { get; set; }

        /// <summary>AgendaCount / MaxCapacity as a percentage, 1 decimal. Can exceed 100 if capacity was lowered later.</summary>
        public decimal FillRate { get; set; }
    }
}
