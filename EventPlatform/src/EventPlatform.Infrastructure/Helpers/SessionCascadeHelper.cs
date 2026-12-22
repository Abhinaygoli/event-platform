using EventPlatform.Domain.Entities;
using System;
using System.Collections.Generic;
using System.Linq;
using System.Text;
using System.Threading.Tasks;

namespace EventPlatform.Infrastructure.Helpers
{
    /// <summary>
    /// Applies a session's soft delete consistently to its agenda items and favorites.
    /// </summary>
    public static class SessionCascadeHelper
    {
        /// <summary>Soft-deletes the session and its associated agenda items and favorites.</summary>
        public static void MarkSessionDeleted(Domain.Entities.Session session)
        {
            session.IsDeleted = true;
            session.LastModified = DateTime.UtcNow;

            foreach (var agendaItem in session.AgendaItems)
            {
                agendaItem.IsDeleted = true;
                agendaItem.LastModified = DateTime.UtcNow;
            }

            foreach (var favorite in session.Favorites)
            {
                favorite.IsDeleted = true;
                favorite.LastModified = DateTime.UtcNow;
            }
        }
    }
}
