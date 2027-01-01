using EventPlatform.Domain.Enums;

namespace EventPlatform.Domain.Entities
{
    public class UserActivity
    {
        public Guid Id { get; set; } = Guid.NewGuid();
        public Guid UserId { get; set; }
        public UserActivityType Type { get; set; }
        public DateTime OccurredAtUtc { get; set; } = DateTime.UtcNow;

        public User User { get; set; } = null!;
    }
}