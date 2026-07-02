# Maui

Maui is a lightweight zero-config JavaScript variant engine. It lets you write responsive, state-based, and environment-based variants directly in the normal HTML `class` attribute.

```html
<script src="maui.js"></script>

<button class="button blue md:red hover:shadow md:hover:orange dark:white">
  Click me
</button>
```

Maui reads class tokens that contain `:`, removes those variant tokens from the live DOM class list, and adds the resolved class names when their variants are active.

It does not generate CSS. It does not require a build step, npm, configuration, custom attributes, Tailwind, Orca, or any other CSS framework.

## Why Maui Exists

CSS frameworks made variant syntax feel natural: `md:`, `hover:`, `dark:`, and stacked forms like `md:hover:` are easy to read. Maui brings that authoring style to plain HTML and any CSS class names you already have.

You write variants where classes already live. Maui makes the DOM class list look like the variant rules were resolved by CSS.

## Zero-Config Usage

```html
<link rel="stylesheet" href="styles.css">
<script src="https://cdn.jsdelivr.net/gh/WindfallInc/Maui/maui.min.js"></script>

<h1 class="padding blue md:red lg:orange">
  Header
</h1>
```

At small sizes the rendered class list is:

```html
<h1 class="padding blue">Header</h1>
```

At `md` and larger:

```html
<h1 class="padding blue red">Header</h1>
```

At `lg` and larger:

```html
<h1 class="padding blue red orange">Header</h1>
```

Breakpoints are min-width, just like common CSS media-query variants. If multiple variants resolve, Maui preserves class order and lets normal CSS decide the visual result.

## Class Syntax

Use normal classes normally:

```html
<div class="card blue padding">...</div>
```

Add a variant by prefixing a class with `variant:`:

```html
<div class="card md:wide hover:shadow">...</div>
```

Stack variants by chaining them:

```html
<button class="button blue md:red hover:shadow md:hover:orange dark:white">
  Click me
</button>
```

That means:

- `blue` is always present.
- `red` is present at `md` and larger.
- `shadow` is present while hovered.
- `orange` is present only at `md` and larger while hovered.
- `white` is present when `html` has the `dark` class.

## Default Variants

Default breakpoints:

```js
{
  sm: 640,
  md: 768,
  lg: 1024,
  xl: 1280,
  "2xl": 1536
}
```

Supported variants:

- `sm`, `md`, `lg`, `xl`, `2xl`: active at min-width.
- `hover`: active while the element is hovered.
- `focus`: active when the element has focus.
- `focus-within`: active when the element or a child has focus.
- `active`: active while the element is being pressed.
- `disabled`: active when the element has `disabled` or `aria-disabled="true"`.
- `dark`: active when `document.documentElement` has class `dark`.
- `light`: active when `document.documentElement` does not have class `dark`.
- `landscape`, `portrait`: active for matching orientation media queries.
- `touch`: active for coarse pointer devices.
- `mouse`: active for fine pointer devices.
- `motion-safe`: active when reduced motion is not requested.
- `motion-reduce`: active when reduced motion is requested.
- `print`: active for print media.

## Custom Breakpoints

Pre-load config:

```html
<script>
  window.MauiConfig = {
    breakpoints: {
      md: 800,
      xxl: 1440
    }
  };
</script>
<script src="maui.js"></script>
```

Post-load API:

```html
<script src="maui.js"></script>
<script>
  Maui.breakpoint("xxl", 1440);
  Maui.refresh();
</script>
```

Custom breakpoints merge with the defaults. If Maui has already started, adding or changing a breakpoint refreshes the page automatically.

## Custom Variants

Pre-load config:

```html
<script>
  window.MauiConfig = {
    variants: {
      tall: function () {
        return window.innerHeight > 900;
      }
    }
  };
</script>
<script src="maui.js"></script>
```

Post-load API:

```html
<script src="maui.js"></script>
<script>
  Maui.variant("tall", function () {
    return window.innerHeight > 900;
  });
</script>
```

Then use it like any built-in variant:

```html
<div class="panel tall:spacious">...</div>
```

Custom matchers receive a context object:

```js
Maui.variant("open", function ({ element }) {
  return element.getAttribute("aria-expanded") === "true";
});
```

## Browser Usage

Load Maui and start writing variants. It auto-starts by default.

```html
<script src="https://cdn.jsdelivr.net/gh/WindfallInc/Maui/maui.min.js"></script>
```

To prevent auto-start:

```html
<script>
  window.MauiConfig = { autoStart: false };
</script>
<script src="maui.js"></script>
<script>
  Maui.start();
</script>
```

Available browser API:

```js
Maui.start();
Maui.stop();
Maui.refresh();
Maui.breakpoint("xxl", 1440);
Maui.variant("tall", function () {
  return window.innerHeight > 900;
});
Maui.defaults();
Maui.reset();
```

`Maui.defaults()` returns a copy of the current settings. `Maui.reset()` restores built-in defaults.

## ESM Usage

```js
import Maui from "./src/maui.js";

Maui.breakpoint("xxl", 1440);
Maui.variant("tall", () => window.innerHeight > 900);
Maui.refresh();
```

The ESM build also exposes `window.Maui` when imported in a browser.
