// =============================================================
// wwwroot/js/auth.js
// Handles: JWT storage, login, register, logout, role redirect
// Uses: fetch API (modern, no jQuery dependency needed)
// =============================================================

const API_BASE = '';  // empty = same origin (your Render URL)
// Role the current PAGE was loaded for — used to detect changes
// Set on every dashboard page's DOMContentLoaded after auth check
let _pageRole = null;
// ── Cross-tab state tracking ────────────────────────────────
//let _authStateChanged = false;  // flag: auth changed while tab was hidden
let _pageIdentity = null;        // who this tab was loaded as: { userId, role }
let _authChangeHandled = false;  // the page is about to reload or redirect: don't repeat
const AUTH_ENDPOINTS = ['/api/auth/login', '/api/auth/register', '/api/auth/refresh'];
// ── Token helpers ─────────────────────────────────────────────
const Auth = {
    setTokens(data) {
        // Only store access token and user info — NOT refresh token
        // Refresh token lives in HttpOnly cookie (server sets it)
        localStorage.setItem('ep_access_token', data.accessToken);
        //localStorage.setItem('ep_refresh_token', data.refreshToken);
        localStorage.setItem('ep_user_name', data.name);
        localStorage.setItem('ep_user_email', data.email);
        localStorage.setItem('ep_user_role', data.role);
        localStorage.setItem('ep_expires_at', data.expiresAt);
    },
    getToken() { return localStorage.getItem('ep_access_token'); },
    getRole() { return localStorage.getItem('ep_user_role'); },
    getName() { return localStorage.getItem('ep_user_name'); },
    getEmail() { return localStorage.getItem('ep_user_email'); },
    isLoggedIn() { return !!localStorage.getItem('ep_access_token'); },
    clearLocal() {
        ['ep_access_token', 'ep_user_name',
            'ep_user_email', 'ep_user_role', 'ep_expires_at'].forEach(k => localStorage.removeItem(k));
    },
    redirectByRole() {
        const role = Auth.getRole();
        location.replace(role ? Router.dashboardFor(role) : '/');
    },
    redirectAfterLogin() {
        location.replace(Router.safeReturnUrl() || Router.dashboardFor(Auth.getRole()));
    },
    requireAuth() {
        if (!Auth.isLoggedIn()) location.replace(Router.loginUrl());
    },
    async logout({ expired = false } = {}) {
        const dest = expired ? Router.loginUrl() : '/login';   // compute before clearing anything
        try {
            // Call server logout first — revokes refresh token in DB
            // and tells browser to delete the HttpOnly cookie
            await fetch(`${API_BASE}/api/auth/logout`, {
                method: 'POST',
                credentials: 'include', // sends the HttpOnly cookie so server can revoke it
                headers: { 'Content-Type': 'application/json' }
            });
        } catch {
            // Even if server call fails, clear local state and redirect
        } finally {
            Auth.clearLocal();
            location.replace(dest);
        }
    }
};

// ── 403 handler — role mismatch or permission denied ─────────
function handle403() {
    const currentRole = Auth.getRole();

    if (!currentRole || !Auth.isLoggedIn()) {
        // No valid session at all — send to login
        showToast('Your session has ended. Please log in again.', 'error');
        setTimeout(() => {
            Auth.logout({ expired: true });
        }, 1500);
        return;
    }

    if (_pageRole && _pageRole !== currentRole) {
        // Role changed in another tab — redirect to correct dashboard
        showToast(
            `Account changed to ${currentRole} in another tab. Redirecting…`,
            'warning'
        );
        setTimeout(() => Auth.redirectByRole(), 1800);
        return;
    }

    // Same role, just genuinely unauthorised for this action
    showToast('You do not have permission to perform this action.', 'error');
}

// ── Check if access token is expired ─────────────────────────
// Reads the expiry from localStorage and compares to now.
// Returns true if expired or missing.
function isTokenExpired() {
    const expiresAt = localStorage.getItem('ep_expires_at');
    if (!expiresAt) return true;
    // Add 10 second buffer — refresh before it actually expires
    return new Date(expiresAt) <= new Date(Date.now() + 10_000);
}

// ── Silent refresh on page load ───────────────────────────────
// Call this at the top of EVERY dashboard page before rendering.
// If access token is expired → silently calls /api/auth/refresh
// using the HttpOnly cookie → gets new access token → continues.
// If refresh also fails → user is not logged in → redirect to login.
async function requireAuthWithRefresh() {
    // Step 1: not logged in at all → go to login
    if (!Auth.isLoggedIn()) {
        location.replace(Router.loginUrl());
        return false;
    }

    // Step 2: token still valid → nothing to do
    if (!isTokenExpired()) {
        return true;
    }

    // Step 3: token expired → try silent refresh via HttpOnly cookie
    try {
        const res = await fetch('/api/auth/refresh', {
            method: 'POST',
            credentials: 'include', // sends HttpOnly cookie automatically
            headers: { 'Content-Type': 'application/json' }
        });

        if (!res.ok) throw new Error('Refresh failed');

        const data = await res.json();
        Auth.setTokens(data); // save new access token
        return true;          // continue loading dashboard

    } catch {
        // Refresh failed — session fully expired
        Auth.clearLocal();
        location.replace(Router.loginUrl());
        return false;
    }
}

// ── Refresh token interceptor ─────────────────────────────────
// Flag prevents multiple simultaneous refresh calls
let _isRefreshing = false;
let _refreshQueue = []; // queued requests waiting for new token

function _processQueue(error, token = null) {
    _refreshQueue.forEach(({ resolve, reject }) => {
        if (error) reject(error);
        else resolve(token);
    });
    _refreshQueue = [];
}

async function tryRefreshToken() {
    // No body needed — browser sends the HttpOnly cookie automatically
    // credentials: 'include' is required for cross-origin cookie sending
    const res = await fetch(`${API_BASE}/api/auth/refresh`, {
        method: 'POST',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json' }
        // No body — server reads cookie from Request.Cookies["ep_refresh_token"]
    });

    if (!res.ok) {
        throw new Error('Session expired. Please log in again.');
    }

    const data = await res.json();
    Auth.setTokens(data); // saves new access token + user info
    return data.accessToken;
}

// ── Core API fetch with 401 auto-refresh ──────────────────────
async function apiFetch(endpoint, options = {}) {
    const makeRequest = async (token) => {
        const headers = { 'Content-Type': 'application/json', ...options.headers };
        if (token) headers['Authorization'] = `Bearer ${token}`;
        // tells the server which realtime connection made this call, so it doesn't echo the update back
        if (typeof Realtime !== 'undefined') {
            const cid = Realtime.connectionId();
            if (cid) headers['X-Connection-Id'] = cid;
        }
        try {
            return await fetch(`${API_BASE}${endpoint}`, { ...options, headers, credentials: 'include' });
        } catch {
            // fetch only throws on network failure / CORS block
            throw new Error('Unable to reach the server. Check your connection and try again.');
        }
    };

    const hadToken = !!Auth.getToken();
    const isAuthCall = AUTH_ENDPOINTS.some(p => endpoint.startsWith(p));
    // First attempt with current access token
    let res = await makeRequest(Auth.getToken());

    // ── 403 Forbidden — role mismatch or permission denied ────
    if (res.status === 403) {
        handle403();
        throw new Error('403');  // stop execution in caller
    }

    // ── 401 interceptor ──────────────────────────────────────
    if (res.status === 401 && !isAuthCall) {
        // If already refreshing, queue this request until done
        if (_isRefreshing) {
            const newToken = await new Promise((resolve, reject) =>
                _refreshQueue.push({ resolve, reject }));
            const r = await makeRequest(newToken);
            if (!r.ok) throw await buildError(r);
            return r.json().catch(() => ({}));
        }

        _isRefreshing = true;
        let newToken;
        try {
            newToken = await tryRefreshToken();
            _processQueue(null, newToken); // unblock queued requests
        } catch (refreshErr) {
            _processQueue(refreshErr, null);
            if (hadToken) {
                // Had a session and it ended: tell the user
                showToast('Your session has expired. Please log in again.', 'error');
                setTimeout(() => Auth.logout({ expired: true }), 1500);
                throw refreshErr;
            }
            // Never had a session (or storage was cleared and the cookie is gone): quiet redirect
            Auth.logout({ expired: false });
            throw new Error('Please log in to continue.');

        } finally {
            _isRefreshing = false;
        }
        // Retry OUTSIDE the refresh try/catch so its errors are shown as they are
        const retryRes = await makeRequest(newToken);
        if (!retryRes.ok) throw await buildError(retryRes);
        return retryRes.json().catch(() => ({}));
    }
    // ── End 401 interceptor ───────────────────────────────────
    if (!res.ok) throw await buildError(res);
    const data = await res.json().catch(() => ({}));
    // if (!res.ok) {
    //     const msg = data.message || data.title || `Error ${res.status}`;
    //     const error = new Error(msg);
    //     error.status = res.status;
    //     error.body = data;
    //     throw error;
    // }
    return data;
}

// ── Toast notifications ───────────────────────────────────────
function showToast(message, type = 'success', options = {}) {
    let container = document.getElementById('toast-container');
    if (!container) {
        container = document.createElement('div');
        container.id = 'toast-container';
        document.body.appendChild(container);
    }
    const icons = { success: '✓', error: '✕', warning: '⚠', info: 'ℹ' };
    const toast = document.createElement('div');
    toast.className = `toast ${type}`;
    toast.innerHTML = `
    <span class="toast-icon">${icons[type] || icons.success}</span>
    <span>${message}</span>
    ${options.actionLabel ? `<span class="toast-action">${options.actionLabel}</span>` : ''}
    <span class="toast-close">×</span>`;

    const duration = options.duration || (options.actionLabel ? 6000 : 4000);

    let timeoutId = setTimeout(() => toast.remove(), duration);

    // Pause the countdown while the user is hovering/reading, resume on leave.
    let remaining = duration;
    let hoverStart = null;

    toast.addEventListener('mouseenter', () => {
        clearTimeout(timeoutId);
        hoverStart = Date.now();
    });

    toast.addEventListener('mouseleave', () => {
        remaining = Math.max(remaining - (Date.now() - hoverStart), 1000);
        timeoutId = setTimeout(() => toast.remove(), remaining);
    });

    toast.querySelector('.toast-close').addEventListener('click', () => {
        clearTimeout(timeoutId);
        toast.remove();
    });

    if (options.actionLabel && typeof options.onAction === 'function') {
        toast.querySelector('.toast-action').addEventListener('click', () => {
            clearTimeout(timeoutId);
            options.onAction();
            toast.remove();
        });
    }

    container.appendChild(toast);
}

// ── Password visibility toggle ────────────────────────────────
function togglePassword(btn) {
    const wrapper = btn.closest('.input-wrapper');
    const input = wrapper && wrapper.querySelector('input');
    if (!input) return;

    const show = input.type === 'password';
    input.type = show ? 'text' : 'password';

    btn.classList.toggle('is-visible', show);
    btn.setAttribute('aria-pressed', String(show));
    btn.setAttribute('aria-label', show ? 'Hide password' : 'Show password');
    btn.title = show ? 'Hide password' : 'Show password';
}
// function togglePassword(toggleEl) {
//     const input = toggleEl.previousElementSibling;
//     const isText = input.type === 'text';
//     input.type = isText ? 'password' : 'text';
//     toggleEl.textContent = isText ? '👁' : '🙈';
// }

// ── Register form handler ─────────────────────────────────────
async function handleRegister(e) {
    e.preventDefault();
    const btn = document.getElementById('register-btn');
    btn.classList.add('btn-loading');
    btn.disabled = true;

    const name = document.getElementById('name').value.trim();
    const email = document.getElementById('email').value.trim();
    const password = document.getElementById('password').value;
    const role = document.getElementById('role').value;

    // Basic validation
    clearErrors();
    let valid = true;
    if (!name) { showError('name-error', 'Name is required'); valid = false; }
    if (!email) { showError('email-error', 'Email is required'); valid = false; }
    if (password.length < 6) { showError('password-error', 'Password must be at least 6 characters'); valid = false; }
    if (!valid) { btn.classList.remove('btn-loading'); btn.disabled = false; return; }

    try {
        const data = await apiFetch('/api/auth/register', {
            method: 'POST',
            body: JSON.stringify({ name, email, password, role })
        });
        Auth.setTokens(data);
        showToast(`Welcome, ${data.name}! Redirecting...`);
        setTimeout(() => Auth.redirectByRole(), 1200);
    } catch (err) {
        showToast(err.message, 'error');
        btn.classList.remove('btn-loading');
        btn.disabled = false;
    }
}

// ── Login form handler ────────────────────────────────────────
async function handleLogin(e) {
    e.preventDefault();
    const btn = document.getElementById('login-btn');
    btn.classList.add('btn-loading');
    btn.disabled = true;

    const email = document.getElementById('email').value.trim();
    const password = document.getElementById('password').value;

    clearErrors();
    let valid = true;
    if (!email) { showError('email-error', 'Email is required'); valid = false; }
    if (!password) { showError('password-error', 'Password is required'); valid = false; }
    if (!valid) { btn.classList.remove('btn-loading'); btn.disabled = false; return; }

    try {
        const data = await apiFetch('/api/auth/login', {
            method: 'POST',
            body: JSON.stringify({ email, password })
        });
        Auth.setTokens(data);
        showToast(`Welcome back, ${data.name}!`);
        setTimeout(() => Auth.redirectAfterLogin(), 1200);
    } catch (err) {
        showToast(err.message, 'error');
        btn.classList.remove('btn-loading');
        btn.disabled = false;
    }
}

// Turns any failed response into one Error with a readable message
async function buildError(res) {
    const d = await res.json().catch(() => ({}));
    let msg = d.message || d.title;

    // ASP.NET validation errors: { errors: { Email: ["..."] } }
    if (d.errors) {
        msg = Object.values(d.errors).flat().join(' ');
    }
    if (!msg) {
        msg = ({
            400: 'The request was invalid.',
            404: 'The requested item was not found.',
            409: 'This record already exists.',
            429: 'Too many attempts. Please wait and try again.',
            500: 'Something went wrong on our side. Please try again.'
        })[res.status] || `Error ${res.status}`;
    }
    const err = new Error(msg);
    err.status = res.status;
    err.body = d;
    return err;
}

// ── Error helpers ─────────────────────────────────────────────
function showError(id, msg) {
    const el = document.getElementById(id);
    if (el) { el.textContent = msg; el.classList.add('show'); }
}
function clearErrors() {
    document.querySelectorAll('.form-error').forEach(el => {
        el.textContent = '';
        el.classList.remove('show');
    });
}

// ── Health check ──────────────────────────────────────────────
async function checkHealth() {
    const el = document.getElementById('health-status');
    if (!el) return;
    try {
        const data = await apiFetch('/health');
        el.textContent = data.status + ' · ' + new Date(data.timestamp).toLocaleTimeString();
        el.style.color = 'var(--success)';
    } catch {
        el.textContent = 'unavailable';
        el.style.color = 'var(--error)';
    }
}

// ── Cross-tab auth sync ───────────────────────────────────────
// Browser fires 'storage' event ONLY in OTHER tabs when
// localStorage is changed — the tab that wrote it does NOT
// receive this event. Perfect for detecting login/logout
// changes made in a different tab.
// We detect the change but DON'T show toast yet (tab is hidden).
// The visibilitychange listener will show the toast when user switches back.
// ── Who is signed in (read from the access token) ────────────
function getTokenUserId() {
    try {
        const t = localStorage.getItem('ep_access_token');
        if (!t) return '';
        const b64 = t.split('.')[1].replace(/-/g, '+').replace(/_/g, '/');
        const bytes = Uint8Array.from(atob(b64), c => c.charCodeAt(0));
        const p = JSON.parse(new TextDecoder().decode(bytes));
        return String(p.sub || p.nameid ||
            p['http://schemas.xmlsoap.org/ws/2005/05/identity/claims/nameidentifier'] || '');
    } catch { return ''; }
}

const readIdentity = () => ({ userId: getTokenUserId(), role: Auth.getRole() || '' });

// ── Cross-tab auth sync ───────────────────────────────────────
function checkAuthChange() {
    if (!_pageIdentity || _authChangeHandled) return;
    const now = readIdentity();

    // same user and role: probably just a refreshed token in another tab
    if (now.userId === _pageIdentity.userId && now.role === _pageIdentity.role) return;
    _authChangeHandled = true;

    // Pages with a pinned role (dashboards)
    if (_pageRole) {
        if (!Auth.isLoggedIn()) {
            showToast('You have been logged out in another tab.', 'warning');
            setTimeout(() => { Auth.clearLocal(); location.replace(Router.loginUrl()); }, 1500);
        } else if (now.role !== _pageRole) {
            showToast(`Account changed to ${now.role}. Redirecting to your dashboard…`, 'warning');
            setTimeout(() => Auth.redirectByRole(), 1800);
        } else {   // same role, different user
            showToast('You signed in as a different user in another tab. Reloading…', 'warning');
            setTimeout(() => location.reload(), 1500);
        }
        return;
    }

    // Public pages (events, event detail, speakers, ...): the UI depends on who is signed in.
    // These pages keep their state in the URL, so a reload comes back to the same view.
    showToast(now.userId ? 'Your account changed in another tab. Refreshing…'
        : 'You were signed out in another tab. Refreshing…', 'warning');
    setTimeout(() => location.reload(), 1500);
}

// The 'storage' event fires only in OTHER tabs. event.key is null when localStorage.clear() is used.
window.addEventListener('storage', (event) => {
    if (event.key !== null && !['ep_access_token', 'ep_user_role'].includes(event.key)) return;
    // Visible (for example two windows side by side): check now. Hidden: the visibilitychange below does it.
    if (document.visibilityState === 'visible') checkAuthChange();
});

// ── Visibility change — re-validate when tab becomes active ──
// When user switches back to this tab from another app or tab,
// verify the role hasn't changed while it was in background.
// THIS is where we show the toast — only when user can see it!
document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') checkAuthChange();
});

// Every page that loads auth.js remembers who it was loaded as
document.addEventListener('DOMContentLoaded', () => {
    if (!_pageIdentity) _pageIdentity = readIdentity();
});

// Dashboards call this AFTER requireAuthWithRefresh(), so it re-pins both role and identity
function initPageRole() {
    _pageRole = Auth.getRole();
    _pageIdentity = readIdentity();
}
// Auto-run health check if element exists
document.addEventListener('DOMContentLoaded', checkHealth);