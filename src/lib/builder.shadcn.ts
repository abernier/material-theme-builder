import { camelCase } from "lodash-es";

import type { BuilderContext } from "./builder";

/**
 * One row of `SHADCN_MAPPING`: a shadcn variable, the M3 token behind it, and,
 * for a state layer, the opacity that token is laid at.
 */
type ShadcnMappingRow = readonly [
  cssVar: `--${string}`,
  m3Token: string,
  opacity?: number,
];

/**
 * shadcn CSS variable → M3 sys-color token mapping.
 *
 * The single source of truth for which M3 token backs which shadcn variable:
 * `toShadcn()` reads it to emit concrete values, `toTailwind({ shadcn: true })`
 * reads it to emit `var()` aliases. Neither can name a variable the other
 * doesn't.
 *
 * Token names are kebab-case (the CSS spelling); the camelCase spelling the
 * scheme objects use is derived from them here, in one place.
 *
 * A third element makes the row an M3 state layer rather than a role: the
 * token, translucent at that opacity -- `0.08` for hover, `0.12` for pressed,
 * as M3 specifies them. That is what `accent` is in shadcn: the background a
 * ghost button or a menu item takes under the pointer, over whatever surface
 * it sits on.
 *
 * Neutral by design: the primary is for what is on, so focus rings, hairlines
 * and secondary buttons stay off it.
 *
 * @see https://ui.shadcn.com/docs/theming#list-of-variables
 * @see https://m3.material.io/foundations/interaction/states/state-layers
 */
export const SHADCN_MAPPING = [
  ["--background", "surface"],
  ["--foreground", "on-surface"],
  ["--card", "surface-container-low"],
  ["--card-foreground", "on-surface"],
  // Menus sit just above the page, not two steps up.
  ["--popover", "surface-container-low"],
  ["--popover-foreground", "on-surface"],
  ["--primary", "primary"],
  ["--primary-foreground", "on-primary"],
  // A secondary button is a neutral step, not a tinted one.
  ["--secondary", "surface-container-high"],
  ["--secondary-foreground", "on-surface"],
  ["--muted", "surface-container"],
  ["--muted-foreground", "on-surface-variant"],
  // The M3 hover state layer.
  ["--accent", "on-surface", 0.08],
  ["--accent-foreground", "on-surface"],
  ["--destructive", "error"],
  // `outline-variant` is too dark for a hairline.
  ["--border", "surface-container-highest"],
  ["--input", "surface-container-highest"],
  // Focus is grey: the primary is for what is on.
  ["--ring", "outline"],
  ["--chart-1", "primary-fixed"],
  ["--chart-2", "secondary-fixed"],
  ["--chart-3", "tertiary-fixed"],
  ["--chart-4", "primary-fixed-dim"],
  ["--chart-5", "secondary-fixed-dim"],
  ["--sidebar", "surface-container-low"],
  ["--sidebar-foreground", "on-surface-variant"],
  ["--sidebar-primary", "primary"],
  ["--sidebar-primary-foreground", "on-primary"],
  // The M3 pressed state layer: the current item stays visibly held.
  ["--sidebar-accent", "on-surface", 0.12],
  ["--sidebar-accent-foreground", "on-surface"],
  ["--sidebar-border", "surface-container-highest"],
  ["--sidebar-ring", "outline"],
] as const satisfies readonly ShadcnMappingRow[];

// Distributes over the union of CSS variable names, stripping each `--`.
type StripDashes<T extends string> = T extends `--${infer Bare}` ? Bare : never;

/** A bare shadcn color variable name, e.g. `primary` or `chart-1`. */
export type ShadcnVarName = StripDashes<(typeof SHADCN_MAPPING)[number][0]>;

/**
 * Concrete shadcn colors, split by mode.
 *
 * Shaped exactly like a shadcn registry item's `cssVars` field, so it can be
 * assigned there without rewriting keys or values.
 */
export type ShadcnTheme = {
  light: Record<ShadcnVarName, string>;
  dark: Record<ShadcnVarName, string>;
};

/**
 * A shadcn registry item carrying the alias mapping, as
 * `toShadcnRegistryItem()` returns it.
 *
 * @see https://ui.shadcn.com/schema/registry-item.json
 */
export type ShadcnRegistryItem = {
  $schema: string;
  name: string;
  type: "registry:theme";
  title: string;
  description: string;
  cssVars: ShadcnTheme;
};

/** Options for `toShadcnRegistryItem()`. */
export type ShadcnRegistryItemOptions = {
  /**
   * Embed this theme's concrete colors as the `var()` fallbacks, so the item
   * also works where nothing declares the M3 custom properties. Off by default
   * — see `buildShadcnRegistryItem()` for why.
   *
   * @default false
   */
  fallback?: boolean;
};

// ─── sRGB → OKLCh ────────────────────────────────────────────────────────
//
// A fixed sRGB → linear → OKLab → OKLCh pipeline, in-repo rather than via a
// color library: the package carries no color dependency beyond Material
// Color Utilities, and this conversion does not warrant one.
//
// @see https://bottosson.github.io/posts/oklab/

function srgbToLinear(channel: number) {
  return channel <= 0.04045
    ? channel / 12.92
    : ((channel + 0.055) / 1.055) ** 2.4;
}

// 3 decimals, trailing zeros trimmed — the precision shadcn's own themes use.
function round(n: number) {
  return String(Number(n.toFixed(3)));
}

function argbToOklch(argb: number, opacity?: number) {
  const r = srgbToLinear(((argb >> 16) & 0xff) / 255);
  const g = srgbToLinear(((argb >> 8) & 0xff) / 255);
  const b = srgbToLinear((argb & 0xff) / 255);

  const l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b);
  const m = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b);
  const s = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b);

  const lightness = 0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s;
  const a = 1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s;
  const bb = 0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s;

  const chroma = Math.hypot(a, bb);
  // atan2(0, 0) is meaningless: an achromatic color has no hue.
  const hue =
    Number(chroma.toFixed(3)) === 0
      ? 0
      : ((Math.atan2(bb, a) * 180) / Math.PI + 360) % 360;

  const channels = `${round(lightness)} ${round(chroma)} ${round(hue)}`;

  // `/ 8%`, the way shadcn's own themes spell a translucent color.
  return opacity === undefined
    ? `oklch(${channels})`
    : `oklch(${channels} / ${round(opacity * 100)}%)`;
}

// ─── Exporter ────────────────────────────────────────────────────────────

// Project one mode's M3 colors onto shadcn's variable set, in oklch.
// The mapping spells M3 tokens kebab-case (the CSS spelling); the merged
// colors key them camelCase. This is the one place that bridges the two.
function toShadcnVars(mergedColors: Record<string, number>) {
  const entries = SHADCN_MAPPING.map((row: ShadcnMappingRow) => {
    const [cssVar, , opacity] = row;

    return [
      cssVar.slice(2),
      argbToOklch(tokenArgb(mergedColors, row), opacity),
    ];
  });

  return Object.fromEntries(entries) as Record<ShadcnVarName, string>;
}

// One mode's color for a mapping row's M3 token, as the merged colors key it.
function tokenArgb(
  mergedColors: Record<string, number>,
  [cssVar, m3Token]: ShadcnMappingRow,
) {
  const argb = mergedColors[camelCase(m3Token)];
  if (argb === undefined) {
    throw new Error(
      `M3 token '${m3Token}' is missing from the scheme, needed by '${cssVar}'. This is likely a bug in the implementation.`,
    );
  }
  return argb;
}

// shadcn's variables pointing at the `--{prefix}-sys-color-*` custom
// properties, keyed by bare variable name. The one place the alias values are
// spelled; both renderings below read it, so the CSS block and the registry
// item cannot disagree about what points where.
//
// `fallbackColors`, one mode's merged colors when given, puts the token's own
// color inside the `var()` as the second argument — what the property resolves
// to where nothing declares the M3 custom properties. The token's, opaque: a
// state layer applies its opacity around the `var()`, fallback included.
function toShadcnAliasVars(
  prefix: string,
  fallbackColors?: Record<string, number>,
) {
  const entries = SHADCN_MAPPING.map((row: ShadcnMappingRow) => {
    const [cssVar, m3Token, opacity] = row;
    const bare = cssVar.slice(2) as ShadcnVarName;
    const property = `--${prefix}-sys-color-${m3Token}`;
    const reference = fallbackColors
      ? `var(${property}, ${argbToOklch(tokenArgb(fallbackColors, row))})`
      : `var(${property})`;

    return [
      bare,
      opacity === undefined ? reference : stateLayer(reference, opacity),
    ];
  });

  return Object.fromEntries(entries) as Record<ShadcnVarName, string>;
}

// A state layer over a `var()`: the token, translucent at `opacity`. Mixing
// with `transparent` in sRGB is the token at that alpha -- what `toShadcn()`
// spells `oklch(... / 8%)` -- and keeps the value following `<Mtb>`.
function stateLayer(reference: string, opacity: number) {
  return `color-mix(in srgb, ${reference} ${round(opacity * 100)}%, transparent)`;
}

/**
 * Generate the shadcn alias block — shadcn's variables pointing at the
 * `--{prefix}-sys-color-*` custom properties `toCss()` / `<Mtb>` emit.
 *
 * The counterpart of `buildShadcn()`: same mapping, but `var()` references
 * rather than concrete values, so the colors follow whichever `<Mtb>` is above
 * them in the tree instead of being frozen at build time. This is what
 * `material-theme-builder/shadcn.css` is generated from, and what
 * `toTailwind({ shadcn: true })` appends.
 *
 * `:root, .dark` rather than one or the other: both modes read the same M3
 * properties, which is where the light/dark split already happened.
 *
 * Each selector is doubled, `:root:root` -- the duplication MDN documents under
 * "Increasing specificity by duplicating selector" -- so the block outranks shadcn's own
 * `:root` and `.dark` on specificity rather than on source order. Order would
 * mean importing this file below shadcn's blocks, which is below other rules,
 * which CSS forbids: a conforming parser drops such an `@import`, and one in
 * the chain already did. Specificity lets the `@import` sit where imports go.
 */
export function buildShadcnAliases(ctx: BuilderContext) {
  const lines = Object.entries(toShadcnAliasVars(ctx.prefix)).map(
    ([name, value]) => `--${name}: ${value};`,
  );

  return `:root:root,\n.dark.dark {\n  ${lines.join("\n  ")}\n}\n`;
}

/**
 * Generate the same alias mapping as `toShadcnAliases()`, shaped as a shadcn
 * registry item — installable with `shadcn add`.
 *
 * Why both: the stylesheet is one `@import`, the registry item is the gesture
 * every other shadcn theme uses — the CLI rewrites the values inside shadcn's
 * existing blocks, in place, so nothing is layered over anything. It is also
 * the only one of the two that can carry fallbacks.
 *
 * The values stay `var()` references, so this is not `toShadcn()` in a
 * wrapper: the colors still follow whichever `<Mtb>` is above them at runtime,
 * where `toShadcn()` freezes them at build time.
 *
 * With `fallback`, this theme's concrete colors go inside those `var()`s as the
 * second argument — so the item keeps following `<Mtb>` where one is mounted,
 * and resolves to these colors where nothing declares the M3 properties, rather
 * than to nothing at all. That is worth having, and it is also why it is off by
 * default: the item the package publishes is generated from an arbitrary source
 * color, so baked fallbacks there would ship one theme nobody asked for. Turn
 * it on when the source color came from the caller — which is what the CLI's
 * `--format registry-item` does.
 *
 * Without `fallback`, `light` and `dark` carry the same values, since both read
 * the same M3 properties — see `buildShadcnAliases()`. The CLI writes each into
 * its own block, so they cannot be collapsed into one; with `fallback` they
 * genuinely differ, each mode falling back to its own colors.
 */
export function buildShadcnRegistryItem(
  ctx: BuilderContext,
  { fallback = false }: ShadcnRegistryItemOptions = {},
): ShadcnRegistryItem {
  const colors = {
    light: ctx.mergedColorsLight,
    dark: ctx.mergedColorsDark,
  };

  // Called once per mode rather than spread from one object: each mode needs
  // its own fallbacks, and a fresh object per call also keeps a caller's
  // mutation of one mode out of the other.
  const vars = (mode: keyof ShadcnTheme) =>
    toShadcnAliasVars(ctx.prefix, fallback ? colors[mode] : undefined);

  return {
    $schema: "https://ui.shadcn.com/schema/registry-item.json",
    name: "material-theme-builder",
    type: "registry:theme",
    title: "Material Theme Builder",
    description: `Points shadcn's CSS variables at the M3 custom properties \`<Mtb>\` emits, so every shadcn component follows whichever theme is above it in the tree.${
      fallback
        ? " Falls back to this theme's own colors where no `<Mtb>` is mounted."
        : ""
    }`,
    cssVars: { light: vars("light"), dark: vars("dark") },
  };
}

/**
 * Generate a shadcn theme — concrete per-mode color values keyed by bare
 * shadcn variable name — from the builder context.
 *
 * The result matches the shape of a shadcn registry item's `cssVars` field,
 * so it can be served as a `registry:theme` or `registry:base` item and
 * installed with the standard `shadcn` CLI.
 *
 * Reads the same merged colors as `toCss()`, so `contrast` — and every other
 * option — lands here exactly as it does there, at full resolution.
 *
 * `customColors` and `prefix` have no effect here: shadcn's variable set is
 * fixed, so no component reads a custom color, and the mapping replaces the
 * prefixed M3 variable names with shadcn ones.
 */
export function buildShadcn(ctx: BuilderContext): ShadcnTheme {
  const { mergedColorsLight, mergedColorsDark } = ctx;

  return {
    light: toShadcnVars(mergedColorsLight),
    dark: toShadcnVars(mergedColorsDark),
  };
}
