require('dotenv').config();
const express = require('express');
const session = require('express-session');
const crypto = require('crypto');

// ---- Config ----
const {
  KC_BASE, CLIENT_ID, CLIENT_SECRET,
  BASE_URL, REDIRECT_URI,
  SCOPE = 'openid profile email',
  SESSION_SECRET = 'demo-session-secret'
} = process.env;

if (!KC_BASE || !CLIENT_ID || !CLIENT_SECRET || !BASE_URL || !REDIRECT_URI) {
  console.error('Missing env vars. Copy .env.example to .env and fill values.');
  process.exit(1);
}

// Endpoints
const AUTH_URL   = `${KC_BASE}/protocol/openid-connect/auth`;
const TOKEN_URL  = `${KC_BASE}/protocol/openid-connect/token`;
const USERINFO_URL = `${KC_BASE}/protocol/openid-connect/userinfo`;
const LOGOUT_URL = `${KC_BASE}/protocol/openid-connect/logout`;

// ---- App ----
const app = express();
app.use(session({
  secret: SESSION_SECRET,
  resave: false,
  saveUninitialized: false,
  cookie: { sameSite: 'lax' }
}));

// Helpers
function rand(n = 32) { return crypto.randomBytes(n).toString('base64url'); }
function b64urlToJson(b64url) {
  const pad = '='.repeat((4 - (b64url.length % 4)) % 4);
  const str = b64url.replace(/-/g, '+').replace(/_/g, '/') + pad;
  return JSON.parse(Buffer.from(str, 'base64').toString('utf8'));
}
function mask(t, keep = 12) {
  if (!t) return '';
  return t.length <= keep ? t : `${t.slice(0, keep)}…(${t.length} chars)`;
}

app.get('/', (req, res) => {
  const ui = req.session.userinfo;
  res.type('html').send(`
    <h1>Keycloak Authorization Code (Confidential) – Raw Demo</h1>
    <ul>
      <li>Realm: <code>${KC_BASE}</code></li>
      <li>Client: <code>${CLIENT_ID}</code></li>
      <li>Status: ${ui ? `Logged in as <b>${ui.preferred_username || ui.email || ui.sub}</b>` : 'Not logged in'}</li>
    </ul>
    <p>
      ${ui ? `<a href="/profile">Profile</a> | <a href="/logout">Logout</a>` : `<a href="/login">Login</a>`}
    </p>
  `);
});

app.get('/login', (req, res) => {
  const state = rand(24);
  const nonce = rand(24);
  req.session.oidc = { state, nonce };

  const url = new URL(AUTH_URL);
  url.searchParams.set('client_id', CLIENT_ID);
  url.searchParams.set('response_type', 'code');
  url.searchParams.set('redirect_uri', REDIRECT_URI);
  url.searchParams.set('scope', SCOPE);
  url.searchParams.set('state', state);
  url.searchParams.set('nonce', nonce);

  res.redirect(url.toString());
});

app.get('/callback', async (req, res) => {
  try {
    const { code, state, error, error_description } = req.query;
    if (error) return res.status(400).type('text').send(`Auth error: ${error} ${error_description||''}`);

    const stored = req.session.oidc || {};
    if (!state || state !== stored.state) return res.status(400).send('State mismatch.');

    // Exchange code for tokens (client_secret_basic)
    const basic = Buffer.from(`${CLIENT_ID}:${CLIENT_SECRET}`).toString('base64');
    const form = new URLSearchParams({
      grant_type: 'authorization_code',
      code,
      redirect_uri: REDIRECT_URI
    });

    const resp = await fetch(TOKEN_URL, {
      method: 'POST',
      headers: {
        'Authorization': `Basic ${basic}`,
        'Content-Type': 'application/x-www-form-urlencoded',
        'Accept': 'application/json'
      },
      body: form
    });

    const text = await resp.text();
    if (!resp.ok) return res.status(resp.status).type('text').send(`Token error ${resp.status}:\n${text}`);

    const tok = JSON.parse(text);
    const idPayload = tok.id_token ? b64urlToJson(tok.id_token.split('.')[1]) : null;
    if (idPayload && idPayload.nonce && idPayload.nonce !== stored.nonce) {
      return res.status(400).send('Nonce mismatch in ID token.');
    }

    // Optionally call /userinfo
    let userinfo = null;
    if (tok.access_token) {
      const uiResp = await fetch(USERINFO_URL, {
        headers: { 'Authorization': `Bearer ${tok.access_token}` }
      });
      if (uiResp.ok) userinfo = await uiResp.json();
    }
    req.session.tokens = tok;
    req.session.userinfo = userinfo || idPayload || null;

    res.redirect('/profile');
  } catch (e) {
    console.error(e);
    res.status(500).type('text').send(`Callback error:\n${e.message}\n\n${e.stack}`);
  }
});

app.get('/profile', (req, res) => {
  const tok = req.session.tokens;
  if (!tok) return res.redirect('/');

  const idClaims = tok.id_token ? b64urlToJson(tok.id_token.split('.')[1]) : {};
  const ui = req.session.userinfo || {};

  res.type('html').send(`
    <h2>Profile</h2>
    <p><a href="/">Home</a> | <a href="/logout">Logout</a></p>
    <h3>Tokens</h3>
    <ul>
      <li>ID Token: <code>${mask(tok.id_token)}</code></li>
      <li>Access Token: <code>${mask(tok.access_token)}</code></li>
      <li>Refresh Token: <code>${mask(tok.refresh_token)}</code></li>
    </ul>
    <h3>UserInfo</h3>
    <pre>${escape(JSON.stringify(ui, null, 2))}</pre>
    <h3>ID Token Claims</h3>
    <pre>${escape(JSON.stringify(idClaims, null, 2))}</pre>
  `);
});

app.get('/logout', (req, res) => {
  const idToken = req.session.tokens?.id_token;
  // Front-channel logout (redirect) so you can see it happen
  const url = new URL(LOGOUT_URL);
  url.searchParams.set('post_logout_redirect_uri', `${BASE_URL}/`);
  url.searchParams.set('client_id', CLIENT_ID);
  if (idToken) url.searchParams.set('id_token_hint', idToken);
  req.session.destroy(() => res.redirect(url.toString()));
});

app.listen(new URL(BASE_URL).port, () => {
  console.log('Server running at', BASE_URL);
});

// Simple HTML escape
function escape(s){ return s.replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c])); }
