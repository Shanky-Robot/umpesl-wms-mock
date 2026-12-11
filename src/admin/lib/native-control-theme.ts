/**
 * Tell the browser which colour scheme its own controls should be drawn in.
 *
 * **The bug this fixes.** A native `<select>` popup is painted by the browser,
 * not by our CSS. Chrome decides light or dark from the `color-scheme` property,
 * which this app never set — so it defaulted to light, painted a white list, and
 * inherited our near-white text onto it. The result was white-on-white: readable
 * only for the highlighted row.
 *
 * Firefox picks a contrasting text colour of its own accord, which is why the
 * same screen looked fine there and the fault seemed intermittent.
 *
 * **Why one rule rather than seven component swaps.** Native `<select>` is used
 * across the admin — the sourcing drawer, stock, locations, reorder rules and
 * suggestions, the data tables, the items list. Replacing each with the design
 * system's Select would be a large refactor of working screens to fix a styling
 * default. `color-scheme` fixes every one of them, and everything added later,
 * because it addresses the cause.
 *
 * It also corrects the other controls the browser draws for us: scrollbars,
 * date and time pickers, and the spinner arrows on number inputs — all of which
 * had the same light-on-dark problem, less visibly.
 *
 * Dark mode is signalled by a `dark` class on `<html>`, so the rule follows it
 * and needs no listener of its own.
 */

const STYLE_ID = "cortex-native-control-theme"

export function applyNativeControlTheme(): void {
  if (typeof document === "undefined") {
    return
  }
  if (document.getElementById(STYLE_ID)) {
    return
  }

  const style = document.createElement("style")
  style.id = STYLE_ID
  style.textContent = `
    /* Light is the default; the dashboard adds .dark to <html> when it flips. */
    :root { color-scheme: light; }
    html.dark { color-scheme: dark; }

    /*
     * color-scheme alone was not enough here. Several of these selects carry an
     * explicit background (\`bg-ui-bg-field\`), and once a select has one Chrome
     * stops inferring the popup's colours from the scheme — it paints the list
     * light and lets our near-white text inherit onto it.
     *
     * So the option rows are stated outright. Literal hex rather than the
     * design tokens on purpose: Chrome resolves option styling in a context
     * where our CSS custom properties are not reliably available, so a var()
     * here silently falls back to nothing.
     */
    html.dark select option,
    html.dark select optgroup {
      background-color: #27272a;
      color: #fafafa;
    }
    html:not(.dark) select option,
    html:not(.dark) select optgroup {
      background-color: #ffffff;
      color: #18181b;
    }
  `
  document.head.appendChild(style)
}
