// One connection per page, shared by the bell and the live counts.
const Realtime = (() => {
    let connection = null, starting = null, hadConnection = false;
    const handlers = {};
    const joinedEvents = new Set();
    // Return the active SignalR connection ID, or null before a connection exists.
    const connectionId = () => (connection && connection.connectionId) || null;


    // Read the current access token for SignalR authorization.
    const getToken = () => Auth.getToken() || '';
    // Register a listener for a named realtime event.
    const on = (name, fn) => (handlers[name] ||= []).push(fn);
    // Invoke registered listeners while isolating failures in individual handlers.
    const emit = (name, data) => (handlers[name] || []).forEach(fn => { try { fn(data); } catch (e) { console.error(e); } });

    // Rejoin event groups remembered before a disconnect.
    async function rejoin() {
        for (const id of joinedEvents) await connection.invoke('JoinEvent', id).catch(() => { });
    }

    // Retry a failed connection after refreshing authentication state.
    function scheduleRestart() {
        setTimeout(async () => {
            if (!getToken()) return;
            // any authorized call makes apiFetch refresh an expired token before we reconnect
            try { await apiFetch('/api/notifications/unread-count'); } catch { }
            start();
        }, 10000);
    }

    // Create the shared SignalR connection and wire its event handlers.
    function start() {
        if (!getToken()) return Promise.resolve();   // not logged in
        if (connection) return starting;

        const c = new signalR.HubConnectionBuilder()
            .withUrl(`${API_BASE}/hubs/notifications`, { accessTokenFactory: getToken })
            .withAutomaticReconnect([0, 2000, 5000, 10000, 30000])
            .build();
        connection = c;

        c.on('ReceiveNotification', n => emit('notification', n));
        c.on('SessionCountsChanged', d => emit('counts', d));
        c.on('SessionsChanged', d => emit('sessionsChanged', d));
        c.on('NotificationsChanged', d => emit('notificationsChanged', d));
        c.on('NotificationsDeleted', d => emit('notificationsDeleted', d));
        c.on('MyListChanged', d => emit('myListChanged', d));
        c.on('SpeakerSessionsChanged', d => emit('speakerSessionsChanged', d));
        c.onreconnected(async () => { await rejoin(); emit('resync'); });
        c.onclose(() => {
            if (connection !== c) return;              // closed on purpose via stop()
            connection = null; starting = null; scheduleRestart();
        });

        starting = c.start()
            .then(rejoin)
            .then(() => { if (hadConnection) emit('resync'); hadConnection = true; })
            .catch(err => {
                console.warn('SignalR connect failed', err);
                if (connection === c) { connection = null; starting = null; scheduleRestart(); }
            });
        return starting;
    }

    // Stop the connection and clear state when the user logs out.
    function stop() {                               // call from your logout
        const c = connection; connection = null; starting = null;
        joinedEvents.clear(); hadConnection = false;
        if (c) c.stop();
    }

    // Remember an event group and join it immediately when connected.
    async function joinEvent(id) {
        joinedEvents.add(id);
        if (connection?.state === signalR.HubConnectionState.Connected)
            await connection.invoke('JoinEvent', id).catch(() => { });
    }
    // Forget an event group and leave it when connected.
    async function leaveEvent(id) {
        joinedEvents.delete(id);
        if (connection?.state === signalR.HubConnectionState.Connected)
            await connection.invoke('LeaveEvent', id).catch(() => { });
    }

    return { start, stop, on, joinEvent, leaveEvent, connectionId };
})();