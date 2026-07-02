(function () {
  "use strict";

  var BUILTIN_BREAKPOINTS = { sm: 640, md: 768, lg: 1024, xl: 1280, "2xl": 1536 };
  var MEDIA_VARIANTS = {
    landscape: "(orientation: landscape)",
    portrait: "(orientation: portrait)",
    touch: "(pointer: coarse)",
    mouse: "(pointer: fine)",
    "motion-safe": "(prefers-reduced-motion: no-preference)",
    "motion-reduce": "(prefers-reduced-motion: reduce)",
    print: "print"
  };

  var root = window;

  function copyBreakpoints(source) {
    return Object.assign({}, source);
  }

  function splitClasses(value) {
    return (value || "").trim().split(/\s+/).filter(Boolean);
  }

  function unique(tokens) {
    return tokens.filter(function (token, index) {
      return tokens.indexOf(token) === index;
    });
  }

  function createMaui() {
    var builtinVariants = {
      hover: function (context) {
        return state.hovered.has(context.element);
      },
      focus: function (context) {
        return context.element.ownerDocument.activeElement === context.element;
      },
      "focus-within": function (context) {
        var active = context.element.ownerDocument.activeElement;
        return active === context.element || context.element.contains(active);
      },
      active: function (context) {
        return state.active.has(context.element);
      },
      disabled: function (context) {
        return context.element.hasAttribute("disabled") || context.element.getAttribute("aria-disabled") === "true";
      },
      dark: function (context) {
        return context.element.ownerDocument.documentElement.classList.contains("dark");
      },
      light: function (context) {
        return !context.element.ownerDocument.documentElement.classList.contains("dark");
      }
    };

    var state = {
      breakpoints: copyBreakpoints(BUILTIN_BREAKPOINTS),
      variants: Object.assign({}, builtinVariants),
      hovered: new Set(),
      active: new Set(),
      meta: new WeakMap(),
      observer: null,
      started: false,
      media: new Map(),
      listeners: [],
      autoStart: true
    };

    function viewportWidth() {
      return root.innerWidth || root.document.documentElement.clientWidth || 0;
    }

    function mediaMatches(query) {
      var media = state.media.get(query);
      if (!media) {
        media = root.matchMedia(query);
        state.media.set(query, media);
        var refresh = function () { return api.refresh(); };
        if (media.addEventListener) media.addEventListener("change", refresh);
        else if (media.addListener) media.addListener(refresh);
      }
      return media.matches;
    }

    function parse(source) {
      var base = [];
      var rules = [];
      splitClasses(source).forEach(function (token) {
        if (!token.includes(":")) {
          base.push(token);
          return;
        }
        var parts = token.split(":").filter(Boolean);
        var className = parts.pop();
        if (!className || parts.length === 0) return;
        rules.push({ token: token, variants: parts, className: className });
      });
      return { source: source, base: base, rules: rules, lastClass: null };
    }

    function getMeta(element) {
      var current = element.getAttribute("class") || "";
      var existing = state.meta.get(element);
      if (existing && (current === existing.source || current === existing.lastClass)) return existing;
      var parsed = parse(current);
      state.meta.set(element, parsed);
      return parsed;
    }

    function variantActive(name, element) {
      if (Object.prototype.hasOwnProperty.call(state.breakpoints, name)) {
        return viewportWidth() >= Number(state.breakpoints[name]);
      }
      if (Object.prototype.hasOwnProperty.call(MEDIA_VARIANTS, name)) {
        return mediaMatches(MEDIA_VARIANTS[name]);
      }
      var matcher = state.variants[name];
      return typeof matcher === "function" && !!matcher({ element: element, window: root, state: state });
    }

    function ruleActive(rule, element) {
      return rule.variants.every(function (name) {
        return variantActive(name, element);
      });
    }

    function resolve(element) {
      var meta = getMeta(element);
      var next = meta.base.slice();
      meta.rules.forEach(function (rule) {
        if (ruleActive(rule, element)) next.push(rule.className);
      });
      return unique(next).join(" ");
    }

    function refreshElement(element) {
      if (!element || element.nodeType !== 1 || !element.hasAttribute("class")) return;
      var next = resolve(element);
      var current = element.getAttribute("class") || "";
      if (current === next) return;
      var meta = state.meta.get(element);
      if (meta) meta.lastClass = next;
      element.setAttribute("class", next);
    }

    function refreshTree(rootNode) {
      if (!rootNode || rootNode.nodeType !== 1) return;
      refreshElement(rootNode);
      rootNode.querySelectorAll("[class]").forEach(refreshElement);
    }

    function refreshAncestors(element) {
      var current = element;
      while (current && current.nodeType === 1) {
        refreshElement(current);
        current = current.parentElement;
      }
    }

    function observe() {
      if (state.observer) return;
      state.observer = new root.MutationObserver(function (mutations) {
        mutations.forEach(function (mutation) {
          if (mutation.type === "attributes" && mutation.attributeName === "class") {
            if (mutation.target === mutation.target.ownerDocument.documentElement) api.refresh();
            else refreshElement(mutation.target);
            return;
          }
          mutation.addedNodes.forEach(refreshTree);
        });
      });
      state.observer.observe(root.document.documentElement, {
        attributes: true,
        attributeFilter: ["class"],
        childList: true,
        subtree: true
      });
    }

    function listen(target, type, handler, options) {
      target.addEventListener(type, handler, options);
      state.listeners.push([target, type, handler, options]);
    }

    function addListeners() {
      var doc = root.document;
      listen(root, "resize", function () { return api.refresh(); });
      listen(root, "orientationchange", function () { return api.refresh(); });
      listen(doc, "mouseover", function (event) {
        state.hovered.add(event.target);
        refreshAncestors(event.target);
      });
      listen(doc, "mouseout", function (event) {
        if (event.relatedTarget && event.target.contains(event.relatedTarget)) return;
        state.hovered.delete(event.target);
        refreshAncestors(event.target);
      });
      listen(doc, "focusin", function (event) { return refreshAncestors(event.target); });
      listen(doc, "focusout", function (event) {
        return setTimeout(function () { return refreshAncestors(event.target); }, 0);
      });
      var press = function (event) {
        state.active.add(event.target);
        refreshAncestors(event.target);
      };
      var release = function () {
        state.active.forEach(refreshAncestors);
        state.active.clear();
        api.refresh();
      };
      listen(doc, "pointerdown", press);
      listen(doc, "mousedown", press);
      listen(doc, "touchstart", press, { passive: true });
      listen(doc, "pointerup", release);
      listen(doc, "pointercancel", release);
      listen(doc, "mouseup", release);
      listen(doc, "touchend", release);
      listen(doc, "touchcancel", release);
    }

    function applyConfig(config) {
      if (!config) return;
      if (config.autoStart === false) state.autoStart = false;
      Object.entries(config.breakpoints || {}).forEach(function (entry) {
        state.breakpoints[entry[0]] = Number(entry[1]);
      });
      Object.entries(config.variants || {}).forEach(function (entry) {
        if (typeof entry[1] === "function") state.variants[entry[0]] = entry[1];
      });
    }

    var api = {
      start: function () {
        if (state.started) return api;
        state.started = true;
        refreshTree(root.document.documentElement);
        observe();
        addListeners();
        return api;
      },
      stop: function () {
        if (!state.started) return api;
        state.started = false;
        if (state.observer) state.observer.disconnect();
        state.observer = null;
        state.listeners.forEach(function (listener) {
          listener[0].removeEventListener(listener[1], listener[2], listener[3]);
        });
        state.listeners = [];
        state.hovered.clear();
        state.active.clear();
        return api;
      },
      refresh: function () {
        refreshTree(root.document.documentElement);
        return api;
      },
      breakpoint: function (name, value) {
        state.breakpoints[name] = Number(value);
        if (state.started) api.refresh();
        return api;
      },
      variant: function (name, matcher) {
        if (typeof matcher !== "function") throw new TypeError("Maui.variant(name, matcher) requires a matcher function.");
        state.variants[name] = matcher;
        if (state.started) api.refresh();
        return api;
      },
      defaults: function () {
        return {
          autoStart: state.autoStart,
          breakpoints: copyBreakpoints(state.breakpoints),
          variants: Object.assign({}, state.variants)
        };
      },
      reset: function () {
        state.breakpoints = copyBreakpoints(BUILTIN_BREAKPOINTS);
        state.variants = Object.assign({}, builtinVariants);
        state.autoStart = true;
        if (state.started) api.refresh();
        return api;
      }
    };

    applyConfig(root.MauiConfig);
    if (state.autoStart) {
      if (root.document.readyState === "loading") {
        root.document.addEventListener("DOMContentLoaded", function () { return api.start(); }, { once: true });
      } else {
        api.start();
      }
    }
    return api;
  }

  root.Maui = createMaui();
})();
