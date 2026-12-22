using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace EventPlatform.Infrastructure.Migrations
{
    /// <inheritdoc />
    public partial class AddSessionAnalyticsView : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.Sql(@"
                CREATE OR REPLACE VIEW vw_session_analytics AS
                SELECT
                    s.""Id""                AS ""SessionId"",
                    s.""EventId""           AS ""EventId"",
                    e.""Title""             AS ""EventTitle"",
                    s.""Title""             AS ""SessionTitle"",
                    s.""StartTime""         AS ""StartTime"",
                    s.""Room""              AS ""Room"",
                    s.""MaxCapacity""       AS ""MaxCapacity"",
                    COALESCE(a.cnt, 0)      AS ""AgendaCount"",
                    COALESCE(f.cnt, 0)      AS ""FavoriteCount"",
                    CASE
                        WHEN s.""MaxCapacity"" > 0
                        THEN ROUND(COALESCE(a.cnt, 0) * 100.0 / s.""MaxCapacity"", 1)
                        ELSE 0
                    END::numeric(7,1)       AS ""FillRate""
                FROM ""Sessions"" s
                JOIN ""Events"" e
                    ON e.""Id"" = s.""EventId"" AND e.""IsDeleted"" = FALSE
                LEFT JOIN (
                    SELECT ""SessionId"", COUNT(*)::int AS cnt
                    FROM ""AgendaItems""
                    WHERE ""IsDeleted"" = FALSE
                    GROUP BY ""SessionId""
                ) a ON a.""SessionId"" = s.""Id""
                LEFT JOIN (
                    SELECT ""SessionId"", COUNT(*)::int AS cnt
                    FROM ""Favorites""
                    WHERE ""IsDeleted"" = FALSE
                    GROUP BY ""SessionId""
                ) f ON f.""SessionId"" = s.""Id""
                WHERE s.""IsDeleted"" = FALSE;
            ");
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.Sql(@"DROP VIEW IF EXISTS vw_session_analytics;");
        }
    }
}
