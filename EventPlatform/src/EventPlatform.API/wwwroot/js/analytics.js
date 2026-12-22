/* Admin dashboard — Analytics section (Chart.js).
 *
 * dashboard-admin.js calls AdminAnalytics.render({ event, range }) every time the
 * section is opened or a filter changes (same "reload with a spinner" rule as the
 * other sections). Chart.js is loaded from the CDN only when this section is first used.
 *
 * Uses: apiFetch (auth.js / common.js), escapeHtml (common.js)
 */
(function () {
    'use strict';

    const CHART_JS_URL = 'https://cdn.jsdelivr.net/npm/chart.js@4.4.7/dist/chart.umd.min.js';
    const GUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
    const RANGES = ['7', '30', '90'];
    const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
    const CHART_KEYS = ['registrations', 'fill-rates', 'favorites'];
    const SUMMARY_IDS = ['an-registrations', 'an-sessions', 'an-favorites', 'an-fill'];

    const charts = {};
    let chartJsPromise = null;
    let requestSeq = 0;           // ignores responses that a newer request has superseded

    // ── small helpers ───────────────────────────────────────────────────────────
    // Look up an analytics element by its DOM ID.
    function el(id) { return document.getElementById(id); }

    // Read a CSS custom property, falling back when it is unset.
    function cssVar(name, fallback) {
        const v = getComputedStyle(document.documentElement).getPropertyValue(name).trim();
        return v || fallback;
    }

    // "#6ee7f7" -> "rgba(110,231,247,0.15)"
    // Convert a six-digit hex color to RGBA while preserving unsupported formats.
    function withAlpha(color, alpha) {
        const m = /^#([0-9a-f]{6})$/i.exec(color);
        if (!m) return color;
        const n = parseInt(m[1], 16);
        return 'rgba(' + (n >> 16) + ',' + ((n >> 8) & 255) + ',' + (n & 255) + ',' + alpha + ')';
    }

    // Shorten a label to the requested length, marking truncation with an ellipsis.
    function shorten(text, max) {
        text = text || '';
        return text.length > max ? text.slice(0, max - 1) + '…' : text;
    }

    // "2026-12-16" -> "16 Dec". Plain string work on purpose: new Date("2026-12-16") is UTC midnight
    // and can show the previous day in some time zones.
    // Format an ISO date as a local-calendar day and month label.
    function fmtDay(iso) {
        const p = String(iso).split('-');
        return p.length === 3 ? Number(p[2]) + ' ' + MONTHS[Number(p[1]) - 1] : iso;
    }

    // Load Chart.js on demand and share the in-flight request between callers.
    function loadChartJs() {
        if (window.Chart) return Promise.resolve();
        if (!chartJsPromise) {
            // Create the script loader promise shared by concurrent analytics renders.
            chartJsPromise = new Promise(function (resolve, reject) {
                const s = document.createElement('script');
                s.src = CHART_JS_URL;
                // Resolve once the chart library is available.
                s.onload = resolve;
                // Remove a failed script and allow a later retry.
                s.onerror = function () {
                    s.remove();
                    chartJsPromise = null;      // allow a retry next time the section opens
                    reject(new Error('Could not load Chart.js'));
                };
                document.head.appendChild(s);
            });
        }
        return chartJsPromise;
    }

    // Apply the site's typography and colors to Chart.js defaults.
    function applyChartDefaults() {
        Chart.defaults.color = cssVar('--text-secondary', '#8892aa');
        Chart.defaults.borderColor = cssVar('--border', 'rgba(255,255,255,0.08)');
        Chart.defaults.font.family = getComputedStyle(document.body).fontFamily || 'Segoe UI, sans-serif';
    }

    // Build the shared tooltip color and spacing configuration.
    function tooltipTheme() {
        return {
            backgroundColor: cssVar('--bg-surface', '#0d1220'),
            borderColor: cssVar('--border', 'rgba(255,255,255,0.08)'),
            borderWidth: 1,
            titleColor: cssVar('--text-primary', '#f0f4ff'),
            bodyColor: cssVar('--text-secondary', '#8892aa'),
            padding: 10
        };
    }

    // ── chart / state plumbing ──────────────────────────────────────────────────
    // Destroy the chart instance associated with a chart key, if any.
    function destroyChart(key) {
        if (charts[key]) { charts[key].destroy(); delete charts[key]; }
    }

    // Replaces a chart with a message (spinner, empty text or error)
    function showState(key, html) {
        destroyChart(key);
        el('chart-' + key).style.display = 'none';
        const box = el('state-' + key);
        box.innerHTML = html;
        box.classList.remove('hidden');
    }

    // Escape message text before embedding it in analytics markup.
    function messageHtml(text, isError) {
        return '<div' + (isError ? ' style="color:var(--error)"' : '') + '>' + escapeHtml(text) + '</div>';
    }

    // Replace any chart currently using this canvas with a new one.
    function drawChart(key, config) {
        destroyChart(key);               // a canvas can only host one Chart.js instance at a time
        el('state-' + key).classList.add('hidden');
        const canvas = el('chart-' + key);
        canvas.style.display = 'block';
        charts[key] = new Chart(canvas, config);
    }

    // Show loading states for every chart and reset the summary placeholders.
    function showLoading() {
        CHART_KEYS.forEach(function (key) { showState(key, '<div class="loading-spinner"></div>'); });
        SUMMARY_IDS.forEach(function (id) { el(id).textContent = '—'; });
    }

    // ── filters + summary ───────────────────────────────────────────────────────
    // Populate the event filter and preserve its requested selection when possible.
    function fillEventSelect(events, selectedId) {
        const sel = el('analytics-event');
        sel.innerHTML = '<option value="">All events</option>' +
            (events || []).map(function (e) {
                return '<option value="' + e.id + '">' + escapeHtml(e.title) + '</option>';
            }).join('');
        sel.value = selectedId;
        if (sel.value !== selectedId) sel.value = '';
    }

    // Render the aggregate registration, session, favorite, and fill-rate metrics.
    function renderSummary(s, days) {
        el('an-registrations-label').textContent = 'Registrations (last ' + days + ' days)';
        el('an-registrations').textContent = s.totalRegistrations;
        el('an-sessions').textContent = s.totalSessions;
        el('an-favorites').textContent = s.totalFavorites;
        el('an-fill').textContent = s.averageFillRate + '%';
    }

    // ── the three charts ────────────────────────────────────────────────────────
    // Render daily registration totals as a line chart or an empty-state message.
    function drawTrend(points) {
        const total = points.reduce(function (sum, p) { return sum + p.count; }, 0);
        if (total === 0) return showState('registrations', messageHtml('No registrations in this period.'));

        const color = cssVar('--accent', '#6ee7f7');
        drawChart('registrations', {
            type: 'line',
            data: {
                labels: points.map(function (p) { return fmtDay(p.date); }),
                datasets: [{
                    label: 'Registrations',
                    data: points.map(function (p) { return p.count; }),
                    borderColor: color,
                    backgroundColor: withAlpha(color, 0.15),
                    fill: true,
                    tension: 0.3,
                    pointRadius: points.length > 31 ? 0 : 3,
                    pointHoverRadius: 5
                }]
            },
            options: {
                maintainAspectRatio: false,
                interaction: { mode: 'index', intersect: false },
                plugins: { legend: { display: false }, tooltip: tooltipTheme() },
                scales: {
                    x: { grid: { display: false }, ticks: { maxTicksLimit: 10, maxRotation: 0 } },
                    y: { beginAtZero: true, ticks: { precision: 0 } }
                }
            }
        });
    }

    // Render session fill rates and provide detailed session/event tooltips.
    function drawFillRates(items) {
        if (!items.length) return showState('fill-rates', messageHtml('No sessions yet.'));
        if (items.every(function (i) { return i.agendaCount === 0; })) {
            return showState('fill-rates', messageHtml('No agenda adds yet.'));
        }

        const color = cssVar('--accent-2', '#a78bfa');
        drawChart('fill-rates', {
            type: 'bar',
            data: {
                labels: items.map(function (i) { return shorten(i.sessionTitle, 28); }),
                datasets: [{
                    data: items.map(function (i) { return i.fillRate; }),
                    backgroundColor: withAlpha(color, 0.7),
                    borderColor: color,
                    borderWidth: 1,
                    borderRadius: 4
                }]
            },
            options: {
                indexAxis: 'y',
                maintainAspectRatio: false,
                plugins: {
                    legend: { display: false },
                    tooltip: Object.assign(tooltipTheme(), {
                        callbacks: {
                            // Show the full session title instead of its shortened axis label.
                            title: function (ctx) { return items[ctx[0].dataIndex].sessionTitle; },
                            // Include each session's fill rate and its agenda/capacity totals.
                            label: function (ctx) {
                                const i = items[ctx.dataIndex];
                                return i.fillRate + '%  (' + i.agendaCount + ' / ' + i.maxCapacity + ')';
                            },
                            // Identify the event that owns the session.
                            afterLabel: function (ctx) { return items[ctx.dataIndex].eventTitle; }
                        }
                    })
                },
                scales: {
                    // fill rate can pass 100% if capacity was lowered after people added the session
                    x: { beginAtZero: true, suggestedMax: 100, ticks: { callback: function (v) { return v + '%'; } } },
                    y: { grid: { display: false } }
                }
            }
        });
    }

    // Render popular sessions by favorite count with event-aware tooltips.
    function drawFavorites(items) {
        if (!items.length) return showState('favorites', messageHtml('No favorites yet.'));

        const color = cssVar('--accent-3', '#f472b6');
        drawChart('favorites', {
            type: 'bar',
            data: {
                labels: items.map(function (i) { return shorten(i.sessionTitle, 28); }),
                datasets: [{
                    data: items.map(function (i) { return i.favoriteCount; }),
                    backgroundColor: withAlpha(color, 0.7),
                    borderColor: color,
                    borderWidth: 1,
                    borderRadius: 4
                }]
            },
            options: {
                indexAxis: 'y',
                maintainAspectRatio: false,
                plugins: {
                    legend: { display: false },
                    tooltip: Object.assign(tooltipTheme(), {
                        callbacks: {
                            // Show the full session title instead of its shortened axis label.
                            title: function (ctx) { return items[ctx[0].dataIndex].sessionTitle; },
                            // Format the bar value as a favorite count.
                            label: function (ctx) { return ctx.parsed.x + ' favorites'; },
                            // Identify the event that owns the session.
                            afterLabel: function (ctx) { return items[ctx.dataIndex].eventTitle; }
                        }
                    })
                },
                scales: {
                    x: { beginAtZero: true, ticks: { precision: 0 } },
                    y: { grid: { display: false } }
                }
            }
        });
    }

    // ── entry point ─────────────────────────────────────────────────────────────
    // Load analytics data and Chart.js, ignoring results superseded by newer filters.
    async function render(state) {
        const seq = ++requestSeq;
        const days = RANGES.indexOf(state.range) >= 0 ? state.range : '30';
        const eventId = GUID_RE.test(state.event || '') ? state.event.toLowerCase() : '';

        el('analytics-range').value = days;
        showLoading();

        try {
            // client offset from UTC in minutes (IST = 330). getTimezoneOffset() has the opposite sign.
            const tzOffsetMinutes = -new Date().getTimezoneOffset();
            const qs = new URLSearchParams({ days: days, tzOffsetMinutes: String(tzOffsetMinutes) });
            if (eventId) qs.set('eventId', eventId);

            // Chart.js and the data load in parallel
            const results = await Promise.all([
                apiFetch('/api/admin/analytics?' + qs.toString()),
                loadChartJs()
            ]);
            if (seq !== requestSeq) return;          // a newer request took over

            const data = results[0];
            const events = data.events || [];

            // URL points at an event that no longer exists -> fall back to all events
            if (eventId && !events.some(function (e) { return String(e.id).toLowerCase() === eventId; })) {
                return render({ event: '', range: days });
            }

            fillEventSelect(events, eventId);
            renderSummary(data.summary, days);
            applyChartDefaults();
            drawTrend(data.registrationTrend || []);
            drawFillRates(data.sessionFillRates || []);
            drawFavorites(data.topFavorites || []);
        } catch (err) {
            if (seq !== requestSeq) return;
            const msg = 'Failed to load analytics: ' + (err && err.message ? err.message : 'unknown error');
            CHART_KEYS.forEach(function (key) { showState(key, messageHtml(msg, true)); });
        }
    }

    window.AdminAnalytics = { render: render };
})();