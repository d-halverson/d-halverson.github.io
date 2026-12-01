// Tiny Chrome DevTools Protocol client over Node's built-in WebSocket.
import fs from 'node:fs';

export async function connect({ port = 9333, width = 760, height = 900, dpr = 1 } = {}) {
    const targets = await (await fetch(`http://localhost:${port}/json`)).json();
    let page = targets.find((t) => t.type === 'page');
    if (!page) page = await (await fetch(`http://localhost:${port}/json/new?about:blank`, { method: 'PUT' })).json();
    const ws = new WebSocket(page.webSocketDebuggerUrl);
    await new Promise((r, j) => { ws.onopen = r; ws.onerror = j; });
    let id = 0;
    const waiting = new Map();
    const listeners = new Map();
    ws.onmessage = (e) => {
        const msg = JSON.parse(e.data);
        if (msg.method && listeners.has(msg.method)) for (const fn of listeners.get(msg.method)) fn(msg.params);
        if (msg.id && waiting.has(msg.id)) {
            const { resolve, reject } = waiting.get(msg.id);
            waiting.delete(msg.id);
            if (msg.error) reject(new Error(JSON.stringify(msg.error)));
            else resolve(msg.result);
        }
    };
    const send = (method, params = {}) => new Promise((resolve, reject) => {
        const n = ++id;
        waiting.set(n, { resolve, reject });
        ws.send(JSON.stringify({ id: n, method, params }));
    });
    await send('Page.enable');
    await send('Runtime.enable');
    await send('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: dpr, mobile: false });

    const evaluate = async (expr) => {
        const r = await send('Runtime.evaluate', { expression: expr, awaitPromise: true, returnByValue: true });
        if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description || r.exceptionDetails.text);
        return r.result.value;
    };
    const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
    const screenshot = async (path, clip) => {
        const r = await send('Page.captureScreenshot', { format: path.endsWith('.png') ? 'png' : 'jpeg', quality: 92, ...(clip ? { clip: { ...clip, scale: 1 } } : {}) });
        fs.writeFileSync(path, Buffer.from(r.data, 'base64'));
    };
    const navigate = async (url) => {
        await send('Page.navigate', { url });
        await sleep(2500);
    };
    // Center of the first visible element matching a CSS selector whose text
    // includes `text` (any element when text is empty).
    const find = (selector, text = '') => evaluate(`(() => {
        const els = [...document.querySelectorAll(${JSON.stringify(selector)})]
            .filter((el) => el.offsetParent !== null && el.textContent.includes(${JSON.stringify(text)}));
        const el = els[0];
        if (!el) return null;
        el.scrollIntoView({ block: 'nearest' });
        const r = el.getBoundingClientRect();
        return { x: r.x + r.width / 2, y: r.y + r.height / 2, w: r.width, h: r.height };
    })()`);
    const mouse = (type, x, y) => send('Input.dispatchMouseEvent', { type, x, y, button: 'left', clickCount: 1 });
    const click = async (selector, text = '') => {
        const p = await find(selector, text);
        if (!p) throw new Error(`not found: ${selector} "${text}"`);
        await mouse('mouseMoved', p.x, p.y);
        await mouse('mousePressed', p.x, p.y);
        await mouse('mouseReleased', p.x, p.y);
        return p;
    };
    const on = (method, fn) => listeners.set(method, [...(listeners.get(method) ?? []), fn]);
    return { send, on, evaluate, sleep, screenshot, navigate, find, click, mouse, close: () => ws.close() };
}
