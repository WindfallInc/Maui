// Generated from src/maui.js.
(function () {
  "use strict";

  const BUILTIN_BREAKPOINTS = {
    sm: 640,
    md: 768,
    lg: 1024,
    xl: 1280,
    "2xl": 1536,
  };

  const MEDIA_VARIANTS = {
    landscape: "(orientation: landscape)",
    portrait: "(orientation: portrait)",
    touch: "(pointer: coarse)",
    mouse: "(pointer: fine)",
    "motion-safe": "(prefers-reduced-motion: no-preference)",
    "motion-reduce": "(prefers-reduced-motion: reduce)",
    print: "print",
  };

  const hasWindow = typeof window !== "undefined";
  const root = hasWindow ? window : globalThis;

  function copyBreakpoints(source) {
    return Object.assign({}, source);
  }

  function splitClasses(value) {
    return value.match(/[^\t\n\f\r ]+/g) || [];
  }

  const hasOwn = (object, key) => Object.prototype.hasOwnProperty.call(object, key);

  function createMaui() {
    const builtinVariants = {
      hover: ({ element, state }) => state.hovered.has(element),
      focus: ({ element }) => element.ownerDocument.activeElement === element,
      "focus-within": ({ element }) => {
        const active = element.ownerDocument.activeElement;
        return active === element || element.contains(active);
      },
      active: ({ element, state }) => state.active.has(element),
      disabled: ({ element }) =>
        element.hasAttribute("disabled") || element.getAttribute("aria-disabled") === "true",
      dark: ({ element }) => element.ownerDocument.documentElement.classList.contains("dark"),
      light: ({ element }) => !element.ownerDocument.documentElement.classList.contains("dark"),
    };

    const state = {
      breakpoints: copyBreakpoints(BUILTIN_BREAKPOINTS),
      variants: Object.assign({}, builtinVariants),
      hovered: new Set(),
      active: new Set(),
      meta: new WeakMap(),
      observer: null,
      started: false,
      media: new Map(),
      listeners: [],
      autoStart: true,
    };

    function viewportWidth() {
      if (!hasWindow) return 0;
      return root.innerWidth || root.document.documentElement.clientWidth || 0;
    }

    function mediaMatches(query) {
      if (!hasWindow || !root.matchMedia) return false;
      let media = state.media.get(query);

      if (!media) {
        media = root.matchMedia(query);
        state.media.set(query, media);

        const refresh = () => api.refresh();
        if (media.addEventListener) media.addEventListener("change", refresh);
        else if (media.addListener) media.addListener(refresh);
      }

      return media.matches;
    }

    function parse(token) {
      if (!token.includes("::")) return token;

      const [className, ...variants] = token.split("::");
      if (!className || variants.some((name) => !name || name.includes(":"))) return token;
      return { token, variants, className };
    }

    function getMeta(element, current) {
      const existing = state.meta.get(element);
      if (existing && current === existing.lastClass) return existing;

      const tokens = splitClasses(current);
      let entries = tokens.map(parse);
      if (existing && existing.hidden.length && tokens.length) {
        const previous = new Set(splitClasses(existing.lastClass));
        const keepsClasses = !previous.size || tokens.some((token) => previous.has(token));
        const declaresRules = entries.some((entry) => typeof entry !== "string" && !previous.has(entry.token));
        const addsOnly = [...previous].every((token) => tokens.includes(token));

        // Class edits based on the live list should not discard hidden rules or adopt their outputs.
        if (keepsClasses && (!declaresRules || addsOnly)) {
          entries = entries.filter((entry) => !existing.generated.has(entry));
          entries.push(...existing.hidden);
        }
      }

      const meta = {
        entries,
        hasRules: entries.some((entry) => typeof entry !== "string"),
        lastClass: current,
        hidden: [],
        generated: new Set(),
      };
      state.meta.set(element, meta);
      return meta;
    }

    function variantKnown(name) {
      return hasOwn(state.breakpoints, name) || hasOwn(MEDIA_VARIANTS, name) ||
        (hasOwn(state.variants, name) && typeof state.variants[name] === "function");
    }

    function variantActive(name, element) {
      if (hasOwn(state.breakpoints, name)) {
        return viewportWidth() >= Number(state.breakpoints[name]);
      }

      if (hasOwn(MEDIA_VARIANTS, name)) {
        return mediaMatches(MEDIA_VARIANTS[name]);
      }

      const matcher = state.variants[name];
      if (typeof matcher !== "function") return false;

      return !!matcher({ element, window: root, state });
    }

    function resolve(meta, element, current) {
      const base = [];
      const active = [];
      meta.hidden = [];
      meta.generated.clear();

      for (const entry of meta.entries) {
        if (typeof entry === "string") {
          base.push(entry);
        } else if (!entry.variants.every(variantKnown)) {
          base.push(entry.token);
        } else {
          meta.hidden.push(entry);
          if (entry.variants.every((name) => variantActive(name, element))) active.push(entry.className);
        }
      }

      const next = new Set(base);
      for (const className of active) {
        if (!next.has(className)) meta.generated.add(className);
        next.add(className);
      }
      const resolved = [...next].join(" ");
      return !meta.hidden.length && base.join(" ") === splitClasses(current).join(" ") ? current : resolved;
    }

    function refreshElement(element) {
      if (!element || element.nodeType !== 1) return;
      const current = element.getAttribute("class");
      if (current === null) {
        state.meta.delete(element);
        return;
      }

      const meta = getMeta(element, current);
      if (!meta.hasRules) return;
      const next = resolve(meta, element, current);
      meta.lastClass = next;
      if (current !== next) element.setAttribute("class", next);
    }

    function refreshTree(rootNode) {
      if (!rootNode || rootNode.nodeType !== 1) return;

      refreshElement(rootNode);
      rootNode.querySelectorAll("[class]").forEach(refreshElement);
    }

    function refreshAncestors(element) {
      let current = element;
      while (current && current.nodeType === 1) {
        refreshElement(current);
        current = current.parentElement;
      }
    }

    function onClassMutation(target) {
      if (target === target.ownerDocument.documentElement) {
        api.refresh();
        return;
      }

      refreshElement(target);
    }

    function updateHover({ target, relatedTarget }, hovered) {
      for (let element = target; element && element.nodeType === 1; element = element.parentElement) {
        if (relatedTarget && relatedTarget.nodeType && element.contains(relatedTarget)) break;
        if (hovered) state.hovered.add(element);
        else state.hovered.delete(element);
        refreshElement(element);
      }
    }

    function observe() {
      if (!hasWindow || state.observer) return;

      state.observer = new root.MutationObserver((mutations) => {
        mutations.forEach((mutation) => {
          if (mutation.type === "attributes" && mutation.attributeName === "class") {
            onClassMutation(mutation.target);
            return;
          }

          mutation.addedNodes.forEach(refreshTree);
        });
      });

      state.observer.observe(root.document.documentElement, {
        attributes: true,
        attributeFilter: ["class"],
        childList: true,
        subtree: true,
      });
    }

    function listen(target, type, handler, options) {
      target.addEventListener(type, handler, options);
      state.listeners.push([target, type, handler, options]);
    }

    function addListeners() {
      const doc = root.document;

      listen(root, "resize", () => api.refresh());
      listen(root, "orientationchange", () => api.refresh());

      listen(doc, "mouseover", (event) => updateHover(event, true));
      listen(doc, "mouseout", (event) => updateHover(event, false));

      listen(doc, "focusin", (event) => refreshAncestors(event.target));
      listen(doc, "focusout", (event) => setTimeout(() => refreshAncestors(event.target), 0));

      const press = (event) => {
        state.active.add(event.target);
        refreshAncestors(event.target);
      };

      const release = () => {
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

      Object.entries(config.breakpoints || {}).forEach(([name, value]) => {
        state.breakpoints[name] = Number(value);
      });

      Object.entries(config.variants || {}).forEach(([name, matcher]) => {
        if (typeof matcher === "function") state.variants[name] = matcher;
      });
    }

    const api = {
      start() {
        if (!hasWindow || state.started) return api;

        state.started = true;
        refreshTree(root.document.documentElement);
        observe();
        addListeners();
        return api;
      },

      stop() {
        if (!state.started) return api;

        state.started = false;
        if (state.observer) state.observer.disconnect();
        state.observer = null;

        state.listeners.forEach(([target, type, handler, options]) => {
          target.removeEventListener(type, handler, options);
        });
        state.listeners = [];
        state.hovered.clear();
        state.active.clear();
        return api;
      },

      refresh() {
        if (hasWindow) refreshTree(root.document.documentElement);
        return api;
      },

      breakpoint(name, value) {
        state.breakpoints[name] = Number(value);
        if (state.started) api.refresh();
        return api;
      },

      variant(name, matcher) {
        if (typeof matcher !== "function") {
          throw new TypeError("Maui.variant(name, matcher) requires a matcher function.");
        }

        state.variants[name] = matcher;
        if (state.started) api.refresh();
        return api;
      },

      defaults() {
        return {
          autoStart: state.autoStart,
          breakpoints: copyBreakpoints(state.breakpoints),
          variants: Object.assign({}, state.variants),
        };
      },

      reset() {
        state.breakpoints = copyBreakpoints(BUILTIN_BREAKPOINTS);
        state.variants = Object.assign({}, builtinVariants);
        state.autoStart = true;
        if (state.started) api.refresh();
        return api;
      },
    };

    applyConfig(root.MauiConfig);

    if (hasWindow && state.autoStart) {
      if (root.document.readyState === "loading") {
        root.document.addEventListener("DOMContentLoaded", () => api.start(), { once: true });
      } else {
        api.start();
      }
    }

    return api;
  }

  const Maui = createMaui();

  if (hasWindow) root.Maui = Maui;
})();
