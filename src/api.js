(function () {
  "use strict";

  const BACKEND_URL = (function () {
    if (window.WHATLANDS_CONFIG && window.WHATLANDS_CONFIG.backendUrl) {
      return window.WHATLANDS_CONFIG.backendUrl;
    }
    var host = window.location.hostname;
    return window.location.protocol + "//" + host + ":8747";
  })();

  function buildUrl(path) {
    return BACKEND_URL + path;
  }

  function buildQuery(params) {
    const search = new URLSearchParams();
    Object.keys(params || {}).forEach(function (key) {
      if (params[key] !== undefined && params[key] !== null) {
        search.set(key, String(params[key]));
      }
    });
    const query = search.toString();
    return query ? "?" + query : "";
  }

  function parseJsonResponse(response) {
    return response.text().then(function (text) {
      const data = text ? JSON.parse(text) : null;
      if (!response.ok) {
        const message = data && (data.error || data.message || data.detail)
          ? data.error || data.message || data.detail
          : "HTTP " + response.status + " " + response.statusText;
        throw new Error(message);
      }
      return data;
    });
  }

  function request(path, options) {
    const requestOptions = options || {};
    requestOptions.headers = Object.assign(
      { "Accept": "application/json" },
      requestOptions.headers || {}
    );

    return fetch(buildUrl(path), requestOptions)
      .then(parseJsonResponse)
      .catch(function (error) {
        console.error("[WhatLands] API request failed:", path, error);
        throw new Error(error && error.message ? error.message : "Unable to reach WhatLands backend");
      });
  }

  function post(path, body) {
    return request(path, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body || {})
    });
  }

  window.WhatLandsApi = {
    recordSession: function (sessionData) {
      return post("/api/sessions", sessionData);
    },

    getRecentSessions: function (limit) {
      const resolvedLimit = limit === undefined ? 20 : limit;
      return request("/api/sessions/recent" + buildQuery({ limit: resolvedLimit }));
    },

    getSummary: function () {
      return request("/api/stats/summary");
    },

    getStudioStats: function (sort, order) {
      return request("/api/stats/studios" + buildQuery({
        sort: sort || "land_rate",
        order: order || "desc"
      }));
    },

    getPerformerStats: function (sort, order) {
      return request("/api/stats/performers" + buildQuery({
        sort: sort || "land_rate",
        order: order || "desc"
      }));
    },

    getTagStats: function (sort, order) {
      return request("/api/stats/tags" + buildQuery({
        sort: sort || "land_rate",
        order: order || "desc"
      }));
    },

    getRedFlags: function () {
      return request("/api/stats/red-flags");
    },

    getSettings: function () {
      return request("/api/settings");
    },

    updateSettings: function (settings) {
      return post("/api/settings", settings);
    },

    exportData: function () {
      return request("/api/export");
    },

    importData: function (jsonData) {
      return post("/api/import", jsonData);
    },

    enrichSessions: function () {
      return post("/api/enrich", {});
    },

    healthCheck: function () {
      return request("/api/health");
    }
  };
}());
