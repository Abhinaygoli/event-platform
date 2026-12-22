using System;
using System.Collections.Generic;
using System.Linq;
using System.Text;
using System.Threading.Tasks;

namespace EventPlatform.Application.Constants
{
    public static class NotificationTypes
    {
        public const string SessionLive = "SessionLive";
        public const string SessionCancelled = "SessionCancelled";
        public const string SessionUpdated = "SessionUpdated";
        public const string SessionAdded = "SessionAdded";
        public const string EventUpdated = "EventUpdated";
        public const string EventCancelled = "EventCancelled";
        public const string SessionReminder = "SessionReminder";
        public const string Announcement = "Announcement";
        public const string SpeakerAssigned = "SpeakerAssigned";
        public const string SpeakerMilestone = "SpeakerMilestone";
        public const string Welcome = "Welcome";
    }
}
