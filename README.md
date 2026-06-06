# Dialed.gg Color Game Agent 🎨

A Playwright automation agent that scores **50/50** on the [Dialed.gg](https://dialed.gg/color) color memory game (Easy mode).

## Quick Start

**Double-click `run.bat`** — that's it. The agent opens Chrome, plays all 5 rounds, and shows your score.

```
run.bat   ← double-click this
```

Or from a terminal:

```bash
npm install
node agent.js
```

## How It Works

The agent plays all 5 rounds autonomously:

1. **Memorize** — reads the target color from the on-screen swatch element
2. **Match** — converts RGB → HSB, then positions the 3 vertical sliders (Hue, Saturation, Brightness) to the exact values
3. **Submit** — clicks the go button, then advances to the next round via the result screen

## Using Your Own Browser

If you already have Chrome open and want the agent to use YOUR browser:

1. **Close all Chrome windows**
2. **Start Chrome with remote debugging:**
   ```
   "C:\Program Files\Google\Chrome\Application\chrome.exe" --remote-debugging-port=9222
   ```
3. Navigate to https://dialed.gg/color in that Chrome window
4. Run the agent: `node agent.js`

The agent will detect your running Chrome and take over the game tab.

## Requirements

- Node.js 18+
- Google Chrome (optional — agent bundles its own Chromium via Playwright)

## Technical Details

- **Slider control**: Uses Playwright's `page.mouse` + JS-dispatched `PointerEvent` with `aria-valuenow` backup to reliably set React state
- **Slider directions**: Hue is `top=0 → bottom=max`; Saturation & Brightness are `top=max → bottom=0`
- **Color extraction**: Reads CSS `background-color` from the memorization swatch, filtering out lingering result-screen swatches via `el.closest('[class*="RoundResult"]')`
- **Round transitions**: Clicks `[class*="RoundResult"][class*="goBtn"]` to advance after each round

## Files

| File | Description |
|------|-------------|
| `agent.js` | Main Playwright automation script |
| `color-utils.js` | HSB ↔ RGB conversion utilities |
| `run.bat` | Double-click to launch (Windows) |
| `package.json` | Node.js project config |
