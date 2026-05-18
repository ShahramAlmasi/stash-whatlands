(function () {
  "use strict";

  function waitForPluginApi(callback, retries) {
    const remaining = retries === undefined ? 50 : retries;
    if (window.PluginApi && window.PluginApi.React) {
      callback();
      return;
    }
    if (remaining <= 0) {
      console.error("[WhatLands] Dashboard could not find PluginApi");
      return;
    }
    setTimeout(function () { waitForPluginApi(callback, remaining - 1); }, 100);
  }

  waitForPluginApi(function () {
    const PluginApi = window.PluginApi;
    const React = PluginApi.React;
    const Bootstrap = PluginApi.libraries.Bootstrap;
    const Button = Bootstrap.Button;
    const Nav = Bootstrap.Nav;
    const Tab = Bootstrap.Tab;
    const Table = Bootstrap.Table;
    const Card = Bootstrap.Card;
    const Badge = Bootstrap.Badge;
    const Spinner = Bootstrap.Spinner;
    const Form = Bootstrap.Form;
    const Icon = PluginApi.components.Icon;
    const Link = PluginApi.libraries.ReactRouterDOM.Link;
    const FontAwesome = PluginApi.libraries.FontAwesomeSolid;
    const faChartBar = FontAwesome.faChartBar;
    const faFilm = FontAwesome.faFilm;
    const faUser = FontAwesome.faUser;
    const faTag = FontAwesome.faTag;
    const faExclamationTriangle = FontAwesome.faExclamationTriangle;
    const faDownload = FontAwesome.faDownload;
    const faUpload = FontAwesome.faUpload;
    const faSync = FontAwesome.faSync;
    const faArrowUp = FontAwesome.faArrowUp;
    const faArrowDown = FontAwesome.faArrowDown;
    const faHeart = FontAwesome.faHeart;
    const faTimes = FontAwesome.faTimes;
    const faClock = FontAwesome.faClock;

    function h(type, props) {
      const children = Array.prototype.slice.call(arguments, 2);
      return React.createElement.apply(React, [type, props].concat(children));
    }

    function pct(value) {
      const number = Number(value);
      return Number.isFinite(number) ? number.toFixed(1) + "%" : "—";
    }

    function num(value) {
      const number = Number(value);
      return Number.isFinite(number) ? number.toLocaleString() : "0";
    }

    function rateClass(value) {
      const number = Number(value) || 0;
      if (number >= 60) { return "wl-rate-good"; }
      if (number >= 30) { return "wl-rate-mid"; }
      return "wl-rate-bad";
    }

    function clampPct(value) {
      const number = Number(value);
      if (!Number.isFinite(number)) { return 0; }
      return Math.max(0, Math.min(100, number));
    }

    function formatDate(value) {
      if (!value) { return "—"; }
      const date = new Date(value);
      if (!Number.isFinite(date.getTime())) { return String(value); }
      const seconds = Math.floor((Date.now() - date.getTime()) / 1000);
      if (seconds < 60) { return "just now"; }
      const minutes = Math.floor(seconds / 60);
      if (minutes < 60) { return minutes + " minute" + (minutes === 1 ? "" : "s") + " ago"; }
      const hours = Math.floor(minutes / 60);
      if (hours < 24) { return hours + " hour" + (hours === 1 ? "" : "s") + " ago"; }
      const days = Math.floor(hours / 24);
      if (days < 14) { return days + " day" + (days === 1 ? "" : "s") + " ago"; }
      return date.toLocaleDateString();
    }

    function formatDuration(seconds) {
      const total = Math.round(Number(seconds) || 0);
      if (!total) { return "—"; }
      const mins = Math.floor(total / 60);
      const secs = total % 60;
      if (mins < 60) { return mins + "m " + secs + "s"; }
      return Math.floor(mins / 60) + "h " + (mins % 60) + "m";
    }

    function ProgressBar(props) {
      return h("div", { className: "wl-progress-bar" },
        h("div", { className: "wl-progress-bar-fill " + rateClass(props.value), style: { width: clampPct(props.value) + "%" } })
      );
    }

    function SummaryCard(props) {
      return h(Card, { className: "wl-card" },
        h(Card.Body, null,
          h("div", { className: "wl-card-label" }, props.title),
          h("div", { className: "wl-card-value " + (props.valueClass || "") }, props.value),
          props.progress === undefined ? null : h(ProgressBar, { value: props.progress }),
          h("div", { className: "wl-card-subtitle" }, props.subtitle || "—")
        )
      );
    }

    function SummaryCards(props) {
      const summary = props.summary || {};
      const topStudio = summary.top_studio || {};
      const topPerformer = summary.top_performer || {};
      const split = summary.solo_vs_couple_split || {};
      const soloCount = split.solo || 0;
      const coupleCount = split.couple || 0;
      const totalSessions = summary.total_sessions || 0;
      return h("div", { className: "wl-cards" },
        h(SummaryCard, { title: "Overall Land Rate", value: pct(summary.land_rate), subtitle: num(totalSessions) + " total sessions", progress: summary.land_rate, valueClass: rateClass(summary.land_rate) }),
        h(SummaryCard, { title: "Top Studio", value: topStudio.name || "—", subtitle: topStudio.name ? pct(topStudio.land_rate) + " land rate · " + num(topStudio.total_sessions) + " sessions" : "No studio data yet" }),
        h(SummaryCard, { title: "Top Performer", value: topPerformer.name || "—", subtitle: topPerformer.name ? pct(topPerformer.land_rate) + " land rate · " + num(topPerformer.total_sessions) + " sessions" : "No performer data yet" }),
        h(SummaryCard, { title: "Solo / Couple Split", value: num(soloCount) + " / " + num(coupleCount), subtitle: totalSessions > 0 ? pct(soloCount / totalSessions * 100) + " solo · " + pct(coupleCount / totalSessions * 100) + " couple" : "No sessions yet" })
      );
    }

    function SortIcon(props) {
      if (props.column !== props.active) { return h("span", { className: "wl-sort-icon" }, "↕"); }
      return h(Icon, { className: "wl-sort-icon", icon: props.order === "asc" ? faArrowUp : faArrowDown });
    }

    function StatsTable(props) {
      const rows = props.rows || [];
      const columns = [
        ["name", "Name"], ["total_sessions", "Sessions"], ["avg_completion", "Avg Completion %"],
        ["land_rate", "Land Rate %"], ["skip_rate", "Skip Rate %"], ["split", "Solo/Couple Split"]
      ];
      function header(col) {
        const sortable = col[0] !== "split";
        return h("th", { key: col[0], className: "wl-table-th" + (sortable ? " wl-sortable" : ""), onClick: sortable ? function () { props.onSort(col[0]); } : undefined }, col[1], sortable ? h(SortIcon, { column: col[0], active: props.sortColumn, order: props.sortOrder }) : null);
      }
      if (!rows.length) { return h("div", { className: "wl-empty" }, "No " + props.label + " stats yet. Start watching scenes to see your What Lands data!"); }
      return h(Table, { className: "wl-table", responsive: true, hover: true },
        h("thead", null, h("tr", null, columns.map(header))),
        h("tbody", null, rows.map(function (row, index) {
          return h("tr", { key: row.name + index },
            h("td", { className: "wl-table-td wl-name-cell" }, row.name || "Unknown"),
            h("td", { className: "wl-table-td" }, num(row.total_sessions)),
            h("td", { className: "wl-table-td" }, pct(row.avg_completion)),
            h("td", { className: "wl-table-td " + rateClass(row.land_rate) }, pct(row.land_rate)),
            h("td", { className: "wl-table-td" }, pct(row.skip_rate)),
            h("td", { className: "wl-table-td" }, num((row.solo_vs_couple_split && row.solo_vs_couple_split.solo) || 0) + " / " + num((row.solo_vs_couple_split && row.solo_vs_couple_split.couple) || 0))
          );
        }))
      );
    }

    function RedFlagsTable(props) {
      const rows = (props.rows || []).slice().sort(function (a, b) { return (Number(b.skip_rate) || 0) - (Number(a.skip_rate) || 0); });
      if (!rows.length) { return h("div", { className: "wl-empty" }, "No red flags detected. Nice work."); }
      return h(Table, { className: "wl-table wl-red-flags", responsive: true, hover: true },
        h("thead", null, h("tr", null, ["Type", "Name", "Sessions", "Land Rate", "Skip Rate", "Avg Completion"].map(function (label) { return h("th", { key: label, className: "wl-table-th" }, label); }))),
        h("tbody", null, rows.map(function (row, index) {
          return h("tr", { key: row.group_type + row.name + index, className: "wl-warning" },
            h("td", { className: "wl-table-td" }, h(Icon, { icon: faExclamationTriangle }), " ", row.group_type || "—"),
            h("td", { className: "wl-table-td wl-name-cell" }, row.name || "Unknown"),
            h("td", { className: "wl-table-td" }, num(row.total_sessions)),
            h("td", { className: "wl-table-td wl-rate-bad" }, pct(row.land_rate)),
            h("td", { className: "wl-table-td wl-rate-bad" }, pct(row.skip_rate)),
            h("td", { className: "wl-table-td" }, pct(row.avg_completion))
          );
        }))
      );
    }

    function WlBadge(props) {
      return h(Badge, { className: "wl-badge " + props.className }, props.children);
    }

    function RecentSessionsTable(props) {
      const rows = props.rows || [];
      if (!rows.length) { return h("div", { className: "wl-empty" }, "Start watching scenes to see your What Lands data!"); }
      return h(Table, { className: "wl-table", responsive: true, hover: true },
        h("thead", null, h("tr", null, ["#", "Scene", "Studio", "Context", "Result", "Completion %", "Watch Duration", "Date"].map(function (label) { return h("th", { key: label, className: "wl-table-th" }, label); }))),
        h("tbody", null, rows.map(function (row, index) {
          const context = row.context || "unknown";
          const result = row.result || "partial";
          return h("tr", { key: row.id || index },
            h("td", { className: "wl-table-td" }, num(row.id || index + 1)),
            h("td", { className: "wl-table-td wl-name-cell" }, h(Link, { to: "/scenes/" + row.scene_id }, row.title || "Scene " + row.scene_id)),
            h("td", { className: "wl-table-td" }, row.studio || (row.metadata_missing ? "[deleted]" : "—")),
            h("td", { className: "wl-table-td" }, h(WlBadge, { className: "wl-badge-" + context }, context)),
            h("td", { className: "wl-table-td" }, h(WlBadge, { className: "wl-badge-" + result }, result)),
            h("td", { className: "wl-table-td wl-completion-cell" }, h("span", null, pct(row.completion_percentage)), h(ProgressBar, { value: row.completion_percentage })),
            h("td", { className: "wl-table-td" }, formatDuration(row.watch_duration_seconds)),
            h("td", { className: "wl-table-td" }, formatDate(row.started_at))
          );
        }))
      );
    }

    function SettingsSection(props) {
      const settings = props.settings || {};
      const fields = [
        ["auto_context_hour", "Auto-context hour", "number"], ["auto_context_timezone", "Auto-context timezone", "text"],
        ["land_threshold", "Land threshold", "number"], ["skip_threshold", "Skip threshold", "number"],
        ["skip_max_seconds", "Skip max seconds", "number"], ["min_watches_for_stats", "Min watches for stats", "number"],
        ["stash_graphql_url", "Stash GraphQL URL", "text"]
      ];
      function update(key, value, type) {
        const next = Object.assign({}, settings);
        next[key] = type === "number" ? Number(value) : value;
        props.onChange(next);
      }
      return h("section", { className: "wl-settings" },
        h("button", { type: "button", className: "wl-settings-header", onClick: props.onToggle },
          h("span", null, "Settings"), h("span", null, props.open ? "−" : "+")
        ),
        props.open ? h("div", { className: "wl-settings-body" },
          h("div", { className: "wl-settings-grid" }, fields.map(function (field) {
            return h("div", { key: field[0], className: "wl-settings-field" },
              h("label", { htmlFor: "wl-" + field[0] }, field[1]),
              h(Form.Control, { id: "wl-" + field[0], type: field[2], value: settings[field[0]] === undefined || settings[field[0]] === null ? "" : settings[field[0]], onChange: function (event) { update(field[0], event.target.value, field[2]); } })
            );
          })),
          h(Button, { variant: "primary", onClick: props.onSave, disabled: props.saving }, props.saving ? h(Spinner, { animation: "border", size: "sm" }) : null, " Save Settings")
        ) : null
      );
    }

    function WhatLandsDashboard() {
      const summaryState = React.useState(null);
      const summary = summaryState[0];
      const setSummary = summaryState[1];
      const tabState = React.useState("studios");
      const currentTab = tabState[0];
      const setCurrentTab = tabState[1];
      const sortState = React.useState("land_rate");
      const sortColumn = sortState[0];
      const setSortColumn = sortState[1];
      const orderState = React.useState("desc");
      const sortOrder = orderState[0];
      const setSortOrder = orderState[1];
      const studioState = React.useState([]);
      const studioStats = studioState[0];
      const setStudioStats = studioState[1];
      const performerState = React.useState([]);
      const performerStats = performerState[0];
      const setPerformerStats = performerState[1];
      const tagState = React.useState([]);
      const tagStats = tagState[0];
      const setTagStats = tagState[1];
      const redFlagState = React.useState([]);
      const redFlags = redFlagState[0];
      const setRedFlags = redFlagState[1];
      const recentState = React.useState([]);
      const recentSessions = recentState[0];
      const setRecentSessions = recentState[1];
      const settingsState = React.useState({});
      const settings = settingsState[0];
      const setSettings = settingsState[1];
      const loadingState = React.useState(true);
      const loading = loadingState[0];
      const setLoading = loadingState[1];
      const errorState = React.useState(null);
      const error = errorState[0];
      const setError = errorState[1];
      const settingsOpenState = React.useState(false);
      const settingsOpen = settingsOpenState[0];
      const setSettingsOpen = settingsOpenState[1];
      const enrichState = React.useState(false);
      const enriching = enrichState[0];
      const setEnriching = enrichState[1];
      const savingState = React.useState(false);
      const saving = savingState[0];
      const setSaving = savingState[1];
      const fileInputRef = React.useRef(null);

      function api() { return window.WhatLandsApi; }

      function loadAll(nextSort, nextOrder) {
        const apiClient = api();
        if (!apiClient) {
          setError("WhatLands API client is not loaded.");
          setLoading(false);
          return Promise.resolve();
        }
        setLoading(true);
        setError(null);
        return Promise.all([
          apiClient.getSummary(), apiClient.getStudioStats(nextSort || sortColumn, nextOrder || sortOrder),
          apiClient.getPerformerStats(nextSort || sortColumn, nextOrder || sortOrder), apiClient.getTagStats(nextSort || sortColumn, nextOrder || sortOrder),
          apiClient.getRedFlags(), apiClient.getRecentSessions(20), apiClient.getSettings()
        ]).then(function (results) {
          setSummary(results[0]);
          setStudioStats((results[1] && results[1].groups) || []);
          setPerformerStats((results[2] && results[2].groups) || []);
          setTagStats((results[3] && results[3].groups) || []);
          setRedFlags((results[4] && results[4].red_flags) || []);
          setRecentSessions((results[5] && results[5].sessions) || []);
          setSettings(results[6] || {});
        }).catch(function (err) {
          setError(err && err.message ? err.message : "Failed to load dashboard data.");
        }).then(function () { setLoading(false); });
      }

      React.useEffect(function () { loadAll(); }, []);

      function sortBy(column) {
        const nextOrder = sortColumn === column && sortOrder === "desc" ? "asc" : "desc";
        setSortColumn(column);
        setSortOrder(nextOrder);
        loadAll(column, nextOrder);
      }

      function exportData() {
        api().exportData().then(function (data) {
          const blob = new Blob([JSON.stringify(data, null, 2)], { type: "application/json" });
          const url = URL.createObjectURL(blob);
          const link = document.createElement("a");
          link.href = url;
          link.download = "whatlands-export-" + new Date().toISOString().slice(0, 10) + ".json";
          document.body.appendChild(link);
          link.click();
          document.body.removeChild(link);
          URL.revokeObjectURL(url);
        }).catch(function (err) { setError(err.message); });
      }

      function importData(event) {
        const file = event.target.files && event.target.files[0];
        if (!file) { return; }
        const reader = new FileReader();
        reader.onload = function () {
          try {
            api().importData(JSON.parse(reader.result)).then(function () { return loadAll(); }).catch(function (err) { setError(err.message); });
          } catch (err) {
            setError("Import file is not valid JSON.");
          }
        };
        reader.readAsText(file);
        event.target.value = "";
      }

      function enrich() {
        setEnriching(true);
        api().enrichSessions().then(function () { return loadAll(); }).catch(function (err) { setError(err.message); }).then(function () { setEnriching(false); });
      }

      function saveSettings() {
        setSaving(true);
        api().updateSettings(settings).then(function (updated) { setSettings(updated || settings); }).catch(function (err) { setError(err.message); }).then(function () { setSaving(false); });
      }

      return h("div", { className: "wl-dashboard" },
        h("div", { className: "wl-header" },
          h("div", null, h("h1", null, h(Icon, { icon: faChartBar }), " WhatLandsTracker"), h("p", { className: "wl-muted" }, "Track what lands, what gets skipped, and which metadata deserves attention.")),
          h("div", { className: "wl-header-actions" },
            h(Button, { variant: "secondary", onClick: exportData }, h(Icon, { icon: faDownload }), " Export Data"),
            h(Button, { variant: "secondary", onClick: function () { fileInputRef.current.click(); } }, h(Icon, { icon: faUpload }), " Import Data"),
            h("input", { ref: fileInputRef, className: "wl-file-input", type: "file", accept: "application/json", onChange: importData }),
            h(Button, { variant: "secondary", onClick: enrich, disabled: enriching }, enriching ? h(Spinner, { animation: "border", size: "sm" }) : h(Icon, { icon: faSync }), " Enrich Metadata"),
            h(Button, { variant: "primary", onClick: function () { loadAll(); }, disabled: loading }, h(Icon, { icon: faSync }), " Refresh")
          )
        ),
        error ? h("div", { className: "alert alert-danger wl-error" }, error) : null,
        loading && !summary ? h("div", { className: "wl-loading" }, h(Spinner, { animation: "border" }), h("span", null, "Loading What Lands data…")) : null,
        !loading || summary ? h(React.Fragment, null,
          h(SummaryCards, { summary: summary }),
          h(Tab.Container, { activeKey: currentTab, onSelect: function (key) { setCurrentTab(key); } },
            h(Nav, { variant: "tabs", className: "wl-tabs" },
              h(Nav.Item, null, h(Nav.Link, { eventKey: "studios" }, h(Icon, { icon: faFilm }), " Studios")),
              h(Nav.Item, null, h(Nav.Link, { eventKey: "performers" }, h(Icon, { icon: faUser }), " Performers")),
              h(Nav.Item, null, h(Nav.Link, { eventKey: "tags" }, h(Icon, { icon: faTag }), " Tags")),
              h(Nav.Item, null, h(Nav.Link, { eventKey: "redflags" }, h(Icon, { icon: faExclamationTriangle }), " Red Flags")),
              h(Nav.Item, null, h(Nav.Link, { eventKey: "recent" }, h(Icon, { icon: faClock }), " Recent"))
            ),
            h(Tab.Content, { className: "wl-tab-content" },
              h(Tab.Pane, { eventKey: "studios" }, h(StatsTable, { rows: studioStats, label: "studio", sortColumn: sortColumn, sortOrder: sortOrder, onSort: sortBy })),
              h(Tab.Pane, { eventKey: "performers" }, h(StatsTable, { rows: performerStats, label: "performer", sortColumn: sortColumn, sortOrder: sortOrder, onSort: sortBy })),
              h(Tab.Pane, { eventKey: "tags" }, h(StatsTable, { rows: tagStats, label: "tag", sortColumn: sortColumn, sortOrder: sortOrder, onSort: sortBy })),
              h(Tab.Pane, { eventKey: "redflags" }, h(RedFlagsTable, { rows: redFlags })),
              h(Tab.Pane, { eventKey: "recent" }, h(RecentSessionsTable, { rows: recentSessions }))
            )
          ),
          h(SettingsSection, { settings: settings, open: settingsOpen, saving: saving, onToggle: function () { setSettingsOpen(!settingsOpen); }, onChange: setSettings, onSave: saveSettings })
        ) : null
      );
    }

    window.WhatLandsDashboard = WhatLandsDashboard;
  });
}());
