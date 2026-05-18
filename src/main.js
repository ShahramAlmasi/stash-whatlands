(function () {
  "use strict";

  function waitForPluginApi(callback, retries) {
    const remaining = retries === undefined ? 50 : retries;
    if (window.PluginApi) {
      callback();
      return;
    }
    if (remaining <= 0) {
      console.error("[WhatLands] PluginApi not found");
      return;
    }
    setTimeout(function () { waitForPluginApi(callback, remaining - 1); }, 100);
  }

  function getDashboardComponent(React) {
    return function WhatLandsRouteProxy(props) {
      const Dashboard = window.WhatLandsDashboard;
      if (Dashboard) {
        return React.createElement(Dashboard, props);
      }
      return React.createElement("div", { className: "whatlands-dashboard-placeholder p-4" },
        React.createElement("h2", null, "What Lands"),
        React.createElement("p", { className: "text-muted" }, "Dashboard is loading…")
      );
    };
  }

  function createContextToggle(React) {
    return function WhatLandsContextToggle() {
      const tracker = window.WhatLandsTracker;
      const initialOverride = tracker && tracker.getContextOverride ? tracker.getContextOverride() : "auto";
      const initialContext = tracker && tracker.getContext ? tracker.getContext() : "solo";
      const state = React.useState(initialOverride);
      const override = state[0];
      const setOverride = state[1];
      const inferredState = React.useState(initialContext);
      const inferred = inferredState[0];
      const setInferred = inferredState[1];

      React.useEffect(function () {
        function refresh() {
          const currentTracker = window.WhatLandsTracker;
          setOverride(currentTracker && currentTracker.getContextOverride ? currentTracker.getContextOverride() : "auto");
          setInferred(currentTracker && currentTracker.getContext ? currentTracker.getContext() : "solo");
        }
        window.addEventListener("whatlands:context-changed", refresh);
        refresh();
        return function () { window.removeEventListener("whatlands:context-changed", refresh); };
      }, []);

      function choose(context) {
        if (window.WhatLandsTracker && window.WhatLandsTracker.setContext) {
          window.WhatLandsTracker.setContext(context);
        } else {
          localStorage.setItem("whatlands_context_override", context);
        }
        setOverride(context);
        setInferred(window.WhatLandsTracker && window.WhatLandsTracker.getContext ? window.WhatLandsTracker.getContext() : context);
      }

      function button(label, value) {
        return React.createElement("button", {
          key: value,
          type: "button",
          className: "whatlands-context-option" + (override === value ? " active" : ""),
          onClick: function () { choose(value); },
          title: value === "auto" ? "Auto: before 17:00 Toronto = solo, after = couple" : "Set context to " + label
        }, label);
      }

      return React.createElement("div", { className: "whatlands-context-bar" },
        React.createElement("span", { className: "whatlands-context-label" }, "What Lands"),
        React.createElement("div", { className: "whatlands-context-pill" },
          [button("Solo", "solo"), button("Couple", "couple"), button("Auto", "auto")]
        ),
        React.createElement("span", {
          className: "whatlands-context-indicator " + (override === "auto" ? "auto" : inferred)
        }, override === "auto" ? "Auto → " + inferred : inferred)
      );
    };
  }

  function registerNavButton(PluginApi, React) {
    PluginApi.patch.before("MainNavBar.UtilityItems", function (props) {
      const Icon = PluginApi.components.Icon;
      const NavLink = PluginApi.libraries.ReactRouterDOM.NavLink;
      const Button = PluginApi.libraries.Bootstrap.Button;
      const faChartBar = PluginApi.libraries.FontAwesomeSolid.faChartBar;

      return [{
        children: React.createElement(React.Fragment, null,
          props.children,
          React.createElement(NavLink, {
            className: "nav-utility whatlands-nav-link",
            to: "/plugins/whatlands"
          },
            React.createElement(Button, {
              className: "minimal d-flex align-items-center h-100",
              title: "What Lands Dashboard"
            },
              React.createElement(Icon, { icon: faChartBar })
            )
          )
        )
      }];
    });
  }

  function registerSceneContextToggle(PluginApi, React, ContextToggle) {
    PluginApi.patch.before("ScenePage.TabContent", function (props) {
      return [{
        children: React.createElement(React.Fragment, null,
          React.createElement(ContextToggle, null),
          props.children
        )
      }];
    });
  }

  waitForPluginApi(function () {
    const PluginApi = window.PluginApi;
    const React = PluginApi.React;
    const ContextToggle = createContextToggle(React);

    if (window.WhatLandsTracker && window.WhatLandsTracker.init) {
      window.WhatLandsTracker.init();
    }

    PluginApi.Event.addEventListener("stash:location", function (e) {
      const pathname = e && e.detail && e.detail.data && e.detail.data.location
        ? e.detail.data.location.pathname
        : window.location.pathname;
      const sceneMatch = pathname.match(/^\/scenes\/(\d+)$/);
      if (sceneMatch) {
        if (window.WhatLandsTracker && window.WhatLandsTracker.onScenePageEnter) {
          window.WhatLandsTracker.onScenePageEnter(sceneMatch[1]);
        }
      } else if (window.WhatLandsTracker && window.WhatLandsTracker.stopTracking) {
        window.WhatLandsTracker.stopTracking();
      }
    });

    PluginApi.register.route("/plugins/whatlands", getDashboardComponent(React));
    registerNavButton(PluginApi, React);
    registerSceneContextToggle(PluginApi, React, ContextToggle);

    console.log("[WhatLands] Frontend initialized");
  });
}());
