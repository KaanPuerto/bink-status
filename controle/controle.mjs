// Statuscontrole BinkGRC: kijkt of elk onderdeel van de app werkt en houdt per dag bij hoe vaak het goed ging.
// Draait elke 5 minuten via GitHub Actions (.github/workflows/controle.yml). Alleen lezen: er wordt nooit iets in de app veranderd.
// Gebruik: SUPABASE_KEY=... node controle/controle.mjs stand.json
import { readFileSync, writeFileSync, existsSync } from 'node:fs';

const APP = 'https://isms.binksecurity.nl';
const SB = 'https://pzndlzpzmrrrotjfuegf.supabase.co';
const KEY = process.env.SUPABASE_KEY;            // de openbare (publishable) sleutel van de app; staat als geheim in GitHub
const PAD = process.argv[2] || 'stand.json';
const BEWAAR_DAGEN = 92, WACHT_HERHAAL = 20000, TIMEOUT = 15000;

if (!KEY) { console.error('SUPABASE_KEY ontbreekt: zonder sleutel zou elke controle als storing tellen. Niets opgeslagen.'); process.exit(1); }

// Per onderdeel: wat we opvragen, wanneer het antwoord goed is, en vanaf hoeveel milliseconden het "trager" is.
const CONTROLES = {
  app:       { url: APP + '/', traag: 4000, goed: (r, b) => r.status === 200 && b.includes('BinkGRC') },
  inloggen:  { url: SB + '/auth/v1/health', sleutel: true, traag: 2500, goed: r => r.status === 200 },
  gegevens:  { url: SB + '/rest/v1/tenants?select=id&limit=1', sleutel: true, traag: 2500, goed: (r, b) => r.status === 200 && b.trim().startsWith('[') }, // zonder inlog: lege lijst, wel een echte databasevraag
  bestanden: { url: SB + '/storage/v1/version', sleutel: true, traag: 2500, goed: r => r.status === 200 },
  ai:        { url: SB + '/functions/v1/ai-opstellen', methode: 'OPTIONS', kop: { Origin: APP, 'Access-Control-Request-Method': 'POST' }, traag: 5000, goed: r => r.status === 200 }
};
const RANG = { ok: 0, trager: 1, storing: 2 };
const slechtste = (...l) => l.reduce((a, b) => (RANG[b] > RANG[a] ? b : a), 'ok');

async function eenKeer(c) {
  const t0 = Date.now();
  try {
    const r = await fetch(c.url, { method: c.methode || 'GET', signal: AbortSignal.timeout(TIMEOUT), cache: 'no-store',
      headers: { 'User-Agent': 'BinkGRC-statuscontrole', ...(c.sleutel ? { apikey: KEY } : {}), ...(c.kop || {}) } });
    const b = await r.text(), ms = Date.now() - t0;
    if (!c.goed(r, b)) return { s: 'storing', ms, fout: 'antwoord ' + r.status };
    return { s: ms > c.traag ? 'trager' : 'ok', ms };
  } catch (e) {
    return { s: 'storing', ms: Date.now() - t0, fout: e && e.name === 'TimeoutError' ? 'geen antwoord binnen 15 seconden' : 'niet bereikbaar' };
  }
}
// Niet goed? Na 20 seconden nog één keer proberen en de beste uitkomst nemen, zodat een enkel hikje geen storing wordt.
async function controleer(c) {
  const a = await eenKeer(c);
  if (a.s === 'ok') return a;
  await new Promise(r => setTimeout(r, WACHT_HERHAAL));
  const b = await eenKeer(c);
  return RANG[b.s] <= RANG[a.s] ? b : a;
}

const dagSleutel = d => new Intl.DateTimeFormat('sv-SE', { timeZone: 'Europe/Amsterdam' }).format(d); // 2026-12-15

let stand = {};
try { if (existsSync(PAD)) stand = JSON.parse(readFileSync(PAD, 'utf8')) || {}; } catch { stand = {}; }
if (typeof stand !== 'object' || Array.isArray(stand)) stand = {};
stand.versie = 1; stand.laatste ||= {}; stand.dagen ||= {};

const nu = new Date();
const uit = Object.fromEntries(await Promise.all(Object.entries(CONTROLES).map(async ([k, c]) => [k, await controleer(c)])));
// Openbare pagina's (#meld en #lees) hebben de app én de database nodig.
uit.openbaar = { s: slechtste(uit.app.s, uit.gegevens.s), ms: Math.max(uit.app.ms, uit.gegevens.ms) };

const dag = dagSleutel(nu);
stand.dagen[dag] ||= {};
for (const [k, x] of Object.entries(uit)) {
  const vorige = stand.laatste[k];
  const zelfde = vorige && vorige.s === x.s;
  stand.laatste[k] = { s: x.s, ms: x.ms, ...(x.fout ? { fout: x.fout } : {}), sinds: zelfde ? vorige.sinds : nu.toISOString(), reeks: zelfde ? (vorige.reeks || 1) + 1 : 1 };
  const t = (stand.dagen[dag][k] ||= [0, 0, 0]);              // [metingen, trager, storing]
  t[0]++; if (x.s === 'trager') t[1]++; if (x.s === 'storing') t[2]++;
}
const grens = dagSleutel(new Date(nu.getTime() - BEWAAR_DAGEN * 864e5));
for (const d of Object.keys(stand.dagen)) if (d < grens) delete stand.dagen[d];
stand.bijgewerkt = nu.toISOString();

writeFileSync(PAD, JSON.stringify(stand));
console.log(Object.entries(uit).map(([k, x]) => `${k}: ${x.s} (${x.ms} ms)${x.fout ? ' – ' + x.fout : ''}`).join('\n'));
