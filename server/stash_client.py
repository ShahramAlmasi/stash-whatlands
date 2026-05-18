import json
import urllib.request


FIND_SCENE_QUERY = """
query FindScene($id: ID!) {
  findScene(id: $id) {
    id
    title
    duration
    studio { name }
    performers { name }
    tags { name }
  }
}
"""


BATCH_SCENES_QUERY = """
query FindScenes($ids: [ID!]) {
  findScenes(scene_filter: { ids: { value: $ids, modifier: INCLUDES } }) {
    scenes {
      id
      title
      duration
      studio { name }
      performers { name }
      tags { name }
    }
  }
}
"""


class StashClient:
    def __init__(self, graphql_url, api_key="", session_cookie=""):
        self.graphql_url = graphql_url
        self.api_key = api_key or ""
        self.session_cookie = session_cookie or ""

    def _headers(self):
        headers = {"Content-Type": "application/json", "Accept": "application/json"}
        if self.api_key:
            headers["ApiKey"] = self.api_key
        if self.session_cookie:
            headers["Cookie"] = "session=" + self.session_cookie
        return headers

    def graphql(self, query, variables=None):
        payload = json.dumps({"query": query, "variables": variables or {}}).encode("utf-8")
        request = urllib.request.Request(self.graphql_url, data=payload, headers=self._headers(), method="POST")
        try:
            with urllib.request.urlopen(request, timeout=15) as response:
                body = response.read().decode("utf-8")
                decoded = json.loads(body)
        except Exception as exc:
            return {"data": None, "errors": [{"message": str(exc)}]}
        if decoded.get("errors"):
            return decoded
        return decoded

    def find_scene(self, scene_id):
        decoded = self.graphql(FIND_SCENE_QUERY, {"id": str(scene_id)})
        if not isinstance(decoded, dict):
            return {"scene_id": str(scene_id), "missing": True, "error": "Invalid GraphQL response"}
        errors = decoded.get("errors") or []
        if errors:
            first_error = errors[0] if isinstance(errors, list) else {}
            return {"scene_id": str(scene_id), "missing": True, "error": first_error.get("message", "GraphQL error") if isinstance(first_error, dict) else "GraphQL error"}
        raw_data = decoded.get("data")
        data = raw_data if isinstance(raw_data, dict) else {}
        scene = data.get("findScene")
        if not scene:
            return {"scene_id": str(scene_id), "missing": True}
        return normalize_scene(scene)

    def find_scenes(self, scene_ids):
        ids = [str(scene_id) for scene_id in scene_ids]
        if not ids:
            return []
        decoded = self.graphql(BATCH_SCENES_QUERY, {"ids": ids})
        if not isinstance(decoded, dict):
            return [{"scene_id": scene_id, "missing": True, "error": "Invalid GraphQL response"} for scene_id in ids]
        if decoded.get("errors"):
            return [self.find_scene(scene_id) for scene_id in ids]
        raw_data = decoded.get("data")
        data = raw_data if isinstance(raw_data, dict) else {}
        raw_find_scenes = data.get("findScenes")
        find_scenes = raw_find_scenes if isinstance(raw_find_scenes, dict) else {}
        scenes = find_scenes.get("scenes") or []
        found = {str(scene.get("id")): normalize_scene(scene) for scene in scenes}
        return [found.get(scene_id, {"scene_id": scene_id, "missing": True}) for scene_id in ids]


def normalize_scene(scene):
    return {
        "scene_id": str(scene.get("id")),
        "title": scene.get("title"),
        "duration": scene.get("duration"),
        "studio": ((scene.get("studio") or {}).get("name")),
        "performers": [item.get("name") for item in scene.get("performers") or [] if item.get("name")],
        "tags": [item.get("name") for item in scene.get("tags") or [] if item.get("name")],
        "missing": False,
    }
