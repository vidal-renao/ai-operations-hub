# ADR-003 — Design direction: the operations cockpit

**Status:** ACCEPTED · **Date:** 2026-07-07 · **Owner:** Design lead · **Task:** T-0907

## Context

The 2026-07-07 audit found the visual layer was *coherent but partly inert*: a deliberate token
system existed in `design/tokens.json`, yet the flagship surface (dashboard) was an M2-era stub and
— critically — **the intended typefaces were not actually rendering**. `next/font` loaded Public Sans
under a hashed family exposed only via `var(--font-sans)`, while Tailwind's `font-sans` referenced the
literal string `'Public Sans'`; the two never met, so the whole app fell back to `system-ui`. IBM Plex
Mono was never loaded at all. The design wasn't templated — it was unfinished plumbing.

The brief already pins the direction, so per the design method we follow it exactly rather than
spending freedom on a generic default (no cream-serif-terracotta, no acid-on-black, no broadsheet).

## Decision — make the existing direction explicit and real

**Subject & job.** AI Operations Hub is an *operations cockpit*: one console where a hotel, an MSP and
a law firm watch the state of their operation and act with confidence. The register is a calm control
room, not a marketing page. Trust surfaces (audit, RBAC, AI grounding) are first-class.

**Palette (from `design/tokens.json`).** Near-black `ink #0B0E14` shell + a cool slate scale for
surfaces; a single **teal-green primary `#0E7C66`** for action; a **violet AI accent `#7C5CFF`** that
means exactly one thing — *this is the AI layer* — so Copilot/workflows/agents read as a distinct
system wherever they appear. Amber = warning, mint = success. Two accents, each with a fixed meaning;
everything else stays quiet.

**Type.** Display/body **Public Sans**; data/mono **IBM Plex Mono**. Mono is not decorative — it marks
machine identity (ticket numbers, audit actions, entity ids, run ids), so the eye learns "monospace =
a system fact." Metrics use tabular numerals so figures align like an instrument readout.

**Layout signature.** The dark left rail is the cockpit frame; content sits on a light `surface`. The
memorable element is the **dual-accent status language** (teal for operational, violet for AI) carried
consistently across shell, dashboard widgets, and module screens — not decoration, it encodes what a
thing *is*.

**Motion.** Minimal and functional (hover/focus feedback, no ambient animation); `prefers-reduced-motion`
fully honored.

## Changes shipped with this ADR

- `apps/web/src/app/layout.tsx`: load **Public Sans + IBM Plex Mono** via `next/font`, expose
  `--font-sans` / `--font-mono`.
- `apps/web/tailwind.config.ts`: `font-sans`/`font-mono` → `var(--font-*)` with token fallbacks, so
  the intended type renders **across the whole app** (shell, dashboard, ITSM, AI, marketplace, gate).
- `globals.css`: quality floor — visible `:focus-visible` ring in the primary colour, a `.tabular`
  numerals utility, and a `prefers-reduced-motion` guard.
- Dashboard metrics rendered with `.tabular`.

## Quality floor (non-negotiable)

Responsive down to mobile, visible keyboard focus, reduced-motion respected, tokens only (no hardcoded
hex in components). These hold for every new screen.

## Consequences

- One font/token fix upgrades the typography of every page at once — highest impact, lowest risk.
- The violet/teal meaning is now a documented contract; future modules must honour it.
- Full per-screen art direction (bespoke module heroes, richer empty states) is intentionally out of
  scope here; this ADR makes the system real and consistent first.
