using System;
using System.Collections.Generic;
using System.Linq;
using System.Text;
using System.Threading.Tasks;

namespace EventPlatform.Domain.Enums
{
    public enum SessionStatus
    {
        Upcoming,
        Live,
        Completed,
        Cancelled
    }

    public enum EventStatus
    {
        Upcoming,
        Live,
        Completed
    }
}
