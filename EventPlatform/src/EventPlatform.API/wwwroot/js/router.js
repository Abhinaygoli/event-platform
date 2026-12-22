/*!
 * router.js — clean-URL router for EventPlatform (no dependencies)
 *
 * Pages stay separate HTML files; the server maps clean paths to them (Program.cs).
 * This file handles everything the browser needs:
 *   - build()      build a URL, omitting defaults/empty values
 *   - read()       read + validate state from the URL, with fallbacks
 *   - mount()      sections + query state for one page; restores everything on load / refresh / back / forward
 *   - guard()      auth + role protection with ?returnUrl=
 *   - helpers      loginUrl, safeReturnUrl, dashboardFor, renderNavAuth, debounce
 *
 * Depends (lazily, at call time) on your existing globals:
 *   Auth.isLoggedIn(), Auth.getRole(), requireAuthWithRefresh()
 */
(function (global) {
    'use strict';

    /* ------------------------------------------------------------------ config */

    const PUBLIC = {
        home: '/', login: '/login', register: '/register', events: '/events', speakers: '/speakers', privacy: '/privacy', terms: '/terms'
    };

    // role -> base path + default section (keep in sync with ClientRoutes.cs)
    const DASHBOARDS = {
        Speaker: { base: '/speaker', default: 'profile' },
        Attendee: { base: '/attendee', default: 'agenda' },   // adjust
        Admin: { base: '/admin', default: 'events' },
    };

    /* ----------------------------------------------------------------- helpers */

    // Normalize a possibly null value for case-insensitive route comparisons.
    const lc = s => String(s == null ? '' : s).toLowerCase();
    // Remove trailing slashes while preserving the root path.
    const trimSlash = s => s.replace(/\/+$/, '');

    // Extract each query key's default value from a section schema.
    function defaultsOf(schema) {
        const out = {};
        for (const [k, d] of Object.entries(schema || {})) out[k] = d.default;
        return out;
    }

    /** build('/speaker/sessions', {tab:'past', page:1}, {tab:'live', page:1}) -> '/speaker/sessions?tab=past' */
    // Build a canonical route URL, omitting empty and default query values.
    function build(path, params, defaults) {
        params = params || {}; defaults = defaults || {};
        const qs = new URLSearchParams();
        for (const [k, v] of Object.entries(params)) {
            if (v === undefined || v === null || v === '') continue;
            if (String(v) === String(defaults[k])) continue;
            qs.set(k, v);
        }
        const s = qs.toString();
        return s ? path + '?' + s : path;
    }

    /**
     * Schema: { key: { type?: 'int'|'string', allowed?: [...], default, min?, max? } }
     * Invalid / missing values fall back to the default.
     */
    // Read query state according to the schema and sanitize invalid values.
    function read(schema, search) {
        const p = new URLSearchParams(search === undefined ? location.search : search);
        const state = {};
        for (const [key, def] of Object.entries(schema || {})) {
            const raw = p.get(key);
            let val = def.default;
            if (raw !== null) {
                if (def.type === 'int') {
                    if (/^\d{1,9}$/.test(raw)) {
                        const n = parseInt(raw, 10);
                        if (n >= (def.min != null ? def.min : 1) && n <= (def.max != null ? def.max : Number.MAX_SAFE_INTEGER)) val = n;
                    }
                } else if (def.allowed) {
                    const r = lc(raw.trim());
                    if (def.allowed.indexOf(r) !== -1) val = r;
                } else {
                    val = raw.trim().slice(0, def.max != null ? def.max : 100);
                }
            }
            state[key] = val;
        }
        return state;
    }

    /** pushState / replaceState only when the URL really changes. Returns true if it changed. */
    // Update browser history only when the destination differs from the current URL.
    function go(url, opts) {
        const replace = !!(opts && opts.replace);
        if (url === location.pathname + location.search) return false;
        history[replace ? 'replaceState' : 'pushState'](null, '', url);
        return true;
    }

    // Delay repeated calls while retaining their latest arguments and receiver.
    function debounce(fn, ms) {
        let t;
        return function () {
            const args = arguments, ctx = this;
            clearTimeout(t);
            t = setTimeout(function () { fn.apply(ctx, args); }, ms || 350);
        };
    }

    /* ------------------------------------------------------- auth / returnUrl */

    /** Accepts only same-origin relative paths (blocks open redirects: //evil.com, /\evil.com, https://...). */
    // Validate a return destination and reject external or authentication routes.
    function safeReturnUrl(raw) {
        if (raw === undefined) raw = new URLSearchParams(location.search).get('returnUrl');
        if (!raw || raw[0] !== '/' || raw[1] === '/' || raw[1] === '\\' || raw.indexOf('\\') !== -1) return null;
        try {
            const u = new URL(raw, location.origin);
            if (u.origin !== location.origin) return null;
            if (/^\/(login|register)(\/|$)/i.test(u.pathname)) return null;
            return u.pathname + u.search + u.hash;
        } catch (e) { return null; }
    }

    /** '/login?returnUrl=%2Fspeaker%2Fsessions%3Ftab%3Dpast' (or plain '/login' when there is nothing to return to). */
    // Build the login URL with a validated destination when one is available.
    function loginUrl(returnTo) {
        const target = safeReturnUrl(returnTo === undefined ? location.pathname + location.search : returnTo);
        return target && target !== '/' ? PUBLIC.login + '?returnUrl=' + encodeURIComponent(target) : PUBLIC.login;
    }

    // Resolve a user's role to its dashboard landing route.
    function dashboardFor(role) {
        const d = DASHBOARDS[role];
        return d ? d.base + '/' + d.default : PUBLIC.login;
    }

    /**
     * await Router.guard({ roles: ['Speaker'] })   // protected page
     * await Router.guard({ guestOnly: true })      // login / register
     * Returns true when the page may continue loading; otherwise it has already redirected.
     */
    // Enforce guest-only or role-based access and redirect when access is not allowed.
    async function guard(opts) {
        opts = opts || {};
        if (opts.guestOnly) {
            if (!Auth.isLoggedIn()) return true;

            // a token in localStorage is not proof of a session: check expiry, then try a silent refresh (HttpOnly cookie)
            let valid = !isTokenExpired();
            if (!valid) {
                try { await tryRefreshToken(); valid = true; } catch (e) { /* refresh failed */ }
            }
            if (!valid) { Auth.clearLocal(); return true; }      // stale session -> show the login / register form

            location.replace(safeReturnUrl() || dashboardFor(Auth.getRole()));
            return false;
        }
        if (opts.roles) {
            const ok = await requireAuthWithRefresh();
            if (!ok) { location.replace(loginUrl()); return false; }
            if (opts.roles.indexOf(Auth.getRole()) === -1) {
                location.replace(dashboardFor(Auth.getRole()));
                return false;
            }
        }
        return true;
    }

    /** Fills <span id="nav-auth-area"> on public pages. */
    // Render sign-in or dashboard/logout links in the public navigation area.
    function renderNavAuth(id) {
        const el = document.getElementById(id || 'nav-auth-area');
        if (!el) return;
        el.innerHTML = Auth.isLoggedIn()
            ? '<a href="' + dashboardFor(Auth.getRole()) + '" class="nav-link">Dashboard</a>' +
            '<button class="nav-cta" onclick="Auth.logout()">Logout</button>'
            : '<a href="' + loginUrl() + '" class="nav-cta">Sign In</a>';
    }

    /* ------------------------------------------------------------------- mount */

    /**
     * Router.mount({
     *   base: '/speaker',                 // path prefix of this page
     *   defaultSection: 'profile',        // '' for flat pages such as /events
     *   onSection(name, state) {},        // optional: toggle visible section
     *   sections: {
     *     profile:  { schema: {},             render: async (state, ctx) => {} },
     *     sessions: { schema: {tab:{...}},    render: async (state, ctx) => {} },
     *   }
     * })
     * -> { apply, navigate, update, state, section, urlFor }
     *
     * apply()    : read the URL -> fix it if invalid -> render.  Call once on load; it also runs on back/forward.
     * navigate() : go to another section.           navigate('sessions', {tab:'past'})
     * update()   : change state of current section.  update({tab:'past', page:1}) / update({q}, {replace:true})
     * ctx.isStale() lets a render function ignore results that arrived after a newer navigation.
     */
    // Mount URL-driven sections and expose navigation/state operations for a page.
    function mount(cfg) {
        const base = trimSlash(lc(cfg.base));
        const sections = cfg.sections;
        const names = Object.keys(sections);
        const fallback = cfg.defaultSection != null ? cfg.defaultSection : names[0];
        let seq = 0;
        let current = { name: fallback, state: {} };

        // Build the path for a section.
        const pathFor = name => base + (name ? '/' + name : '');
        // Combine a section path with its validated, non-default query state.
        const urlFor = (name, state) => build(pathFor(name), state || {}, defaultsOf(sections[name].schema));

        // Resolve the current URL's first path segment to a section name.
        function sectionFromPath() {
            const rest = lc(location.pathname).slice(base.length).split('/').filter(Boolean);
            return rest[0] || '';
        }

        // Mark links within this page that point at the active section.
        function markActiveLinks(name) {
            const target = pathFor(name);
            document.querySelectorAll('a[data-link]').forEach(function (a) {
                const p = trimSlash(lc(new URL(a.href, location.origin).pathname));
                a.classList.toggle('active', p === target);
            });
        }

        // Read and canonicalize URL state, update the active section, then render it.
        async function apply() {
            const ticket = ++seq;

            let name = sectionFromPath();
            if (names.indexOf(name) === -1) {                     // /speaker  or  /speaker/garbage
                name = fallback;
                go(urlFor(name), { replace: true });
            }

            const sec = sections[name];
            const state = read(sec.schema);
            go(urlFor(name, state), { replace: true });           // canonical URL: bad values fixed, defaults/unknown params dropped

            current = { name: name, state: state };
            markActiveLinks(name);
            if (cfg.onSection) cfg.onSection(name, state);

            try {
                await sec.render(state, { name: name, isStale: function () { return ticket !== seq; } });
            } catch (err) {
                console.error('[router] render failed for "' + name + '"', err);
                if (cfg.onError) cfg.onError(err, name);
            }
        }

        // Navigate to another section and render its URL-derived state.
        function navigate(name, state) {
            go(urlFor(name, state));
            return apply();
        }

        // Merge a state patch into the current section's URL state and rerender.
        function update(patch, opts) {
            const next = Object.assign({}, read(sections[current.name].schema), patch);   // the URL is the source of truth
            go(urlFor(current.name, next), opts);
            return apply();
        }

        // <a data-link href="/speaker/sessions"> inside this page -> no full reload, real href still works in a new tab
        // Intercept eligible same-page links while preserving normal browser navigation otherwise.
        document.addEventListener('click', function (e) {
            const a = e.target.closest && e.target.closest('a[data-link]');
            if (!a || e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
            const u = new URL(a.href, location.origin);
            const p = lc(u.pathname);
            if (u.origin !== location.origin || !(p === base || p.indexOf(base + '/') === 0)) return;   // other page: normal navigation
            e.preventDefault();
            go(u.pathname + u.search);
            apply();
        });

        window.addEventListener('popstate', apply);             // back / forward

        return {
            apply: apply,
            navigate: navigate,
            update: update,
            urlFor: urlFor,
            // Return a copy of the active section's state.
            state: function () { return Object.assign({}, current.state); },
            // Return the active section name.
            section: function () { return current.name; },
        };
    }

    global.Router = {
        PUBLIC: PUBLIC, DASHBOARDS: DASHBOARDS,
        build: build, read: read, defaults: defaultsOf, go: go, debounce: debounce,
        safeReturnUrl: safeReturnUrl, loginUrl: loginUrl, dashboardFor: dashboardFor,
        guard: guard, renderNavAuth: renderNavAuth, mount: mount,
    };
})(window);