using EventPlatform.Application.DTOs.Analytics;
using System;
using System.Collections.Generic;
using System.Linq;
using System.Text;
using System.Threading.Tasks;

namespace EventPlatform.Application.Interfaces
{
    public interface IAnalyticsService
    {
        /// <summary>Gets event analytics and registration trends for the requested period.</summary>
        /// <param name="eventId">Optional. Null = all events.</param>
        /// <param name="days">Trend window in days. Clamped to 7..90.</param>
        /// <param name="tzOffsetMinutes">
        /// The client's offset from UTC in minutes (IST = +330). Only used to decide
        /// which calendar day a registration belongs to. 0 = UTC.
        /// </param>
        Task<AnalyticsOverviewDto> GetOverviewAsync(
            Guid? eventId,
            int days,
            int tzOffsetMinutes = 0,
            CancellationToken ct = default);
    }
}
