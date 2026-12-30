'use strict';
// Gedeeld door index.html en geschiedenis.html. Haalt twee dingen op:
//  - meldingen.json: storingen en onderhoud die Bink zelf beschrijft (staat naast deze pagina)
//  - stand.json: de uitkomst van de automatische controle (tak "data", elke 5 minuten bijgewerkt)
// Weergave: iedereen begint licht. De keuze voor donker staat alleen in de browser van de bezoeker zelf.
(function () {
  const regels = document.querySelector('link[rel="stylesheet"]').sheet.cssRules, blok = regels[regels.length - 1].media;
  let donker = false;
  const lees = () => { try { return localStorage.getItem('weergave') === 'donker'; } catch (e) { return donker; } };
  const zet = d => {
    donker = d; blok.mediaText = d ? 'all' : 'not all';
    document.querySelector('meta[name="color-scheme"]').content = d ? 'dark' : 'only light';
    document.querySelector('meta[name="theme-color"]').content = d ? '#101614' : '#ffffff';
  };
  zet(lees());
  addEventListener('pageshow', () => zet(lees()));
  document.addEventListener('click', e => {
    if (!e.target.closest('[data-thema]')) return;
    const d = !donker;
    try { if (d) localStorage.setItem('weergave', 'donker'); else localStorage.removeItem('weergave'); } catch (e2) {}
    zet(d);
  });
})();
const CONFIG = {
  app: 'https://isms.binksecurity.nl',
  support: 'support@binkgrc.nl',
  // Storingsformulier (storing.html): de HTTP-URL van de Power Automate-flow "When a HTTP request is received".
  // Leeg = het formulier opent het mailprogramma met alles ingevuld. De URL staat openbaar in deze pagina;
  // dat is te verantwoorden: de flow controleert het honeypot-veld en is met een nieuwe URL te vervangen (zie README).
  storingFlow: '',
  data: 'https://raw.githubusercontent.com/KaanPuerto/bink-status/data/stand.json',
  oud: 45 * 60000            // laatste controle ouder dan 45 minuten = we weten het niet zeker
};
const ONDERDELEN = [
  { k: 'app', n: 'De app openen', s: 'De app laden in je browser' },
  { k: 'inloggen', n: 'Inloggen', s: 'Met e-mail, Microsoft of Google' },
  { k: 'gegevens', n: 'Gegevens opslaan en ophalen', s: 'Registers, risico’s, taken en documenten' },
  { k: 'bestanden', n: 'Bestanden en bijlagen', s: 'Uploaden en downloaden' },
  { k: 'ai', n: 'AI-assistent', s: 'Teksten voorstellen en documenten nakijken' },
  { k: 'openbaar', n: 'Openbare pagina’s', s: 'Incident melden en beleid lezen via een link' }
];
const NAAM = Object.fromEntries(ONDERDELEN.map(o => [o.k, o.n]));
const KLEUR = { storing: 'var(--down)', trager: 'var(--warn)', onderhoud: 'var(--maint)' };
const SOORT = { storing: 'Storing', trager: 'Trager dan normaal', onderhoud: 'Onderhoud' };
const ZWAAR = { storing: 3, trager: 2, onderhoud: 1, ok: 0 };
const M = ['januari', 'februari', 'maart', 'april', 'mei', 'juni', 'juli', 'augustus', 'september', 'oktober', 'november', 'december'];
const WD = ['zo', 'ma', 'di', 'wo', 'do', 'vr', 'za'], WDL = ['zondag', 'maandag', 'dinsdag', 'woensdag', 'donderdag', 'vrijdag', 'zaterdag'];
const u2 = n => String(n).padStart(2, '0');
const tijd = d => u2(d.getHours()) + ':' + u2(d.getMinutes());
const kort = d => d.getDate() + ' ' + M[d.getMonth()].slice(0, 3);
const lang = d => WDL[d.getDay()] + ' ' + d.getDate() + ' ' + M[d.getMonth()];
const maanden = (a, b) => { const m = d => M[d.getMonth()].slice(0, 3) + ' ' + d.getFullYear();
  return a.getMonth() === b.getMonth() && a.getFullYear() === b.getFullYear() ? M[b.getMonth()] + ' ' + b.getFullYear() : m(a) + ' – ' + m(b); };
const esc = t => String(t == null ? '' : t).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const dagSleutel = d => new Intl.DateTimeFormat('sv-SE', { timeZone: 'Europe/Amsterdam' }).format(d);
const ICOON = {
  ok: '<svg width="18" height="18" viewBox="0 0 24 24" style="flex:none" aria-hidden="true"><circle cx="12" cy="12" r="11" fill="#1fc28f"/><path d="M7 12.5l3.2 3.2L17 9" fill="none" stroke="#fff" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"/></svg>',
  trager: '<svg width="18" height="18" viewBox="0 0 24 24" style="flex:none" aria-hidden="true"><circle cx="12" cy="12" r="11" fill="#f7b500"/><path d="M12 7v6M12 16.8v.2" stroke="#fff" stroke-width="2.6" stroke-linecap="round"/></svg>',
  storing: '<svg width="18" height="18" viewBox="0 0 24 24" style="flex:none" aria-hidden="true"><circle cx="12" cy="12" r="11" fill="#ef4444"/><path d="M8.5 8.5l7 7M15.5 8.5l-7 7" stroke="#fff" stroke-width="2.4" stroke-linecap="round"/></svg>',
  onderhoud: '<svg width="18" height="18" viewBox="0 0 24 24" style="flex:none" aria-hidden="true"><circle cx="12" cy="12" r="11" fill="#3b82f6"/><path transform="translate(5.6 5.6) scale(.53)" d="M7 10h3V7L6.5 3.5a6 6 0 0 1 8 8l6 6a2 2 0 0 1-3 3l-6-6a6 6 0 0 1-8-8L7 10" fill="none" stroke="#fff" stroke-width="3.6" stroke-linecap="round" stroke-linejoin="round"/></svg>',
  grijs: '<svg width="18" height="18" viewBox="0 0 24 24" style="flex:none" aria-hidden="true"><circle cx="12" cy="12" r="11" fill="#a8b2b3"/><path d="M12 7v6M12 16.8v.2" stroke="#fff" stroke-width="2.6" stroke-linecap="round"/></svg>'
};

// Alleen bij testen op de eigen computer: ?data=..., ?meldingen=... en ?nu=... (op de echte site worden die genegeerd).
const LOKAAL = ['localhost', '127.0.0.1'].includes(location.hostname);
const PARAM = new URLSearchParams(location.search);

function geldigeDatum(t) { const d = new Date(t); return isNaN(d) ? null : d; }
// Een melding uit meldingen.json netjes maken. Onderhoud loopt vanzelf af op "tot"; komend onderhoud = gepland.
function normaal(m, nu) {
  const a = geldigeDatum(m.start); if (!a || !m.id || !m.titel || !KLEUR[m.soort]) return null;
  const tot = m.tot ? geldigeDatum(m.tot) : null, eind = m.eind ? geldigeDatum(m.eind) : null;
  const b = eind || (m.soort === 'onderhoud' && tot && tot <= nu ? tot : null);
  const updates = (Array.isArray(m.updates) ? m.updates : []).map(u => ({ t: geldigeDatum(u.t), s: String(u.s || ''), x: String(u.x || '') }))
    .filter(u => u.t).sort((x, y) => y.t - x.t);
  const gepland = m.soort === 'onderhoud' && a > nu;
  const lopend = !gepland && a <= nu && !b;
  let status = updates[0] ? updates[0].s : '';
  if (m.soort === 'onderhoud') status = gepland ? 'Gepland' : lopend ? 'Bezig' : (status === 'Gepland' || status === 'Bezig' ? 'Afgerond' : status);
  return { id: String(m.id), soort: m.soort, titel: String(m.titel), a, b, tot, gepland, lopend, status, updates,
    onderdelen: (Array.isArray(m.onderdelen) ? m.onderdelen : []).filter(k => NAAM[k]) };
}
async function laad() {
  const nu = LOKAAL && PARAM.get('nu') ? (geldigeDatum(PARAM.get('nu')) || new Date()) : new Date();
  const dataUrl = LOKAAL && PARAM.get('data') ? PARAM.get('data') : CONFIG.data;
  const meldUrl = LOKAAL && PARAM.get('meldingen') ? PARAM.get('meldingen') : 'meldingen.json';
  const minuut = Math.floor(Date.now() / 60000);
  const [ruw, stand] = await Promise.all([
    fetch(meldUrl + (meldUrl.includes('?') ? '&' : '?') + 't=' + minuut, { cache: 'no-store' }).then(r => r.ok ? r.json() : []).catch(() => []),
    fetch(dataUrl + (dataUrl.includes('?') ? '&' : '?') + 't=' + minuut, { cache: 'no-store' }).then(r => r.ok ? r.json() : null).catch(() => null)
  ]);
  const meldingen = (Array.isArray(ruw) ? ruw : []).map(m => m && normaal(m, nu)).filter(Boolean).sort((x, y) => y.a - x.a);
  const geldig = stand && typeof stand === 'object' && stand.laatste && stand.dagen ? stand : null;
  const bij = geldig ? geldigeDatum(geldig.bijgewerkt) : null;
  return { nu, stand: geldig, bijgewerkt: bij, oud: !bij || nu - bij > CONFIG.oud, meldingen };
}
function duur(m, nu) {
  const n = Math.max(1, Math.round(((m.b || nu) - m.a) / 60000));
  const t = (n < 60 ? n + ' min' : Math.floor(n / 60) + ' uur' + (n % 60 ? ' ' + (n % 60) + ' min' : ''));
  return m.b ? t : 'sinds ' + t;
}
function knoppen() {
  document.querySelectorAll('[data-app]').forEach(a => a.href = CONFIG.app);
  document.querySelectorAll('[data-support]').forEach(a => a.href = 'storing.html');
}
