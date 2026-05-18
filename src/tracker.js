(function () {
  "use strict";

  const CONTEXT_KEY = "whatlands_context_override";
  const VALID_CONTEXTS = ["solo", "couple", "auto"];

  function getSceneIdFromPath(pathname) {
    const match = String(pathname || window.location.pathname).match(/^\/scenes\/(\d+)$/);
    return match ? match[1] : null;
  }

  function getTorontoHour() {
    const parts = new Intl.DateTimeFormat("en-CA", {
      timeZone: "America/Toronto",
      hour: "2-digit",
      hour12: false
    }).formatToParts(new Date());
    const hourPart = parts.filter(function (part) { return part.type === "hour"; })[0];
    const hour = hourPart ? parseInt(hourPart.value, 10) : new Date().getHours();
    return hour === 24 ? 0 : hour;
  }

  function inferContext() {
    return getTorontoHour() < 17 ? "solo" : "couple";
  }

  function readContextOverride() {
    const saved = localStorage.getItem(CONTEXT_KEY) || "auto";
    return VALID_CONTEXTS.indexOf(saved) === -1 ? "auto" : saved;
  }

  function notifyContextChanged() {
    window.dispatchEvent(new CustomEvent("whatlands:context-changed", {
      detail: { override: readContextOverride(), context: window.WhatLandsTracker.getContext() }
    }));
  }

  function removeListeners(session) {
    if (!session || !session.video || !session.listeners) {
      return;
    }
    Object.keys(session.listeners).forEach(function (eventName) {
      session.video.removeEventListener(eventName, session.listeners[eventName]);
    });
  }

  function isSameVideoSession(session, videoElement, sceneId) {
    return session && session.video === videoElement && session.scene_id === String(sceneId);
  }

  window.WhatLandsTracker = {
    currentSession: null,
    observer: null,
    currentSceneId: null,

    init: function () {
      const self = this;

      if (!localStorage.getItem(CONTEXT_KEY)) {
        localStorage.setItem(CONTEXT_KEY, "auto");
      }

      window.addEventListener("beforeunload", function () {
        self.stopTracking({ keepalive: true });
      });

      if (window.PluginApi && window.PluginApi.Event) {
        window.PluginApi.Event.addEventListener("stash:location", function (event) {
          const pathname = event && event.detail && event.detail.data && event.detail.data.location
            ? event.detail.data.location.pathname
            : window.location.pathname;
          const sceneId = getSceneIdFromPath(pathname);
          if (sceneId) {
            self.onScenePageEnter(sceneId);
          } else {
            self.currentSceneId = null;
            self.stopTracking();
          }
        });
      }

      const initialSceneId = getSceneIdFromPath(window.location.pathname);
      if (initialSceneId) {
        self.onScenePageEnter(initialSceneId);
      }
    },

    onScenePageEnter: function (sceneId) {
      this.currentSceneId = String(sceneId);
      this.watchForVideo();
      this.tryAttachCurrentVideo();
    },

    watchForVideo: function () {
      const self = this;
      if (self.observer) {
        return;
      }
      self.observer = new MutationObserver(function () {
        self.tryAttachCurrentVideo();
      });
      self.observer.observe(document.body, { childList: true, subtree: true });
    },

    tryAttachCurrentVideo: function () {
      if (!this.currentSceneId) {
        return;
      }
      const video = document.querySelector("video");
      if (video && !isSameVideoSession(this.currentSession, video, this.currentSceneId)) {
        this.startTracking(video, this.currentSceneId);
      }
    },

    startTracking: function (videoElement, sceneId) {
      const self = this;
      if (!videoElement || !sceneId) {
        return;
      }
      if (self.currentSession) {
        self.stopTracking();
      }

      const session = {
        video: videoElement,
        scene_id: String(sceneId),
        started_at: new Date().toISOString(),
        video_duration_seconds: Number.isFinite(videoElement.duration) ? videoElement.duration : 0,
        watchTimeAccumulated: 0,
        lastPlayheadPosition: null,
        seekCount: 0,
        isSeeking: false,
        stopped: false,
        listeners: {}
      };

      session.listeners.loadedmetadata = function () {
        session.video_duration_seconds = Number.isFinite(videoElement.duration) ? videoElement.duration : 0;
      };
      session.listeners.play = function () {
        if (session.lastPlayheadPosition === null) {
          session.lastPlayheadPosition = videoElement.currentTime || 0;
        }
      };
      session.listeners.pause = function () {
        if (session.lastPlayheadPosition !== null && !session.isSeeking) {
          const delta = (videoElement.currentTime || 0) - session.lastPlayheadPosition;
          if (delta > 0 && delta < 2) {
            session.watchTimeAccumulated += delta;
          }
        }
        session.lastPlayheadPosition = null;
      };
      session.listeners.timeupdate = function () {
        if (!session.isSeeking && session.lastPlayheadPosition !== null) {
          const currentTime = videoElement.currentTime || 0;
          const delta = currentTime - session.lastPlayheadPosition;
          if (delta > 0 && delta < 2) {
            session.watchTimeAccumulated += delta;
          }
          session.lastPlayheadPosition = currentTime;
        }
      };
      session.listeners.seeking = function () {
        session.isSeeking = true;
      };
      session.listeners.seeked = function () {
        session.seekCount += 1;
        session.isSeeking = false;
        session.lastPlayheadPosition = videoElement.currentTime || 0;
      };
      session.listeners.ended = function () {
        self.stopTracking();
      };

      Object.keys(session.listeners).forEach(function (eventName) {
        videoElement.addEventListener(eventName, session.listeners[eventName]);
      });

      self.currentSession = session;
      if (!videoElement.paused) {
        session.lastPlayheadPosition = videoElement.currentTime || 0;
      }
    },

    stopTracking: function (options) {
      const session = this.currentSession;
      if (!session || session.stopped) {
        return null;
      }

      session.stopped = true;
      if (session.lastPlayheadPosition !== null && !session.isSeeking) {
        const delta = (session.video.currentTime || 0) - session.lastPlayheadPosition;
        if (delta > 0 && delta < 2) {
          session.watchTimeAccumulated += delta;
        }
      }

      removeListeners(session);
      this.currentSession = null;

      const watchDuration = session.watchTimeAccumulated;
      if (watchDuration < 2) {
        return null;
      }

      const videoDuration = session.video_duration_seconds || (Number.isFinite(session.video.duration) ? session.video.duration : 0);
      const completion = videoDuration > 0 ? (watchDuration / videoDuration) * 100 : 0;
      const payload = {
        scene_id: session.scene_id,
        started_at: session.started_at,
        ended_at: new Date().toISOString(),
        watch_duration_seconds: Math.round(watchDuration * 10) / 10,
        video_duration_seconds: Math.round(videoDuration * 10) / 10,
        completion_percentage: Math.round(completion * 10) / 10,
        seek_count: session.seekCount,
        context: this.getContext()
      };

      if (window.WhatLandsApi && window.WhatLandsApi.recordSession) {
        if (options && options.keepalive) {
          var beaconBody = JSON.stringify(payload);
          var blob = new Blob([beaconBody], { type: "application/json" });
          var beaconUrl = (window.WHATLANDS_CONFIG && window.WHATLANDS_CONFIG.backendUrl)
            ? window.WHATLANDS_CONFIG.backendUrl + "/api/sessions"
            : window.location.protocol + "//" + window.location.hostname + ":8747/api/sessions";
          navigator.sendBeacon(beaconUrl, blob);
        } else {
          window.WhatLandsApi.recordSession(payload).catch(function (error) {
            console.error("[WhatLands] Failed to record session", error);
          });
        }
      }
      return payload;
    },

    getContext: function () {
      const override = readContextOverride();
      return override === "auto" ? inferContext() : override;
    },

    getContextOverride: function () {
      return readContextOverride();
    },

    setContext: function (context) {
      const resolved = VALID_CONTEXTS.indexOf(context) === -1 ? "auto" : context;
      localStorage.setItem(CONTEXT_KEY, resolved);
      notifyContextChanged();
      return this.getContext();
    }
  };
}());
