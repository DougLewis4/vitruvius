// The WHOOP relay: the Cloudflare worker "whoop-auth". This is the backup copy; the live one is in Cloudflare.
// It adds the app's secret to WHOOP sign-ins, so the secret never reaches anyone's browser.
// The secret is NOT in this file: it is stored in Cloudflare as WHOOP_CLIENT_SECRET
// (whoop-auth > Settings > Variables and Secrets).

const CLIENT_ID = 'd5efd9e1-e119-4838-820b-d599b4b0e9ba';
const TOKEN_URL = 'https://api.prod.whoop.com/oauth/oauth2/token';
const API_BASE  = 'https://api.prod.whoop.com/developer';

// Where the app may be running, and the address WHOOP sends people back to from there.
// Each return address must also be approved in WHOOP's developer dashboard.
const RETURN_ADDRESS = {
  'https://vitruvius.douglewis.io': 'https://vitruvius.douglewis.io/',
  'https://douglewis4.github.io':   'https://douglewis4.github.io/health-tracker/',   // remove once the old apps are closed
};

export default {
  async fetch(request, env) {
    const origin = request.headers.get('Origin');
    if (!Object.hasOwn(RETURN_ADDRESS, origin || '')) return new Response('Not allowed', { status: 403 });

    const reply = (data, status = 200) => new Response(data === null ? null : typeof data === 'string' ? data : JSON.stringify(data), {
      status,
      headers: {
        'Content-Type': 'application/json',
        'Access-Control-Allow-Origin': origin,
        'Access-Control-Allow-Methods': 'POST, OPTIONS',
        'Access-Control-Allow-Headers': 'Content-Type',
        'Vary': 'Origin',
      },
    });

    if (request.method === 'OPTIONS') return reply(null, 204);
    if (request.method !== 'POST')    return reply({ error: 'Method not allowed' }, 405);

    let body;
    try { body = await request.json(); } catch { body = null; }
    if (!body || typeof body !== 'object') return reply({ error: 'Invalid JSON' }, 400);

    // Reading someone's WHOOP data, with their own key
    if (body.action === 'api') {
      if (!body.token || !/^\/v2\/[a-z/]+(\?|$)/.test(body.path || '')) return reply({ error: 'Bad request' }, 400);
      const res = await fetch(API_BASE + body.path, { headers: { Authorization: 'Bearer ' + body.token } });
      return reply(await res.text(), res.status);
    }

    // Signing in, or renewing a sign-in
    if (!env.WHOOP_CLIENT_SECRET) return reply({ error: 'The relay is missing WHOOP_CLIENT_SECRET' }, 500);
    const params = new URLSearchParams({
      client_id: CLIENT_ID, client_secret: env.WHOOP_CLIENT_SECRET, redirect_uri: RETURN_ADDRESS[origin],
    });
    if (body.grant_type === 'refresh_token' && body.refresh_token) {
      params.set('grant_type', 'refresh_token');
      params.set('refresh_token', body.refresh_token);
    } else if (body.code) {
      params.set('grant_type', 'authorization_code');
      params.set('code', body.code);
    } else return reply({ error: 'Missing code or refresh_token' }, 400);

    const res = await fetch(TOKEN_URL, {
      method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, body: params.toString(),
    });
    return reply(await res.text(), res.status);
  },
};
