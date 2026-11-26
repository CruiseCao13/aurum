# Aurum — Design System
Status: initial requirements, visual tokens provisional. Less, but better.

## Brand
Aurum means gold. Clarity. Discipline. Growth. Apple Human Interface Guidelines (https://developer.apple.com/design/human-interface-guidelines/) are the reference for hierarchy, navigation, motion, typography, accessible controls and responsiveness; learn principles, do not impersonate Apple or copy proprietary assets. Primary reference patterns: Stocks (charts), Health (progressive disclosure), Wallet (accounts), Settings (grouped rows). No generic admin-dashboard aesthetic.

## Themes
Appearance options: System (follows OS light/dark), Light, Dark, Aurum. Three complete palettes, not just an accent toggle. Aurum uses restrained champagne gold (initial accent #C8AC76 on dark surfaces), dark neutral backgrounds, warm highlights. Avoid large shiny gold areas. Light: clean whites and subtle neutral separators. Dark: near-black, legible neutral surfaces. Use semantic colors for gains/losses/errors, with text/signs so color is never sole cue. Derive accessible contrast variants and test every theme. Theme applies instantly across charts, dialogs, inputs, menus and navigation, persists per user and avoids initial flash.

## Layout and hierarchy
Mobile first, respect safe areas and viewport changes. Five destinations, with Capture easy to reach. One primary headline and visualization per overview; secondary sections use clean lists, subtle separators and generous breathing room. Show details only when requested. No grid of redundant KPI cards, unnecessary gradients, stacked charts, decorative charts, dense homepage tables or verbose copy. Desktop can use sidebar and more space without adding clutter. Maintain consistent baseline and alignment. Never clip currency values or Chinese/English labels. Use responsive reflow rather than shrinking text.

## Typography and numbers
Prefer system font stacks; do not bundle restricted Apple fonts. Large prominent net worth, restrained metadata, tabular numeric alignment. Format original and converted currencies with locale-aware Intl APIs; distinguish SGD/USD/CNY where ambiguous. Use concise labels and signed changes. Avoid fake precision and unnecessary decimals for summaries; detailed values remain available.

## Interaction
Native-feeling navigation, predictable back behavior, visible focus, 44 CSS px target minimum for key controls, accessible labels, keyboard navigation and reduced-motion preference. Clear press/hover/focus/disabled/loading states, avoid needless animations. Confirm destructive actions, provide undo when appropriate. Data refresh must not flash entire screen, move controls or block input. Preserve navigation, filters and scroll position where practical. Charts support range changes, touch exploration and full-screen detail; don't depend on iOS browser fullscreen API. Provide accessible text summary.

## Localization and preferences
System locale plus explicit Simplified Chinese and English; complete localization including errors, empty states and date/number formatting. User-selectable base currency independently of language/theme. Persist preferences; no untranslated keys, overflowing labels or confusing currency conversion. Privacy mode conceals financial amounts throughout, including previews where possible.

## Screen-specific guidance
Overview: date or concise heading, net worth, change, one trend chart, simple asset breakdown and monthly summary. Assets: clear account rows and drill-down. Capture: one prominent entry point, upload/quick entry, minimal fields, review before posting. Markets: concise watchlist and combined holdings, timestamps and data status, no gamified notifications. Settings: grouped list rows for appearance, language, currency, privacy, connectors, security, backup/export, feedback. Login: calm branded screen, no unnecessary fields or marketing.

## Quality gates
Targets (not measured results): visible input feedback within 100 ms; ordinary local interactions ~200 ms; cached navigation ~300 ms; cold startup usable ~2 s on defined test device/network; smooth scrolling and reduced-motion support. Measure under documented conditions, distinguish local feedback from remote response. Test narrow mobile, modern iPhone viewport, tablet and desktop, light/dark/gold, Chinese/English, large text and no-data/error/offline/stale cases. Visual snapshots and manual review of actual renders; automated tests cannot alone certify subjective quality. Use real user acceptance before locking visual direction.
