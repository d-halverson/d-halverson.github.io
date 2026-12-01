// A pretend GaggiMate: a WebSocket at ws://<host>:8765/ws that sends
// `evt:status` telemetry like the real firmware (every 500 ms of machine
// time), answers `req:profiles:load`, and pulls a made-up shot when someone
// GETs /start. SPEED > 1 plays the machine's clock faster than real time.
import http from 'node:http';
import crypto from 'node:crypto';

const PORT = Number(process.env.PORT || 8765);
const SPEED = Number(process.env.SPEED || 1);
const STEP_MS = 500;

const PROFILE = {
    id: 'p-classic-9',
    label: 'Classic 9 bar',
    type: 'pro',
    temperature: 93,
    phases: [
        { name: 'Preinfusion', phase: 'preinfusion', valve: 1, duration: 8, temperature: 93, pump: { target: 'pressure', pressure: 3, flow: 0 }, targets: [] },
        { name: 'Brew', phase: 'brew', valve: 1, duration: 32, temperature: 93, pump: { target: 'pressure', pressure: 9, flow: 0 }, targets: [{ type: 'volumetric', operator: 'gte', value: 36 }] },
    ],
};

const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));
const ease = (x) => 1 - Math.pow(1 - clamp(x, 0, 1), 2);
// Small, repeatable wobble so the lines look like real sensors.
const wobble = (t, amp, f = 1) => amp * (Math.sin(t * 1.7 * f) * 0.6 + Math.sin(t * 4.3 * f + 1) * 0.4);

const PRE_END = 7.5; // s
const SHOT_END = 28.5; // s, when the scale passes 36 g

function reading(s) {
    const pre = s < PRE_END;
    let pr;
    let fl;
    let pf;
    if (pre) {
        // Basket fills, then the puck holds ~3 bar while flow tapers off.
        pr = s < 1.5 ? 0.2 + s * 0.3 : 0.65 + 2.3 * ease((s - 1.5) / 2.5) + wobble(s, 0.05);
        fl = s < 2 ? 4.2 - s * 0.6 : 3 * Math.exp(-(s - 2) / 2.2) + 0.6 + wobble(s, 0.05);
        pf = s < 3 ? 0 : clamp(0.15 + (s - 3) * 0.12, 0, 0.8);
    } else {
        const b = s - PRE_END;
        // Ramp to 9 bar, then ease off a little as the puck erodes.
        pr = 2.95 + 6.0 * ease(b / 2.2) - Math.max(0, b - 6) * 0.025 + wobble(s, 0.06);
        fl = b < 2.2 ? 0.7 + b * 0.55 : 1.85 + (b - 2.2) * 0.022 + wobble(s, 0.05);
        pf = b < 2.2 ? 0.8 + b * 0.45 : 1.75 + (b - 2.2) * 0.024 + wobble(s, 0.04, 0.8);
    }
    const ct = 93.1 - 0.7 * Math.sin(clamp(s / SHOT_END, 0, 1) * Math.PI) + wobble(s, 0.08, 0.5);
    return {
        ct: +ct.toFixed(2),
        tt: 93,
        pr: +clamp(pr, 0, 12).toFixed(2),
        pt: pre ? 3 : 9,
        fl: +clamp(fl, 0, 8).toFixed(2),
        tf: 0,
        pf: +clamp(pf, 0, 8).toFixed(2),
    };
}

// Weight from the integral of puck flow (~1 g per ml), scaled so the shot
// stops right at 36.2 g.
const WEIGHTS = (() => {
    const out = [];
    let total = 0;
    for (let ms = 0; ms <= SHOT_END * 1000; ms += STEP_MS) {
        total += reading(ms / 1000).pf * (STEP_MS / 1000);
        out.push(total);
    }
    const scale = 36.2 / total;
    return out.map((w) => +(w * scale).toFixed(1));
})();

const clients = new Set();
let shot = null; // { ms } while pulling

function frame(text) {
    const payload = Buffer.from(text);
    let header;
    if (payload.length < 126) header = Buffer.from([0x81, payload.length]);
    else if (payload.length < 65536) {
        header = Buffer.alloc(4);
        header[0] = 0x81; header[1] = 126; header.writeUInt16BE(payload.length, 2);
    } else {
        header = Buffer.alloc(10);
        header[0] = 0x81; header[1] = 127; header.writeBigUInt64BE(BigInt(payload.length), 2);
    }
    return Buffer.concat([header, payload]);
}

function send(sock, msg) {
    if (!sock.destroyed) sock.write(frame(JSON.stringify(msg)));
}

function broadcast(msg) {
    for (const sock of clients) send(sock, msg);
}

function parseFrames(buf, onText) {
    let off = 0;
    while (buf.length - off >= 2) {
        const opcode = buf[off] & 0x0f;
        const masked = (buf[off + 1] & 0x80) !== 0;
        let len = buf[off + 1] & 0x7f;
        let p = off + 2;
        if (len === 126) { len = buf.readUInt16BE(p); p += 2; } else if (len === 127) { len = Number(buf.readBigUInt64BE(p)); p += 8; }
        const mask = masked ? buf.subarray(p, p + 4) : null;
        if (masked) p += 4;
        if (buf.length < p + len) break;
        const data = Buffer.from(buf.subarray(p, p + len));
        if (mask) for (let i = 0; i < data.length; i++) data[i] ^= mask[i % 4];
        if (opcode === 1) onText(data.toString());
        if (opcode === 8) return { off: p + len, close: true };
        off = p + len;
    }
    return { off, close: false };
}

const idle = () => ({ tp: 'evt:status', ...reading(0), pr: 0, fl: 0, pf: 0, pt: 0, ct: 93.0, cw: 0, bw: 0, p: PROFILE.label, puid: PROFILE.id, m: 1 });

setInterval(() => {
    if (!shot) {
        broadcast(idle());
        return;
    }
    const s = shot.ms / 1000;
    if (shot.ms > SHOT_END * 1000) {
        broadcast({ ...idle(), process: { a: 0, s: 'brew', l: 'Finished', e: SHOT_END * 1000 } });
        console.log('shot finished');
        shot = null;
        return;
    }
    const pre = s < PRE_END;
    const w = WEIGHTS[Math.round(shot.ms / STEP_MS)] ?? 36.2;
    broadcast({
        tp: 'evt:status',
        ...reading(s),
        cw: w,
        bw: w,
        p: PROFILE.label,
        puid: PROFILE.id,
        process: { a: 1, s: pre ? 'infusion' : 'brew', l: pre ? 'Preinfusion' : 'Brew', e: shot.ms },
    });
    shot.ms += STEP_MS;
}, STEP_MS / SPEED);

const server = http.createServer((req, res) => {
    if (req.url.startsWith('/start')) {
        shot = { ms: 0 };
        console.log('shot started');
    }
    res.writeHead(200, { 'Content-Type': 'text/plain', 'Access-Control-Allow-Origin': '*' });
    res.end(shot ? 'pulling' : 'idle');
});

server.on('upgrade', (req, sock) => {
    const key = req.headers['sec-websocket-key'];
    const accept = crypto.createHash('sha1').update(`${key}258EAFA5-E914-47DA-95CA-C5AB0DC85B11`).digest('base64');
    sock.write(['HTTP/1.1 101 Switching Protocols', 'Upgrade: websocket', 'Connection: Upgrade', `Sec-WebSocket-Accept: ${accept}`, '', ''].join('\r\n'));
    clients.add(sock);
    console.log('client connected');
    let pending = Buffer.alloc(0);
    sock.on('data', (chunk) => {
        pending = Buffer.concat([pending, chunk]);
        const { off, close } = parseFrames(pending, (text) => {
            let msg;
            try { msg = JSON.parse(text); } catch { return; }
            if (msg.tp === 'req:profiles:load') send(sock, { tp: 'res:profiles:load', rid: msg.rid, profile: PROFILE });
        });
        pending = pending.subarray(off);
        if (close) sock.end();
    });
    sock.on('close', () => clients.delete(sock));
    sock.on('error', () => clients.delete(sock));
    send(sock, idle());
});

server.listen(PORT, () => console.log(`fake gaggimate on :${PORT} (speed ${SPEED}x)`));
