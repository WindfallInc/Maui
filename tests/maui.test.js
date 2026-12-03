import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { pathToFileURL } from "node:url";
import { resolve } from "node:path";
import { JSDOM } from "jsdom";

const moduleUrl = pathToFileURL(resolve("src/maui.js")).href;
let importId = 0;

function setViewport(window, width, height = 768) {
  Object.defineProperty(window, "innerWidth", {
    configurable: true,
    value: width,
  });
  Object.defineProperty(window, "innerHeight", {
    configurable: true,
    value: height,
  });
}

function installMatchMedia(window) {
  window.matchMedia = (query) => {
    const listeners = new Set();
    const media = {
      media: query,
      get matches() {
        if (query.includes("min-width")) {
          const match = query.match(/min-width:\s*(\d+)px/);
          return match ? window.innerWidth >= Number(match[1]) : false;
        }
        if (query.includes("orientation: landscape")) return window.innerWidth >= window.innerHeight;
        if (query.includes("orientation: portrait")) return window.innerHeight > window.innerWidth;
        if (query.includes("prefers-reduced-motion: no-preference")) return true;
        if (query.includes("prefers-reduced-motion: reduce")) return false;
        if (query.includes("pointer: fine")) return true;
        if (query.includes("pointer: coarse")) return false;
        return false;
      },
      addEventListener: (_type, listener) => listeners.add(listener),
      removeEventListener: (_type, listener) => listeners.delete(listener),
      addListener: (listener) => listeners.add(listener),
      removeListener: (listener) => listeners.delete(listener),
      dispatch: () => listeners.forEach((listener) => listener(media)),
    };
    return media;
  };
}

async function setup(html, options = {}) {
  const dom = new JSDOM(`<!doctype html><html><body>${html}</body></html>`, {
    pretendToBeVisual: true,
    url: "http://localhost/",
  });

  setViewport(dom.window, options.width || 500, options.height || 768);
  installMatchMedia(dom.window);

  if (options.config) dom.window.MauiConfig = options.config;

  globalThis.window = dom.window;
  globalThis.document = dom.window.document;

  const Maui = (await import(`${moduleUrl}?case=${importId++}`)).default;
  dom.window.document.dispatchEvent(new dom.window.Event("DOMContentLoaded", { bubbles: true }));
  await tick();

  return { dom, window: dom.window, document: dom.window.document, Maui };
}

async function tick() {
  await new Promise((resolveTick) => setTimeout(resolveTick, 0));
}

function cleanup(context) {
  context.Maui.stop();
  context.dom.window.close();
  delete globalThis.window;
  delete globalThis.document;
}

test("preserves base classes and removes inactive variant tokens", async () => {
  const context = await setup('<h1 id="title" class="padding blue red::md">Header</h1>', {
    width: 500,
  });

  assert.equal(context.document.getElementById("title").className, "padding blue");
  cleanup(context);
});

test("activates breakpoint variants with min-width behavior", async () => {
  const context = await setup('<h1 id="title" class="padding blue red::md orange::lg">Header</h1>', {
    width: 1100,
  });

  assert.equal(context.document.getElementById("title").className, "padding blue red orange");
  cleanup(context);
});

test("activates stacked variants only when every variant matches", async () => {
  const context = await setup(
    '<button id="button" class="button -orange shadow::hover -orange-700::md::hover">Click</button>',
    { width: 500 }
  );
  const button = context.document.getElementById("button");

  assert.equal(button.className, "button -orange");
  button.dispatchEvent(new context.window.MouseEvent("mouseover", { bubbles: true }));
  assert.equal(button.className, "button -orange shadow");

  setViewport(context.window, 800);
  context.window.dispatchEvent(new context.window.Event("resize"));
  assert.equal(button.className, "button -orange shadow -orange-700");

  button.dispatchEvent(new context.window.MouseEvent("mouseout", { bubbles: true }));
  assert.equal(button.className, "button -orange");
  cleanup(context);
});

test("toggles a link's hover class when the pointer enters and leaves a child", async () => {
  const context = await setup('<a href="/events" class="button -orange -orange-700::hover"><span>See events</span></a>');
  const link = context.document.querySelector("a");
  const label = link.firstElementChild;
  const mouse = (target, type, relatedTarget) =>
    target.dispatchEvent(new context.window.MouseEvent(type, { bubbles: true, relatedTarget }));

  assert.equal(link.className, "button -orange");
  mouse(label, "mouseover");
  assert.equal(link.className, "button -orange -orange-700");
  mouse(label, "mouseout", link);
  mouse(link, "mouseover", label);
  assert.equal(link.className, "button -orange -orange-700");
  mouse(link, "mouseout");
  assert.equal(link.className, "button -orange");
  cleanup(context);
});

test("keeps literal Orca grid classes and toggles a single-colon class", async () => {
  const context = await setup('<div class="row:grid md:six sm:twelve md:six::hover lg:six::hover"></div>');
  const grid = context.document.body.firstElementChild;

  assert.equal(grid.className, "row:grid md:six sm:twelve");
  grid.dispatchEvent(new context.window.MouseEvent("mouseover", { bubbles: true }));
  assert.equal(grid.className, "row:grid md:six sm:twelve lg:six");
  grid.dispatchEvent(new context.window.MouseEvent("mouseout", { bubbles: true }));
  assert.equal(grid.className, "row:grid md:six sm:twelve");
  cleanup(context);
});

test("leaves unknown and malformed variant tokens intact", async () => {
  const classes = "button red::unknown red::hover::missing ::hover red:: red:::hover red::::hover red::toString";
  const context = await setup(`<button class="${classes}">Click</button>`);
  const button = context.document.querySelector("button");

  button.dispatchEvent(new context.window.MouseEvent("mouseover", { bubbles: true }));
  assert.equal(button.className, classes);
  cleanup(context);
});

test("resolves dark and light variants from the document element", async () => {
  const context = await setup('<p id="theme" class="blue::light white::dark">Theme</p>');
  const theme = context.document.getElementById("theme");

  assert.equal(theme.className, "blue");
  context.document.documentElement.classList.add("dark");
  await tick();
  assert.equal(theme.className, "white");
  cleanup(context);
});

test("resolves hover, focus, active, and disabled state variants", async () => {
  const context = await setup(
    '<button id="button" class="button shadow::hover outline::focus orange::active white::disabled">Click</button><button id="disabled" class="button white::disabled" disabled>Disabled</button>'
  );
  const button = context.document.getElementById("button");
  const disabled = context.document.getElementById("disabled");

  assert.equal(button.className, "button");
  assert.equal(disabled.className, "button white");

  button.dispatchEvent(new context.window.MouseEvent("mouseover", { bubbles: true }));
  assert.equal(button.className, "button shadow");

  button.focus();
  button.dispatchEvent(new context.window.FocusEvent("focusin", { bubbles: true }));
  assert.equal(button.className, "button shadow outline");

  button.dispatchEvent(new context.window.MouseEvent("mousedown", { bubbles: true }));
  assert.equal(button.className, "button shadow outline orange");

  context.document.dispatchEvent(new context.window.MouseEvent("mouseup", { bubbles: true }));
  assert.equal(button.className, "button shadow outline");
  cleanup(context);
});

test("registers custom breakpoints and variants and refreshes after start", async () => {
  const context = await setup('<div id="box" class="box wide::xxl high::tall">Box</div>', {
    width: 900,
  });
  const box = context.document.getElementById("box");

  assert.equal(box.className, "box wide::xxl high::tall");
  context.Maui.breakpoint("xxl", 800);
  assert.equal(box.className, "box high::tall wide");

  context.Maui.variant("tall", () => true);
  assert.equal(box.className, "box wide high");
  context.Maui.reset();
  assert.equal(box.className, "box wide::xxl high::tall");
  cleanup(context);
});

test("honors autoStart false until start is called", async () => {
  const context = await setup('<div id="box" class="box wide::md">Box</div>', {
    width: 900,
    config: { autoStart: false },
  });
  const box = context.document.getElementById("box");

  assert.equal(box.className, "box wide::md");
  context.Maui.start();
  assert.equal(box.className, "box wide");
  cleanup(context);
});

test("stop removes automatic listeners while refresh still resolves manually", async () => {
  const context = await setup('<div id="box" class="box wide::md">Box</div>', {
    width: 500,
  });
  const box = context.document.getElementById("box");

  context.Maui.stop();
  setViewport(context.window, 900);
  context.window.dispatchEvent(new context.window.Event("resize"));
  assert.equal(box.className, "box");

  context.Maui.refresh();
  assert.equal(box.className, "box wide");
  cleanup(context);
});

test("mutation observer resolves added elements and class changes", async () => {
  const context = await setup("<div id=\"root\"></div>", { width: 900 });
  const root = context.document.getElementById("root");
  const box = context.document.createElement("div");

  box.id = "box";
  box.className = "box wide::md";
  root.append(box);
  await tick();

  assert.equal(box.className, "box wide");

  box.className = "box shadow::hover";
  await tick();
  assert.equal(box.className, "box");
  box.dispatchEvent(new context.window.MouseEvent("mouseover", { bubbles: true }));
  assert.equal(box.className, "box shadow");
  box.dispatchEvent(new context.window.MouseEvent("mouseout", { bubbles: true }));
  assert.equal(box.className, "box");
  cleanup(context);
});

test("keeps hover rules after ordinary class edits without adopting generated classes", async () => {
  const context = await setup('<div class="box md:six::hover"></div>');
  const box = context.document.body.firstElementChild;
  const mouse = (type) => box.dispatchEvent(new context.window.MouseEvent(type, { bubbles: true }));

  mouse("mouseover");
  assert.equal(box.className, "box md:six");
  box.classList.add("row:grid", "shadow::hover");
  await tick();
  assert.deepEqual(new Set(box.classList), new Set(["box", "row:grid", "md:six", "shadow"]));
  mouse("mouseout");
  assert.equal(box.className, "box row:grid");
  mouse("mouseover");
  assert.deepEqual(new Set(box.classList), new Set(["box", "row:grid", "md:six", "shadow"]));
  cleanup(context);
});

test("does not loop endlessly while resolving class mutations", async () => {
  const context = await setup('<div id="box" class="box wide::md">Box</div>', {
    width: 900,
    config: { autoStart: false },
  });
  const box = context.document.getElementById("box");
  let mutations = 0;
  const observer = new context.window.MutationObserver((records) => {
    mutations += records.filter((record) => record.attributeName === "class").length;
  });

  observer.observe(box, { attributes: true, attributeFilter: ["class"] });
  context.Maui.start();
  await tick();
  await tick();

  assert.equal(box.className, "box wide");
  assert.ok(mutations <= 2);

  observer.disconnect();
  cleanup(context);
});

for (const bundle of ["maui.js", "dist/maui.js", "maui.min.js"]) {
  test(`${bundle} auto-starts and resolves class-first variants as a classic script`, () => {
    const script = readFileSync(new URL(`../${bundle}`, import.meta.url), "utf8");
    const { window } = new JSDOM(
      '<a href="/events" class="button -orange -orange-700::hover row:grid md:six::md::hover">See events</a>',
      { runScripts: "outside-only" }
    );
    try {
      setViewport(window, 500);
      window.eval(script);
      window.document.dispatchEvent(new window.Event("DOMContentLoaded"));
      const link = window.document.querySelector("a");
      assert.equal(link.className, "button -orange row:grid");

      link.dispatchEvent(new window.MouseEvent("mouseover", { bubbles: true }));
      assert.equal(link.className, "button -orange row:grid -orange-700");
      setViewport(window, 800);
      window.dispatchEvent(new window.Event("resize"));
      assert.equal(link.className, "button -orange row:grid -orange-700 md:six");

      link.dispatchEvent(new window.MouseEvent("mouseout", { bubbles: true }));
      assert.equal(link.className, "button -orange row:grid");
    } finally {
      window.Maui?.stop();
      window.close();
    }
  });
}
