// A stand-in for the Mug Shot API on localhost:8080, just enough for the dev
// frontend to render the home page and the New Check-in form as an admin.
// Every request is logged to stdout: when a page breaks, look for the
// endpoint it called and add a route below with the shape it expects.
import http from 'node:http';

const PORT = 8080;

const user = {
    id: 1,
    user_id: 1,
    username: 'drew',
    display_name: 'Drew',
    email: 'demo@example.com',
    is_admin: true,
    onboarded: true,
    email_verified: true,
    profile_picture_url: null,
    created_at: '2026-01-01T00:00:00Z',
};

const coffees = [
    { id: 41, coffee_id: 41, name: 'Ethiopia Guji Hambela', roaster_id: 7, roaster_name: 'Little Bird Roasters', roast_level: 'Light', origin: 'Ethiopia', process: 'Natural', avg_rating: 4.4, checkin_count: 12 },
    { id: 42, coffee_id: 42, name: 'House Espresso', roaster_id: 7, roaster_name: 'Little Bird Roasters', roast_level: 'Medium', origin: 'Blend', avg_rating: 4.1, checkin_count: 30 },
];

const brewMethods = [
    { id: 3, name: 'Gaggia Classic Pro', is_espresso: true },
    { id: 4, name: 'V60', is_espresso: false },
];
const grinders = [{ id: 5, name: 'DF64' }];

function route(method, path) {
    if (path === '/users/me') return user;
    if (path === '/notifications/prefs') return {};
    if (path.startsWith('/notifications/unread')) return { count: 0 };
    if (path.startsWith('/coffees/search') || path === '/coffees') return coffees;
    if (/^\/coffees\/\d+$/.test(path)) return coffees[0];
    if (path.startsWith('/brew_methods/search') || path.startsWith('/brew-methods')) return brewMethods;
    if (path.startsWith('/grinders')) return grinders;
    if (path.startsWith('/recap')) return null;
    if (path.startsWith('/checkins/stats')) return {};
    if (path.startsWith('/users/') && /\/users\/\d+$/.test(path)) return user;
    if (path === '/checkins/check-drink') return { problem: null };
    if (method !== 'GET') return {};
    return [];
}

http.createServer((req, res) => {
    const url = new URL(req.url, `http://localhost:${PORT}`);
    const origin = req.headers.origin || '*';
    res.setHeader('Access-Control-Allow-Origin', origin);
    res.setHeader('Access-Control-Allow-Credentials', 'true');
    res.setHeader('Access-Control-Allow-Headers', 'Content-Type');
    res.setHeader('Access-Control-Allow-Methods', 'GET,POST,PUT,PATCH,DELETE,OPTIONS');
    if (req.method === 'OPTIONS') {
        res.writeHead(204);
        res.end();
        return;
    }
    const body = route(req.method, url.pathname);
    console.log(`${req.method} ${url.pathname}${url.search}`);
    if (body === null) {
        res.writeHead(404, { 'Content-Type': 'application/json' });
        res.end('{"error":"not found"}');
        return;
    }
    res.writeHead(200, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify(body));
}).listen(PORT, () => console.log(`mock api on :${PORT}`));
