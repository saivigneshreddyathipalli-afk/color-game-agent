const { chromium } = require('playwright');
const { rgbToHsb, hsbToRgb } = require('./color-utils');

function sleep(ms) {
  return new Promise(r => setTimeout(r, ms));
}

async function logAndScreenshot(page, label) {
  console.log(`[SCREENSHOT] ${label}`);
  await page.screenshot({ path: `debug-${label.replace(/[^a-z0-9]/gi, '-')}.png` }).catch(() => {});
}

async function extractTargetColor(page) {
  return await page.evaluate(() => {
    const root = document.getElementById('__next');
    if (root) {
      const fiberKey = Object.keys(root).find(k => k.startsWith('__reactFiber$'));
      if (fiberKey) {
        let result = null;
        let seen = new Set();
        function walk(fiber, depth) {
          if (!fiber || depth > 300 || result || seen.has(fiber)) return;
          seen.add(fiber);
          let state = fiber.memoizedState;
          while (state && !result) {
            try {
              const v = state.queue?.lastRenderedState;
              if (v && typeof v === 'object' && v !== null) {
                if ('h' in v && 's' in v && 'b' in v) {
                  const h = v.h, s = v.s, b = v.b;
                  if (typeof h === 'number' && typeof s === 'number' && typeof b === 'number' && h >= 0 && h <= 360 && s >= 0 && s <= 100 && b >= 0 && b <= 100) {
                    result = { h: Math.round(h), s: Math.round(s), b: Math.round(b), source: 'react' };
                    return;
                  }
                }
                if (Array.isArray(v)) {
                  for (const item of v) {
                    if (item && typeof item === 'object' && 'h' in item && 's' in item && 'b' in item) {
                      const h = item.h, s = item.s, b = item.b;
                      if (typeof h === 'number' && typeof s === 'number' && typeof b === 'number' && h >= 0 && h <= 360 && s >= 0 && s <= 100 && b >= 0 && b <= 100) {
                        result = { h: Math.round(h), s: Math.round(s), b: Math.round(b), source: 'react' };
                        return;
                      }
                    }
                  }
                }
              }
            } catch { }
            state = state.next;
          }
          if (!result) walk(fiber.child, depth + 1);
          if (!result) walk(fiber.sibling, depth + 1);
        }
        walk(root[fiberKey], 0);
        if (result) return result;
      }
    }

    const allSwatches = document.querySelectorAll('[class*="swatch"], [class*="Stimulus"]');
    let best = null;
    let bestArea = 0;
    for (const el of allSwatches) {
      if (el.closest('[class*="RoundResult"]')) continue;
      const bg = window.getComputedStyle(el).backgroundColor;
      const m = bg.match(/rgb\((\d+),\s*(\d+),\s*(\d+)\)/);
      if (!m) continue;
      const r = +m[1], g = +m[2], b = +m[3];
      if ((r > 245 && g > 245 && b > 245) || (r < 10 && g < 10 && b < 10)) continue;
      const rect = el.getBoundingClientRect();
      const area = rect.width * rect.height;
      if (area > bestArea) {
        bestArea = area;
        best = { r, g, b };
      }
    }
    if (best) return { ...best, source: 'css' };
    return null;
  });
}

async function findSliderInfos(page) {
  return await page.evaluate(() => {
    return Array.from(document.querySelectorAll('[role="slider"]'))
      .filter(el => {
        const label = el.getAttribute('aria-label') || '';
        return !label.toLowerCase().includes('volume');
      })
      .map(el => {
        const r = el.getBoundingClientRect();
        return {
          x: r.x, y: r.y, w: r.width, h: r.height,
          min: parseFloat(el.getAttribute('aria-valuemin') || '0'),
          max: parseFloat(el.getAttribute('aria-valuemax') || '360'),
          now: parseFloat(el.getAttribute('aria-valuenow') || '0'),
          label: el.getAttribute('aria-label') || '',
        };
      });
  });
}

async function setSlider(page, sliderIndex, targetValue) {
  const sliders = await findSliderInfos(page);
  if (sliderIndex >= sliders.length) return false;

  const s = sliders[sliderIndex];
  const maxVal = s.max;
  const isHue = s.label.toLowerCase().includes('hue');

  const cx = Math.round(s.x + s.w / 2);
  let targetY;

  if (isHue) {
    targetY = Math.round(s.y + (targetValue / maxVal) * s.h);
  } else {
    targetY = Math.round(s.y + (1 - targetValue / maxVal) * s.h);
  }

  console.log(`  Slider[${sliderIndex}] (${s.label}): ${s.now} → ${targetValue}/${maxVal} at (${cx},${targetY})`);

  await page.mouse.move(cx, targetY, { steps: 5 });
  await sleep(15);
  await page.mouse.down();
  await sleep(10);
  await page.mouse.move(cx + 1, targetY, { steps: 3 });
  await sleep(10);
  await page.mouse.up();
  await sleep(30);

  await page.evaluate(({ idx, val, cxPos, cyPos }) => {
    const slider = document.querySelectorAll('[role="slider"]')[idx];
    if (!slider) return;
    const opts = {
      clientX: cxPos, clientY: cyPos,
      bubbles: true, cancelable: true,
      pointerId: 1, pointerType: 'mouse',
      isPrimary: true, buttons: 1, button: 0,
      pressure: 0.5, width: 1, height: 1,
    };
    slider.dispatchEvent(new PointerEvent('pointerdown', opts));
    slider.dispatchEvent(new PointerEvent('pointermove', { ...opts, clientX: cxPos + 1 }));
    slider.dispatchEvent(new PointerEvent('pointerup', opts));
    slider.setAttribute('aria-valuenow', String(Math.round(val)));
    slider.dispatchEvent(new Event('input', { bubbles: true }));
    slider.dispatchEvent(new Event('change', { bubbles: true }));
  }, { idx: sliderIndex, val: targetValue, cxPos: cx, cyPos: targetY });

  await sleep(50);

  const final = await findSliderInfos(page);
  if (sliderIndex < final.length) {
    console.log(`  → now: ${final[sliderIndex].now} (target: ${targetValue})`);
  }
  return true;
}

async function findGamePage(browser) {
  const pages = browser.contexts()[0]?.pages() || [];
  for (const p of pages) {
    try {
      const url = p.url();
      if (url.includes('dialed.gg/color')) return p;
    } catch { }
  }
  return null;
}

async function startGame(page) {
  console.log('\n[NAVIGATE] Loading game...');
  await page.route('**/*', route => {
    const url = route.request().url();
    if (/(doubleclick|googlesyndication|googleadservices|adsystem|adnxs|pubmatic|criteo|yieldmo|inmobi|trustedstack|rubicon|openx|lijit|unruly|cootlogix|media\.net|prebid|ezoic|gatekeeperconsent|cookie|analytics|scorecardresearch|quantserve)/i.test(url))
      route.abort();
    else route.continue();
  });

  try {
    await page.goto('https://dialed.gg/color', { waitUntil: 'domcontentloaded', timeout: 30000 });
  } catch (e) {
    console.log(`  Navigation issue: ${e.message}`);
  }
  await sleep(4000);
  await logAndScreenshot(page, 'loaded');

  console.log('\n[START] Selecting Easy difficulty...');
  try { await page.locator('button[data-mode="easy"]').click({ force: true, timeout: 3000 }); console.log('  Done'); } catch { console.log('  Not found'); }
  await sleep(500);

  console.log('[START] Clicking Solo...');
  try {
    await page.locator('button[class*="modeBtn"]').first().click({ timeout: 5000 });
    console.log('  Done');
  } catch (e) {
    console.log(`  Could not click Solo: ${e.message}`);
    return false;
  }
  await sleep(2500);

  try {
    const contBtn = page.locator('button:has-text("Continue to game")');
    if (await contBtn.isVisible({ timeout: 1500 })) { await contBtn.click(); console.log('  Ad dismissed'); await sleep(1000); }
  } catch { }

  console.log('[WAIT] Waiting for game to start...');
  await sleep(3000);
  return true;
}

async function submitGuess(page) {
  return await page.evaluate(() => {
    const go = document.querySelector('[class*="pickerGo"]');
    if (go) {
      const r = go.getBoundingClientRect();
      go.dispatchEvent(new MouseEvent('mousedown', { bubbles: true, cancelable: true, clientX: r.x + r.width / 2, clientY: r.y + r.height / 2 }));
      go.dispatchEvent(new MouseEvent('mouseup', { bubbles: true, cancelable: true, clientX: r.x + r.width / 2, clientY: r.y + r.height / 2 }));
      go.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true, clientX: r.x + r.width / 2, clientY: r.y + r.height / 2 }));
      return true;
    }
    return false;
  });
}

async function clickNextRound(page) {
  return await page.evaluate(() => {
    const go = document.querySelector('[class*="RoundResult"][class*="goBtn"]');
    if (go) {
      const r = go.getBoundingClientRect();
      go.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true, clientX: r.x + r.width / 2, clientY: r.y + r.height / 2 }));
      return true;
    }
    return false;
  });
}

async function playRound(page, roundNum) {
  console.log(`\n========== ROUND ${roundNum} ==========`);
  await logAndScreenshot(page, `r${roundNum}-start`);

  console.log('[MEMORIZE] Waiting for color swatch...');
  let target = null;
  for (let i = 0; i < 60; i++) {
    target = await extractTargetColor(page);
    if (target) {
      console.log(`  Found after ${(i + 1) * 0.25}s (source: ${target.source})`);
      break;
    }
    await sleep(250);
  }
  if (!target) {
    console.log('[ERROR] No color found');
    await logAndScreenshot(page, `r${roundNum}-nocolor`);
    return false;
  }

  let hsb;
  if (target.source === 'react') {
    hsb = { h: target.h, s: target.s, b: target.b };
    console.log(`[COLOR] React HSB(${hsb.h}, ${hsb.s}, ${hsb.b})`);
  } else {
    hsb = rgbToHsb(target.r, target.g, target.b);
    console.log(`[COLOR] CSS RGB(${target.r},${target.g},${target.b}) → HSB(${hsb.h}, ${hsb.s}, ${hsb.b})`);
  }

  console.log('[TIMER] Waiting for sliders...');
  let sliders = [];
  for (let i = 0; i < 60; i++) {
    sliders = await findSliderInfos(page);
    if (sliders.length >= 3) { console.log(`  Sliders after ${(i + 1) * 0.25}s`); break; }
    if (i > 0 && i % 20 === 0) await logAndScreenshot(page, `r${roundNum}-nosliders-${i}s`);
    await sleep(250);
  }
  if (sliders.length < 3) {
    console.log(`[WARN] Only ${sliders.length} sliders`);
    await logAndScreenshot(page, `r${roundNum}-nosliders-final`);
    return false;
  }

  const before = sliders.map(s => `${s.label}=${s.now}`).join(', ');
  console.log(`  Before: ${before}`);

  const vals = [
    { v: Math.round(hsb.h), max: 360 },
    { v: Math.round(hsb.s), max: 100 },
    { v: Math.round(hsb.b), max: 100 },
  ];

  console.log('[INPUT] Setting sliders...');
  for (let i = 0; i < 3; i++) {
    await setSlider(page, i, Math.min(vals[i].v, sliders[i].max));
  }

  await sleep(150);

  const after = await findSliderInfos(page);
  const afterStr = after.map(s => `${s.label}=${s.now}`).join(', ');
  console.log(`  After: ${afterStr}`);

  console.log('[SUBMIT] Clicking submit...');
  const submitted = await submitGuess(page);
  if (!submitted) {
    const goBtn = page.locator('[class*="pickerGo"]');
    if (await goBtn.count() > 0) { await goBtn.click({ force: true }); }
  }
  console.log(`  Submitted: ${submitted}`);

  await sleep(1000);

  if (roundNum < 5) {
    console.log('[NEXT] Advancing to next round...');
    let clicked = false;
    for (let i = 0; i < 20; i++) {
      if (await clickNextRound(page)) {
        console.log(`  Clicked after ${(i + 1) * 0.25}s`);
        clicked = true;
        await sleep(300);
        break;
      }
      await sleep(250);
    }
    if (!clicked) {
      console.log('  Trying Playwright locator...');
      try {
        const rb = page.locator('[class*="RoundResult"] button');
        if (await rb.count() > 0) { await rb.first().click({ force: true }); }
      } catch {}
    }
    await sleep(800);
  }

  return true;
}

async function getFinalScore(page) {
  console.log('\n========== SCORE ==========');
  await sleep(3000);
  await logAndScreenshot(page, 'score');
  const text = await page.evaluate(() => document.body.innerText);
  const m = text.match(/(\d+(?:\.\d+)?)\s*\/\s*50/);
  if (m) { console.log(`[RESULT] ${m[0]}`); return m[1]; }
  console.log(text.substring(0, 500));
  return null;
}

async function main() {
  console.log('=== DIALED.GG COLOR GAME AGENT ===\n');

  let browser;
  let ownBrowser = false;

  // Try connecting to existing Chrome via CDP
  try {
    browser = await chromium.connectOverCDP('http://localhost:9222');
    console.log('[CONNECT] Connected to running Chrome via CDP');
    let page = await findGamePage(browser);
    if (page) {
      console.log('[CONNECT] Found game tab, taking over...');
      await page.bringToFront();
    } else {
      console.log('[CONNECT] No game tab found, opening new page...');
      const ctx = browser.contexts()[0];
      page = await ctx.newPage();
      const started = await startGame(page);
      if (!started) { console.log('[FATAL] Could not start game'); return; }
    }
    await runGame(page);
  } catch (e) {
    console.log(`[CONNECT] No Chrome with CDP found (${e.message}), launching own browser...`);
    ownBrowser = true;
    browser = await chromium.launch({
      channel: 'chrome',
      headless: false,
      args: ['--start-maximized'],
    });
    const context = await browser.newContext({ viewport: { width: 1280, height: 900 } });
    const page = await context.newPage();
    page.on('pageerror', err => console.log('[PAGE ERROR]', err.message));

    const started = await startGame(page);
    if (!started) { console.log('[FATAL] Could not start game'); await sleep(30000); return; }
    await runGame(page);
  }

  if (ownBrowser) {
    await sleep(60000);
    await browser.close();
  }
}

async function runGame(page) {
  let ok = 0;
  for (let r = 1; r <= 5; r++) {
    const success = await playRound(page, r);
    if (success) ok++;
    else console.log(`[SKIP] Round ${r} failed`);
  }
  const score = await getFinalScore(page);
  console.log(`\n=== ${ok}/5 rounds completed ===`);
  console.log(`Score: ${score || 'unknown'}`);
}

main().catch(err => {
  console.error('[FATAL]', err.message);
  process.exit(1);
});
