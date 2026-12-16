// Statuscontrole BinkGRC: kijkt of elk onderdeel van de app werkt en houdt per dag bij hoe vaak het goed ging.
// Draait elke 5 minuten via GitHub Actions (.github/workflows/controle.yml). Alleen lezen: er wordt nooit iets in de app veranderd.
// Gebruik: SUPABASE_KEY=... node controle/controle.mjs stand.json
import { readFileSync, writeFileSync, existsSync } from 'node:fs';

const APP = 'https://isms.binksecurity.nl';
const SB = 'https://pzndlzpzmrrrotjfuegf.supabase.co';
const KEY = process.env.SUPABASE_KEY;            // de openbare (publishable) sleutel van de app; staat als geheim in GitHub
const SEIN = process.env.TEAMS_WEBHOOK;          // optioneel: link van de Power Automate-flow (Teams + mail); staat als geheim in GitHub
const STATUS = 'https://status.binkgrc.nl';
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
  stand.laatste[k] = { s: x.s, ms: x.ms, ...(x.fout ? { fout: x.fout } : {}), sinds: zelfde ? vorige.sinds : nu.toISOString(), reeks: zelfde ? (vorige.reeks || 1) + 1 : 1,
    ...(vorige && vorige.gemeld ? { gemeld: vorige.gemeld, gemeldSinds: vorige.gemeldSinds } : {}) };
  const t = (stand.dagen[dag][k] ||= [0, 0, 0]);              // [metingen, trager, storing]
  t[0]++; if (x.s === 'trager') t[1]++; if (x.s === 'storing') t[2]++;
}
// Bericht naar Bink (Teams + mail via Power Automate), alleen bij een verandering:
//  - stuk (storing): meteen, na de herhaalpoging van 20 seconden
//  - trager: pas als het 3 controles achter elkaar zo is (± 15 minuten), anders te veel kleine hikjes
//  - weer in orde: als een gemeld onderdeel weer gewoon werkt
// Lukt het versturen niet, dan wordt er niets als "gemeld" genoteerd en probeert de volgende controle het opnieuw.
const NAAM = { app: 'De app openen', inloggen: 'Inloggen', gegevens: 'Gegevens opslaan en ophalen', bestanden: 'Bestanden en bijlagen', ai: 'AI-assistent' };
const klok = d => new Intl.DateTimeFormat('nl-NL', { timeZone: 'Europe/Amsterdam', hour: '2-digit', minute: '2-digit' }).format(d);
const minuten = (a, b) => { const n = Math.max(1, Math.round((b - a) / 60000)); return n < 60 ? n + (n === 1 ? ' minuut' : ' minuten') : Math.floor(n / 60) + ' uur' + (n % 60 ? ' en ' + (n % 60) + ' minuten' : ''); };
const berichten = [];
for (const k of Object.keys(NAAM)) {
  const l = stand.laatste[k];
  if (l.s === 'storing' && l.gemeld !== 'storing')
    berichten.push({ soort: 'storing', k, kop: `Storing: ${NAAM[k]} werkt niet`, regel: `Gezien om ${klok(new Date(l.sinds))} door de automatische controle (${l.fout || 'geen goed antwoord'}, ook bij een tweede poging).` });
  else if (l.s === 'trager' && !l.gemeld && l.reeks >= 3)
    berichten.push({ soort: 'trager', k, kop: `Trager: ${NAAM[k]} reageert traag`, regel: `Al ongeveer ${minuten(new Date(l.sinds), nu)} trager dan normaal (laatste meting ${(l.ms / 1000).toFixed(1).replace('.', ',')} seconden).` });
  else if (l.s === 'ok' && l.gemeld)
    berichten.push({ soort: 'ok', k, kop: `Weer in orde: ${NAAM[k]}`, regel: `Werkt weer normaal sinds ${klok(nu)}. ${l.gemeld === 'storing' ? 'De storing' : 'De vertraging'} duurde ongeveer ${minuten(new Date(l.gemeldSinds), nu)}.` });
}
// Testbericht via de knop "Run workflow" met het vinkje "Testbericht sturen": verandert niets aan wat er gemeld is.
const TEST = process.env.TESTBERICHT === 'true';
if (TEST && !SEIN) console.error('Testbericht gevraagd, maar het geheim TEAMS_WEBHOOK ontbreekt.');
if (TEST) berichten.unshift({ soort: 'test', kop: 'Testbericht: de meldingen werken', regel: `Verstuurd om ${klok(nu)}. Zo ziet een melding van de statuscontrole eruit. Er is niets aan de hand.` });
if (berichten.length && SEIN) {
  const ICOON = { storing: '🔴', trager: '🟡', ok: '🟢', test: '🧪' }, KLEUR = { storing: 'attention', trager: 'warning', ok: 'good', test: 'accent' };
  const ergste = berichten.find(b => b.soort === 'storing') || berichten.find(b => b.soort === 'trager') || berichten[0];
  const onderwerp = `${ICOON[ergste.soort]} BinkGRC – ${berichten.length === 1 ? ergste.kop : berichten.map(b => b.kop).join(' · ')}`;
  const tekst = berichten.map(b => `${ICOON[b.soort]} ${b.kop}\n${b.regel}`).join('\n\n') + `\n\nBekijk: ${STATUS}\n(Automatisch bericht van de statuscontrole.)`;
  const kaart = { $schema: 'http://adaptivecards.io/schemas/adaptive-card.json', type: 'AdaptiveCard', version: '1.4',
    body: berichten.flatMap(b => [
      { type: 'TextBlock', text: `${ICOON[b.soort]} ${b.kop}`, weight: 'Bolder', size: 'Medium', color: KLEUR[b.soort], wrap: true },
      { type: 'TextBlock', text: b.regel, wrap: true, spacing: 'Small' }]),
    actions: [{ type: 'Action.OpenUrl', title: 'Bekijk de statuspagina', url: STATUS }] };
  try {
    const r = await fetch(SEIN, { method: 'POST', headers: { 'Content-Type': 'application/json' }, signal: AbortSignal.timeout(TIMEOUT),
      body: JSON.stringify({ onderwerp, tekst, html: tekst.replace(/\n/g, '<br>'), type: 'message', attachments: [{ contentType: 'application/vnd.microsoft.card.adaptive', contentUrl: null, content: kaart }] }) });
    if (!r.ok) throw new Error('antwoord ' + r.status);
    for (const b of berichten.filter(b => b.soort !== 'test')) {
      const l = stand.laatste[b.k];
      if (b.soort === 'ok') { delete l.gemeld; delete l.gemeldSinds; }
      else { if (!l.gemeld) l.gemeldSinds = l.sinds; l.gemeld = b.soort; }
    }
    console.log('Bericht verstuurd: ' + onderwerp);
  } catch (e) { console.error('Bericht versturen lukte niet (' + (e && e.message) + '); volgende controle probeert het opnieuw.'); }
}

const grens = dagSleutel(new Date(nu.getTime() - BEWAAR_DAGEN * 864e5));
for (const d of Object.keys(stand.dagen)) if (d < grens) delete stand.dagen[d];
stand.bijgewerkt = nu.toISOString();

writeFileSync(PAD, JSON.stringify(stand));
console.log(Object.entries(uit).map(([k, x]) => `${k}: ${x.s} (${x.ms} ms)${x.fout ? ' – ' + x.fout : ''}`).join('\n'));
