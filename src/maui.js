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
  return (value || "").trim().split(/\s+/).filter(Boolean);
}

function unique(tokens) {
  return tokens.filter((token, index) => tokens.indexOf(token) === index);
}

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

  function parse(source) {
    const base = [];
    const rules = [];

    splitClasses(source).forEach((token) => {
      if (!token.includes(":")) {
        base.push(token);
        return;
      }

      const parts = token.split(":").filter(Boolean);
      const className = parts.pop();

      if (!className || parts.length === 0) return;
      rules.push({ token, variants: parts, className });
    });

    return { source, base, rules, lastClass: null };
  }

  function getMeta(element) {
    const current = element.getAttribute("class") || "";
    const existing = state.meta.get(element);

    if (existing && (current === existing.source || current === existing.lastClass)) {
      return existing;
    }

    const parsed = parse(current);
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

    const matcher = state.variants[name];
    if (typeof matcher !== "function") return false;

    return !!matcher({ element, window: root, state });
  }

  function ruleActive(rule, element) {
    return rule.variants.every((name) => variantActive(name, element));
  }

  function resolve(element) {
    const meta = getMeta(element);
    const next = meta.base.slice();

    meta.rules.forEach((rule) => {
      if (ruleActive(rule, element)) next.push(rule.className);
    });

    return unique(next).join(" ");
  }

  function refreshElement(element) {
    if (!element || element.nodeType !== 1 || !element.hasAttribute("class")) return;

    const next = resolve(element);
    const current = element.getAttribute("class") || "";

    if (current === next) return;

    const meta = state.meta.get(element);
    if (meta) meta.lastClass = next;
    element.setAttribute("class", next);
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

    listen(doc, "mouseover", (event) => {
      state.hovered.add(event.target);
      refreshAncestors(event.target);
    });

    listen(doc, "mouseout", (event) => {
      if (event.relatedTarget && event.target.contains(event.relatedTarget)) return;
      state.hovered.delete(event.target);
      refreshAncestors(event.target);
    });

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

export { Maui };
export default Maui;
