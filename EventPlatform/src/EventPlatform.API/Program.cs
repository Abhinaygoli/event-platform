using EventPlatform.API.BackgroundJobs;
using EventPlatform.API.Hubs;
using EventPlatform.API.Middleware;
using EventPlatform.Application.Interfaces;
using EventPlatform.Infrastructure.Data;
using EventPlatform.Infrastructure.Services;
using Microsoft.AspNetCore.Authentication.JwtBearer;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;
using Microsoft.IdentityModel.Tokens;
using Microsoft.OpenApi.Models;
using Serilog;
using System.Text;

var builder = WebApplication.CreateBuilder(args);

builder.Host.UseSerilog((ctx, cfg) =>
    cfg.ReadFrom.Configuration(ctx.Configuration)
       .Enrich.FromLogContext()
       .WriteTo.Console());

builder.Services.AddDbContext<AppDbContext>(options =>
    options.UseNpgsql(builder.Configuration.GetConnectionString("Default")));

var jwtSettings = builder.Configuration.GetSection("JwtSettings");
var secretKey = jwtSettings["Secret"]!;

builder.Services.AddAuthentication(options =>
{
    options.DefaultAuthenticateScheme = JwtBearerDefaults.AuthenticationScheme;
    options.DefaultChallengeScheme = JwtBearerDefaults.AuthenticationScheme;
})
.AddJwtBearer(options =>
{
    options.TokenValidationParameters = new TokenValidationParameters
    {
        ValidateIssuer = true,
        ValidateAudience = true,
        ValidateLifetime = true,
        ValidateIssuerSigningKey = true,
        ValidIssuer = jwtSettings["Issuer"],
        ValidAudience = jwtSettings["Audience"],
        IssuerSigningKey = new SymmetricSecurityKey(
                                       Encoding.UTF8.GetBytes(secretKey)),
        ClockSkew = TimeSpan.Zero
    };
    options.Events = new JwtBearerEvents
    {
        // SignalR WebSocket requests carry the bearer token in the query string.
        OnMessageReceived = ctx =>
        {
            var token = ctx.Request.Query["access_token"];
            if (!string.IsNullOrEmpty(token) && ctx.HttpContext.Request.Path.StartsWithSegments("/hubs"))
                ctx.Token = token;
            return Task.CompletedTask;
        }
    };
});

builder.Services.AddAuthorization();
builder.Services.AddMemoryCache();
builder.Services.AddScoped<IAuthService, AuthService>();
builder.Services.AddScoped<IEventService, EventService>();
builder.Services.AddScoped<ISessionService, SessionService>();
builder.Services.AddScoped<ISpeakerService, SpeakerService>();
builder.Services.AddScoped<IAgendaService, AgendaService>();
builder.Services.AddScoped<IFavoriteService, FavoriteService>();
builder.Services.AddScoped<INotificationService, NotificationService>();
builder.Services.AddSingleton<IRealtimePublisher, SignalRRealtimePublisher>();
builder.Services.AddHostedService<SessionLifecycleService>();
builder.Services.AddScoped<IAnalyticsService, AnalyticsService>();
builder.Services.AddSingleton<ILifecycleSchedule, LifecycleSchedule>();
builder.Services.AddControllers();

builder.Services.AddEndpointsApiExplorer();
builder.Services.AddSwaggerGen(c =>
{
    c.SwaggerDoc("v1", new OpenApiInfo
    {
        Title = "Event Platform API",
        Version = "v1",
        Description = "Event Management & Conference Platform"
    });

    // Enables bearer-token authentication from Swagger UI
    c.AddSecurityDefinition("Bearer", new OpenApiSecurityScheme
    {
        Name = "Authorization",
        Type = SecuritySchemeType.ApiKey,
        Scheme = "Bearer",
        BearerFormat = "JWT",
        In = ParameterLocation.Header,
        Description = "Enter: Bearer {your JWT token}"
    });

    c.AddSecurityRequirement(new OpenApiSecurityRequirement
    {
        {
            new OpenApiSecurityScheme
            {
                Reference = new OpenApiReference
                {
                    Type = ReferenceType.SecurityScheme,
                    Id   = "Bearer"
                }
            },
            Array.Empty<string>()
        }
    });
});

builder.Services.AddCors(options =>
{
    options.AddPolicy("AllowAll", policy =>
        policy.WithOrigins(
                "http://localhost:5000",
                "http://localhost:7000",
                "https://localhost:5001",
                "https://localhost:7001",
                "https://localhost:7290",
                "https://event-platform-api-p117.onrender.com"
            )
        .AllowAnyMethod()
        .AllowAnyHeader()
        .AllowCredentials());
});

builder.Services.AddSignalR();

builder.Services.AddHttpContextAccessor();

var app = builder.Build();
app.UseHttpsRedirection();
using (var scope = app.Services.CreateScope())
{
    try
    {
        var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
        db.Database.Migrate();
        Log.Information("Database migrations applied successfully.");
    }
    catch (Exception ex)
    {
        Log.Error(ex, "Failed to apply database migrations.");
    }
}

app.UseMiddleware<ExceptionMiddleware>();
app.UseSerilogRequestLogging();

app.UseSwagger();
app.UseSwaggerUI(c =>
{
    c.SwaggerEndpoint("/swagger/v1/swagger.json", "Event Platform API v1");
    c.RoutePrefix = "swagger";
});

app.UseMiddleware<LegacyHtmlRedirectMiddleware>();

app.UseStaticFiles();
app.UseRouting();
app.UseCors("AllowAll");
app.UseAuthentication();
app.UseAuthorization();
app.MapControllers();
app.MapHub<NotificationHub>("/hubs/notifications");
app.MapGet("/health", () => Results.Ok(new
{
    status = "healthy",
    timestamp = DateTime.UtcNow,
    version = "1.0.0"
}));

// Map public clean URLs to their HTML pages.
foreach (var (url, file) in ClientRoutes.Pages)
{
    app.MapGet(url, (HttpContext ctx) => ServeHtml(ctx, file));
}

// Route dashboard paths to their shared shell; the client router handles subsections.
foreach (var (prefix, file) in ClientRoutes.Dashboards)
{
    app.MapGet($"/{prefix}", (HttpContext ctx) => ServeHtml(ctx, file));
    app.MapGet($"/{prefix}/{{**rest}}", (HttpContext ctx) => ServeHtml(ctx, file));
}

app.MapFallback((HttpContext ctx) =>
{
    var path = ctx.Request.Path.Value ?? string.Empty;
    var isApi = path.StartsWith("/api", StringComparison.OrdinalIgnoreCase);
    var isAsset = Path.HasExtension(path) && !path.EndsWith(".html", StringComparison.OrdinalIgnoreCase);

    // Return an empty 404 for API/assets and the branded 404 page for browser routes.
    if (isApi || isAsset)
    {
        ctx.Response.StatusCode = StatusCodes.Status404NotFound;
        return Task.CompletedTask;
    }

    return ServeHtml(ctx, "404.html", StatusCodes.Status404NotFound);
});

Log.Information("Event Platform API starting...");
app.Run();

/// <summary>Serves an HTML file from the web root with the requested status code.</summary>
static Task ServeHtml(HttpContext ctx, string file, int status = StatusCodes.Status200OK)
{
    var env = ctx.RequestServices.GetRequiredService<IWebHostEnvironment>();
    ctx.Response.StatusCode = status;
    ctx.Response.ContentType = "text/html; charset=utf-8";
    ctx.Response.Headers.CacheControl = "no-cache";
    return ctx.Response.SendFileAsync(Path.Combine(env.WebRootPath, file));
}