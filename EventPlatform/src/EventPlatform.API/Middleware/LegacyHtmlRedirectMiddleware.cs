namespace EventPlatform.API.Middleware
{
    /// <summary>
    /// Redirects known legacy HTML URLs to their clean routes before static files are served.
    /// Uses temporary redirects in development and permanent redirects otherwise.
    /// </summary>
    public sealed class LegacyHtmlRedirectMiddleware
    {
        private readonly RequestDelegate _next;
        private readonly bool _permanent;

        /// <summary>Configures the next middleware and redirect permanence for the current environment.</summary>
        public LegacyHtmlRedirectMiddleware(RequestDelegate next, IWebHostEnvironment env)
        {
            _next = next;
            _permanent = !env.IsDevelopment();
        }

        /// <summary>Redirects matching legacy page requests or forwards the request.</summary>
        public Task InvokeAsync(HttpContext ctx)
        {
            var isPageRequest = HttpMethods.IsGet(ctx.Request.Method) || HttpMethods.IsHead(ctx.Request.Method);

            if (isPageRequest && string.Equals(ctx.Request.Path.Value, "/event-detail.html", StringComparison.OrdinalIgnoreCase))
            {
                var id = ctx.Request.Query["id"].ToString();
                var dest = string.IsNullOrWhiteSpace(id) ? "/events" : $"/events/{Uri.EscapeDataString(id)}";
                ctx.Response.Redirect(dest, _permanent);
                return Task.CompletedTask;
            }

            if (isPageRequest &&
                ClientRoutes.Legacy.TryGetValue(ctx.Request.Path.Value ?? string.Empty, out var target))
            {
                ctx.Response.Redirect(target + ctx.Request.QueryString, _permanent);
                return Task.CompletedTask;
            }

            return _next(ctx);
        }
    }
}
