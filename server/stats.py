from server import db
from server.stash_client import StashClient


def make_stash_client(settings, stash_connection=None):
    graphql_url = settings.get("stash_graphql_url") or "http://192.168.8.40:9999/graphql"
    if stash_connection and not settings.get("stash_graphql_url"):
        scheme = stash_connection.get("Scheme") or "http"
        port = stash_connection.get("Port") or 9999
        graphql_url = scheme + "://127.0.0.1:" + str(port) + "/graphql"
    session_cookie = ""
    if stash_connection:
        session_cookie = ((stash_connection.get("SessionCookie") or {}).get("Value")) or ""
    return StashClient(graphql_url, settings.get("stash_api_key", ""), session_cookie)


def enrich_unenriched_sessions(conn, settings, stash_connection=None, limit=100):
    scene_ids = db.get_unenriched_scene_ids(conn, limit)
    client = make_stash_client(settings, stash_connection)
    enriched = []
    failed = []
    for metadata in client.find_scenes(scene_ids):
        if metadata.get("error"):
            failed.append({"scene_id": metadata.get("scene_id"), "error": metadata.get("error")})
        db.upsert_scene_metadata(conn, metadata)
        enriched.append(metadata)
    return {"requested": len(scene_ids), "enriched": len(enriched), "failed": failed, "metadata": enriched}


def aggregate(conn, group_by, settings, sort="land_rate", order="desc", min_watches=None):
    return db.get_session_stats(conn, group_by, settings, sort, order, min_watches)


def summary(conn, settings):
    return db.get_summary_stats(conn, settings)


def red_flags(conn, settings):
    return db.get_red_flags(conn, settings)
