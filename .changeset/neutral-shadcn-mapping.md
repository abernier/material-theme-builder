---
"material-theme-builder": minor
---

Change the default shadcn mapping (`shadcn.css`, `registry-item.json`, `toShadcn()`, `toShadcnAliases()`, `toShadcnRegistryItem()`, `toTailwind({ shadcn: true })`) to a neutral one: surfaces and outlines for chrome, the primary only for what is on.

- `--popover`: `surface-container-low` (was `surface-container-high`).
- `--secondary` / `--secondary-foreground`: `surface-container-high` / `on-surface` (was `secondary-container` / `on-secondary-container`).
- `--muted`: `surface-container` (was `surface-container-highest`).
- `--border`, `--sidebar-border`, `--input`: `surface-container-highest` (was `outline-variant` / `outline`).
- `--ring`, `--sidebar-ring`: `outline` (was `primary`).
- `--accent` / `--accent-foreground`: `on-surface` at 8%, the M3 hover state layer / `on-surface` (was `secondary-container` / `on-secondary-container`).
- `--sidebar-accent` / `--sidebar-accent-foreground`: `on-surface` at 12%, the M3 pressed state layer / `on-surface` (was `secondary-container` / `on-secondary-container`).
- `--sidebar-foreground`: `on-surface-variant` (was `on-surface`).

The state layers are emitted as `color-mix(in srgb, var(--md-sys-color-on-surface) 8%, transparent)` in the aliases and as `oklch(... / 8%)` in `toShadcn()`. `accent` and `sidebar-accent` are now translucent: where one was used as a solid fill over other content, that content shows through. To keep the previous look, override those variables after importing `shadcn.css`.
