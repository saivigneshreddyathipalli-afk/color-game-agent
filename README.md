# Dialed.gg Color Game Agent 🎨

A Playwright automation agent that scores **50/50** on the [Dialed.gg](https://dialed.gg/color) color memory game (Easy mode).

## How It Works

The agent plays all 5 rounds autonomously:

1. **Memorize** — reads the target color from the on-screen swatch element
2. **Match** — converts RGB → HSB, then positions the 3 vertical sliders (Hue, Saturation, Brightness) to the exact values
3. **Submit** — clicks the go button, then advances to the next round via the result screen

## Setup

```bash
git clone <your-repo-url>
cd color-agent
npm install
```

## Usage

```bash
node agent.js
```

A Chromium browser window will open. Watch the agent play through all 5 rounds automatically.

## Requirements

- Node.js 18+
- npm

## Technical Details

- **Slider control**: Uses Playwright's `page.mouse` + JS-dispatched `PointerEvent` with `aria-valuenow` backup to reliably set React state
- **Slider directions**: Hue is `top=0 → bottom=max`; Saturation & Brightness are `top=max → bottom=0` (determined empirically)
- **Color extraction**: Reads CSS `background-color` from the memorization swatch element, filtering out lingering result-screen swatches via `el.closest('[class*="RoundResult"]')`
- **Round transitions**: After submitting, clicks `[class*="RoundResult"][class*="goBtn"]` to advance to the next round

## Files

| File | Description |
|------|-------------|
| `agent.js` | Main Playwright automation script |
| `color-utils.js` | HSB ↔ RGB conversion utilities |
| `package.json` | Node.js project config |
