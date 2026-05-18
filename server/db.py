import json
import sqlite3


def dict_factory(cursor, row):
    return {column[0]: row[index] for index, column in enumerate(cursor.description)}


def connect(db_path):
    conn = sqlite3.connect(db_path)
    conn.row_factory = dict_factory
    return conn


def init_db(db_path):
    conn = connect(db_path)
    try:
        conn.execute("""
            CREATE TABLE IF NOT EXISTS watch_sessions (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                scene_id TEXT NOT NULL,
                started_at TEXT NOT NULL,
                ended_at TEXT,
                watch_duration_seconds REAL,
                video_duration_seconds REAL,
                completion_percentage REAL,
                seek_count INTEGER DEFAULT 0,
                context TEXT CHECK(context IN ('solo','couple','unknown')) DEFAULT 'unknown',
                result TEXT CHECK(result IN ('landed','partial','skipped')) DEFAULT 'partial',
                created_at TEXT DEFAULT (datetime('now'))
            )
        """)
        conn.execute("CREATE INDEX IF NOT EXISTS idx_sessions_scene ON watch_sessions(scene_id)")
        conn.execute("CREATE INDEX IF NOT EXISTS idx_sessions_context ON watch_sessions(context)")
        conn.execute("CREATE INDEX IF NOT EXISTS idx_sessions_result ON watch_sessions(result)")
        conn.execute("""
            CREATE TABLE IF NOT EXISTS scene_metadata (
                scene_id TEXT PRIMARY KEY,
                title TEXT,
                duration REAL,
                studio TEXT,
                performers TEXT DEFAULT '[]',
                tags TEXT DEFAULT '[]',
                missing INTEGER DEFAULT 0,
                updated_at TEXT DEFAULT (datetime('now'))
            )
        """)
        conn.execute("CREATE INDEX IF NOT EXISTS idx_metadata_studio ON scene_metadata(studio)")
        conn.commit()
    finally:
        conn.close()


def _number(value, default=0):
    try:
        if value is None or value == "":
            return default
        return float(value)
    except (TypeError, ValueError):
        return default


def classify_result(completion_pct, watch_duration, settings):
    completion = _number(completion_pct, 0)
    watched = _number(watch_duration, 0)
    land_threshold = _number(settings.get("land_threshold"), 80)
    skip_threshold = _number(settings.get("skip_threshold"), 20)
    skip_max_seconds = _number(settings.get("skip_max_seconds"), 60)
    if completion >= land_threshold:
        return "landed"
    if completion < skip_threshold and watched <= skip_max_seconds:
        return "skipped"
    return "partial"


def insert_session(conn, session_data, settings=None):
    settings = settings or {}
    completion = session_data.get("completion_percentage")
    if completion is None:
        watched = _number(session_data.get("watch_duration_seconds"), 0)
        duration = _number(session_data.get("video_duration_seconds"), 0)
        completion = (watched / duration * 100) if duration > 0 else 0
    result = session_data.get("result") or classify_result(
        completion, session_data.get("watch_duration_seconds"), settings
    )
    context = session_data.get("context") or "unknown"
    if context not in ("solo", "couple", "unknown"):
        context = "unknown"
    cursor = conn.execute(
        """
        INSERT INTO watch_sessions (
            scene_id, started_at, ended_at, watch_duration_seconds,
            video_duration_seconds, completion_percentage, seek_count, context, result
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
        """,
        (
            str(session_data.get("scene_id")),
            session_data.get("started_at"),
            session_data.get("ended_at"),
            session_data.get("watch_duration_seconds"),
            session_data.get("video_duration_seconds"),
            completion,
            int(session_data.get("seek_count") or 0),
            context,
            result,
        ),
    )
    conn.commit()
    return get_session(conn, cursor.lastrowid)


def get_session(conn, session_id):
    return conn.execute("SELECT * FROM watch_sessions WHERE id = ?", (session_id,)).fetchone()


def get_recent_sessions(conn, limit=20):
    limit = max(1, min(int(limit or 20), 500))
    rows = conn.execute(
        """
        SELECT ws.*, sm.title, sm.duration AS metadata_duration, sm.studio,
               sm.performers, sm.tags, sm.missing AS metadata_missing
        FROM watch_sessions ws
        LEFT JOIN scene_metadata sm ON sm.scene_id = ws.scene_id
        ORDER BY ws.started_at DESC, ws.id DESC
        LIMIT ?
        """,
        (limit,),
    ).fetchall()
    return [_decode_metadata(row) for row in rows]


def _decode_metadata(row):
    if not row:
        return row
    copied = dict(row)
    for key in ("performers", "tags"):
        value = copied.get(key)
        if isinstance(value, str):
            try:
                copied[key] = json.loads(value)
            except json.JSONDecodeError:
                copied[key] = []
    return copied


def upsert_scene_metadata(conn, metadata):
    conn.execute(
        """
        INSERT INTO scene_metadata (scene_id, title, duration, studio, performers, tags, missing, updated_at)
        VALUES (?, ?, ?, ?, ?, ?, ?, datetime('now'))
        ON CONFLICT(scene_id) DO UPDATE SET
            title = excluded.title,
            duration = excluded.duration,
            studio = excluded.studio,
            performers = excluded.performers,
            tags = excluded.tags,
            missing = excluded.missing,
            updated_at = datetime('now')
        """,
        (
            str(metadata.get("scene_id") or metadata.get("id")),
            metadata.get("title"),
            metadata.get("duration"),
            metadata.get("studio"),
            json.dumps(metadata.get("performers") or []),
            json.dumps(metadata.get("tags") or []),
            1 if metadata.get("missing") else 0,
        ),
    )
    conn.commit()


def get_unenriched_scene_ids(conn, limit=100):
    return [row["scene_id"] for row in conn.execute(
        """
        SELECT DISTINCT ws.scene_id
        FROM watch_sessions ws
        LEFT JOIN scene_metadata sm ON sm.scene_id = ws.scene_id
        WHERE sm.scene_id IS NULL
        LIMIT ?
        """,
        (int(limit or 100),),
    ).fetchall()]


def _metadata_sessions(conn):
    rows = conn.execute(
        """
        SELECT ws.*, sm.studio, sm.performers, sm.tags
        FROM watch_sessions ws
        LEFT JOIN scene_metadata sm ON sm.scene_id = ws.scene_id
        """
    ).fetchall()
    return [_decode_metadata(row) for row in rows]


def _add_group(groups, name, session):
    if not name:
        return
    group = groups.setdefault(name, {"name": name, "total_sessions": 0, "completion_sum": 0.0, "landed": 0, "skipped": 0, "solo": 0, "couple": 0, "unknown": 0})
    group["total_sessions"] += 1
    group["completion_sum"] += _number(session.get("completion_percentage"), 0)
    group["landed"] += 1 if session.get("result") == "landed" else 0
    group["skipped"] += 1 if session.get("result") == "skipped" else 0
    context = session.get("context") if session.get("context") in ("solo", "couple") else "unknown"
    group[context] += 1


def _finalize_groups(groups, min_watches=3, sort="land_rate", order="desc"):
    result = []
    for group in groups.values():
        total = group["total_sessions"]
        if total < int(min_watches or 3):
            continue
        item = {
            "name": group["name"],
            "total_sessions": total,
            "avg_completion": round(group["completion_sum"] / total, 2),
            "land_rate": round(group["landed"] / total * 100, 2),
            "skip_rate": round(group["skipped"] / total * 100, 2),
            "solo_vs_couple_split": {"solo": group["solo"], "couple": group["couple"], "unknown": group["unknown"]},
        }
        result.append(item)
    reverse = str(order).lower() != "asc"
    return sorted(result, key=lambda item: item.get(sort, item.get("land_rate", 0)), reverse=reverse)


def get_session_stats(conn, group_by, settings, sort="land_rate", order="desc", min_watches=None):
    min_watches = min_watches if min_watches is not None else settings.get("min_watches_for_stats", 3)
    groups = {}
    for session in _metadata_sessions(conn):
        if group_by == "studio":
            _add_group(groups, session.get("studio") or "Unknown Studio", session)
        elif group_by == "performer":
            for performer in session.get("performers") or ["Unknown Performer"]:
                _add_group(groups, performer, session)
        elif group_by == "tag":
            for tag in session.get("tags") or ["Untagged"]:
                _add_group(groups, tag, session)
    return _finalize_groups(groups, min_watches, sort, order)


def get_summary_stats(conn, settings):
    row = conn.execute(
        """
        SELECT COUNT(*) AS total_sessions,
               AVG(completion_percentage) AS avg_completion,
               SUM(CASE WHEN result = 'landed' THEN 1 ELSE 0 END) AS landed,
               SUM(CASE WHEN result = 'skipped' THEN 1 ELSE 0 END) AS skipped,
               SUM(CASE WHEN context = 'solo' THEN 1 ELSE 0 END) AS solo,
               SUM(CASE WHEN context = 'couple' THEN 1 ELSE 0 END) AS couple,
               SUM(CASE WHEN context = 'unknown' THEN 1 ELSE 0 END) AS unknown
        FROM watch_sessions
        """
    ).fetchone()
    total = row.get("total_sessions") or 0
    studios = get_session_stats(conn, "studio", settings, "land_rate", "desc", settings.get("min_watches_for_stats", 3))
    performers = get_session_stats(conn, "performer", settings, "land_rate", "desc", settings.get("min_watches_for_stats", 3))
    return {
        "total_sessions": total,
        "avg_completion": round(_number(row.get("avg_completion"), 0), 2),
        "land_rate": round((row.get("landed") or 0) / total * 100, 2) if total else 0,
        "skip_rate": round((row.get("skipped") or 0) / total * 100, 2) if total else 0,
        "top_studio": studios[0] if studios else None,
        "top_performer": performers[0] if performers else None,
        "solo_vs_couple_split": {"solo": row.get("solo") or 0, "couple": row.get("couple") or 0, "unknown": row.get("unknown") or 0},
    }


def get_red_flags(conn, settings):
    flags = []
    for group_by in ("studio", "performer", "tag"):
        for item in get_session_stats(conn, group_by, settings, "land_rate", "asc", settings.get("min_watches_for_stats", 3)):
            if item["land_rate"] < 30:
                copied = dict(item)
                copied["group_type"] = group_by
                flags.append(copied)
    return sorted(flags, key=lambda item: (item["land_rate"], -item["total_sessions"]))


def export_all(conn):
    return {
        "watch_sessions": conn.execute("SELECT * FROM watch_sessions ORDER BY id").fetchall(),
        "scene_metadata": [_decode_metadata(row) for row in conn.execute("SELECT * FROM scene_metadata ORDER BY scene_id").fetchall()],
    }


def import_sessions(conn, sessions):
    count = 0
    for session in sessions or []:
        insert_session(conn, session, {})
        count += 1
    return {"imported": count}
