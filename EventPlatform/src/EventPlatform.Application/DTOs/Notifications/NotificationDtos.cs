using System;
using System.Collections.Generic;
using System.Linq;
using System.Text;
using System.Threading.Tasks;

namespace EventPlatform.Application.DTOs.Notifications
{
    public record NotificationDto(Guid Id, string Type, string Message, Guid? EventId, Guid? SessionId, bool IsRead, DateTime CreatedAt);

    // null = "unchanged", so a favorite toggle doesn't need an agenda count query
    public record SessionCountsDto(Guid SessionId, int? AgendaCount, int? FavoriteCount);

    public record NotificationPageDto(List<NotificationDto> Items, bool HasMore);

    public record AnnouncementDto(string Message);
}
