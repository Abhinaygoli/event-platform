namespace EventPlatform.Application.CustomExceptions
{
    public class SessionDateConflictException : Exception
    {
        public IReadOnlyList<ConflictingSessionInfo> ConflictingSessions { get; }

        public SessionDateConflictException(IReadOnlyList<ConflictingSessionInfo> sessions)
            : base("One or more sessions fall outside the new event dates.")
        {
            ConflictingSessions = sessions;
        }
    }

    public record ConflictingSessionInfo(Guid Id, string Title, DateTime StartTime, DateTime EndTime);
}
