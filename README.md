# WhatLands Tracker — StashApp Plugin

Track what actually lands in your StashApp library. This plugin silently records playback sessions, tags them as **solo** or **couple** viewing contexts, and surfaces correlation insights across studios, performers, and tags.

## What it does

- **Playback tracking**: Hooks the video player to record watch time, completion percentage, and seek behavior for every scene you watch
- **Context tagging**: Toggle between Solo / Couple / Auto on any scene page. Auto infers from time of day (before 5 PM = solo, after = couple in Toronto timezone by default)
- **Result classification**: 
  - **Landed**: ≥ 80% watched
  - **Skipped**: < 20% watched and < 60 seconds
  - **Partial**: everything in between
- **Correlation dashboard**: See which studios, performers, and tags have the highest "land rate" — and which are red flags
- **Export/Import**: Backup and restore your data as JSON

## Install

1. Copy this plugin folder into your Stash plugins directory:
   ```
   cp -r WhatLandsTracker /path/to/stash/plugins/
   ```
   Or clone directly:
   ```
   git clone https://github.com/whatlands/whatlands-plugin /path/to/stash/plugins/WhatLandsTracker
   ```

2. Restart Stash or reload plugins via **Settings → Plugins**

3. In Stash, go to **Settings → Plugins → WhatLands Tracker** and configure:
   - `stash_graphql_url` — your Stash GraphQL endpoint (default: `http://192.168.8.40:9999/graphql`)
   - `stash_api_key` — only if your Stash requires auth
   - `server_port` — backend port (default 8747)
   - `auto_context_hour` — when "Auto" switches from solo to couple (default 17)

4. Start the backend server via **Tasks → WhatLands → Start WhatLands Server**

5. Open any scene, watch something, then visit the **What Lands** dashboard from the top nav bar.

## Docker notes

If Stash runs in Docker, make sure the backend port is accessible:
- The backend binds to `0.0.0.0:8747` inside the container
- Map the port in your Docker compose: `ports: ["8747:8747"]`
- The frontend auto-detects the host from `window.location.hostname` — no hardcoded `localhost`

## Architecture

- **Frontend** (`src/`): Vanilla JS hooks into Stash's React UI via `PluginApi`. Tracks the HTML5 `<video>` element, sends session data to the backend.
- **Backend** (`server/`): Python `http.server` with SQLite. Receives sessions, queries Stash GraphQL for scene metadata, computes aggregate stats.
- **Data**: Stored in `data/whatlands.db` inside the plugin directory.

## Files

```
WhatLandsTracker/
├── whatlands.yml          # Plugin manifest
├── README.md              # This file
├── src/
│   ├── main.js            # UI registration (nav button, context toggle, route)
│   ├── tracker.js         # Video playback tracking
│   ├── api.js             # Frontend → backend HTTP client
│   ├── dashboard.js       # Dashboard React component
│   └── styles.css         # Dark theme matching Stash
└── server/
    ├── server.py          # HTTP server entry
    ├── db.py              # SQLite schema & queries
    ├── stats.py           # Correlation engine
    └── stash_client.py    # Stash GraphQL client
```

## License

MIT
