namespace EventPlatform.API.Middleware
{
    /// <summary>
    /// Single source of truth for clean URLs on the server.
    /// Add a page here once and Program.cs + the legacy redirect pick it up.
    /// </summary>
    public static class ClientRoutes
    {
        /// <summary>Public pages: clean URL -> html file inside wwwroot.</summary>
        public static readonly IReadOnlyDictionary<string, string> Pages =
            new Dictionary<string, string>(StringComparer.OrdinalIgnoreCase)
            {
                ["/"] = "index.html",
                ["/login"] = "login.html",
                ["/register"] = "register.html",
                ["/events"] = "events.html",
                ["/speakers"] = "speakers.html",
                ["/events/{id}"] = "event-detail.html",
                ["/sessions/{id:guid}"] = "session-detail.html",
                ["/speakers/{id:guid}"] = "speaker-detail.html",
                ["/privacy"] = "privacy.html",
                ["/terms"] = "terms.html"
            };

        /// <summary>
        /// Role dashboards: /{prefix} and /{prefix}/anything -> same html file.
        /// The client router (router.js) decides which section to show.
        /// </summary>
        public static readonly IReadOnlyDictionary<string, string> Dashboards =
            new Dictionary<string, string>(StringComparer.OrdinalIgnoreCase)
            {
                ["speaker"] = "dashboard-speaker.html",
                ["attendee"] = "dashboard-attendee.html",
                ["admin"] = "dashboard-admin.html",
            };

        /// <summary>Old *.html URL -> clean URL (301). Keeps old bookmarks/links alive.</summary>
        public static readonly IReadOnlyDictionary<string, string> Legacy =
            new Dictionary<string, string>(StringComparer.OrdinalIgnoreCase)
            {
                ["/index.html"] = "/",
                ["/login.html"] = "/login",
                ["/register.html"] = "/register",
                ["/privacy.html"] = "/privacy",
                ["/terms.html"] = "/terms",
                ["/events.html"] = "/events",
                ["/speakers.html"] = "/speakers",
                ["/dashboard-speaker.html"] = "/speaker/profile",
                ["/dashboard-attendee.html"] = "/attendee/agenda",
                ["/dashboard-admin.html"] = "/admin/events",
            };
    }
}
