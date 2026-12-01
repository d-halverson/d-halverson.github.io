// Records the check-in → connect → live shot flow against the local mock as
// 2x frames clipped to the modal (frames/NNNN.jpg at a fixed fps) plus PNG
// stills (shots/still-*.png), both written under the CURRENT directory, so
// run it from a scratch folder. Needs headless Chrome on :9333, the Vite dev
// server on :5173, mock-api.mjs on :8080 and fake-gaggimate.mjs on :8765
// (see AGENTS.md). The step list near the bottom is specific to the GaggiMate
// flow; for another feature, keep the helpers and rewrite the steps.
import fs from 'node:fs';
import { connect } from './cdp.mjs';

fs.mkdirSync('shots', { recursive: true });
const FPS = 12;
const W = 760;
const H = 900;
const c = await connect({ width: W, height: H, dpr: 2 });

const CURSOR = `(() => {
  if (window.__cursor) return;
  const cur = document.createElement('div');
  cur.innerHTML = '<svg width="26" height="26" viewBox="0 0 24 24"><path d="M5 3l14 8-6.5 1.5L9.5 19z" fill="#1f1a17" stroke="#fff" stroke-width="1.6" stroke-linejoin="round"/></svg>';
  Object.assign(cur.style, { position: 'fixed', left: '520px', top: '120px', zIndex: 2147483647, pointerEvents: 'none', transition: 'left 650ms cubic-bezier(.4,0,.2,1), top 650ms cubic-bezier(.4,0,.2,1)', transform: 'translate(-5px,-3px)' });
  document.documentElement.appendChild(cur);
  const style = document.createElement('style');
  style.textContent = '@keyframes __ripple{from{transform:translate(-50%,-50%) scale(.3);opacity:.9}to{transform:translate(-50%,-50%) scale(1.5);opacity:0}}';
  document.head.appendChild(style);
  window.__cursor = {
    move(x, y) { cur.style.left = x + 'px'; cur.style.top = y + 'px'; },
    ripple(x, y) {
      const r = document.createElement('div');
      Object.assign(r.style, { position: 'fixed', left: x + 'px', top: y + 'px', width: '42px', height: '42px', borderRadius: '50%', border: '3px solid #4F7F77', zIndex: 2147483646, pointerEvents: 'none', animation: '__ripple 600ms ease-out forwards' });
      document.documentElement.appendChild(r);
      setTimeout(() => r.remove(), 700);
    },
  };
})()`;

// Hi-res capture loop (the headless screencast ignores the device scale).
const frames = [];
const CLIP = { x: 150, y: 10, width: 460, height: 880, scale: 1 };
let capturing = false;
let stillReq = null;
const still = (path) => new Promise((done) => { stillReq = { path, done }; });
let loop = null;
function startCapture() {
    capturing = true;
    loop = (async () => {
        while (capturing) {
            const ts = performance.now() / 1000;
            const r = await c.send('Page.captureScreenshot', { format: 'jpeg', quality: 90, clip: CLIP });
            frames.push({ data: r.data, ts });
            if (stillReq) {
                const req = stillReq;
                stillReq = null;
                const png = await c.send('Page.captureScreenshot', { format: 'png', clip: CLIP });
                fs.writeFileSync(req.path, Buffer.from(png.data, 'base64'));
                req.done();
            }
        }
    })();
}
async function stopCapture() { capturing = false; await loop; }

async function point(selector, text) {
    const p = await c.find(selector, text);
    if (!p) throw new Error(`not found: ${selector} "${text}"`);
    return p;
}

async function clickWithCursor(selector, text, { dwell = 250 } = {}) {
    const p = await point(selector, text);
    await c.evaluate(`window.__cursor.move(${p.x}, ${p.y})`);
    await c.sleep(700 + dwell);
    await c.evaluate(`window.__cursor.ripple(${p.x}, ${p.y})`);
    await c.mouse('mouseMoved', p.x, p.y);
    await c.mouse('mousePressed', p.x, p.y);
    await c.mouse('mouseReleased', p.x, p.y);
}

async function smoothScrollTo(selector, text, block = 'center') {
    await c.evaluate(`(() => {
        const el = [...document.querySelectorAll(${JSON.stringify(selector)})].filter((e) => e.offsetParent !== null && e.textContent.includes(${JSON.stringify(text)})).pop();
        el?.scrollIntoView({ behavior: 'smooth', block: ${JSON.stringify(block)} });
    })()`);
    await c.sleep(900);
}

// Fresh start: no saved machine, no leftover shot.
await c.navigate('http://localhost:5173/');
await c.evaluate('localStorage.removeItem("mugshot:gaggimate"); localStorage.removeItem("mugshot:gaggimate:last-shot"); location.reload()');
await c.sleep(3000);
await c.evaluate(CURSOR);
await c.evaluate('window.__cursor.move(560, 140)');
await c.sleep(300);

startCapture();
await c.sleep(900);

await clickWithCursor('button', 'Check in');
await c.sleep(1100);

await smoothScrollTo('label, p, span, div', 'Brew type', 'start');
await clickWithCursor('button', 'Espresso');
await c.sleep(900);

await clickWithCursor('button', 'Record this shot from your machine');
await c.sleep(2100);
await still('shots/still-popup.png');

await clickWithCursor('button', 'Connect my machine');
await c.sleep(1100);
await still('shots/still-form.png');

await clickWithCursor('[data-testid=gaggimate-card] button', 'Connect');
await c.sleep(1600);
await still('shots/still-listening.png');
await c.evaluate('window.__cursor.move(700, 860)');
await c.sleep(900);

// The barista pulls the shot.
await fetch('http://localhost:8765/start');
await c.sleep(5200);
await still('shots/still-live.png');
await c.sleep(5600);
await c.sleep(1800);
await smoothScrollTo('[data-testid=gaggimate-card]', '', 'center');
await c.sleep(2200);
await still('shots/still-done.png');

await stopCapture();
await c.sleep(300);

// Resample to a fixed frame rate, holding the last frame for a beat.
fs.rmSync('frames', { recursive: true, force: true });
fs.mkdirSync('frames');
const t0 = frames[0].ts;
const end = frames[frames.length - 1].ts + 2.5;
let i = 0;
let n = 0;
for (let t = t0; t <= end; t += 1 / FPS) {
    while (i + 1 < frames.length && frames[i + 1].ts <= t) i++;
    fs.writeFileSync(`frames/${String(n++).padStart(4, '0')}.jpg`, Buffer.from(frames[i].data, 'base64'));
}
console.log(`${frames.length} captured frames → ${n} output frames at ${FPS} fps`);
c.close();
