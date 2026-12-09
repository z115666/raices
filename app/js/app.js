import { kvGet, kvSet, kvDel, getGistConfig, setGistConfig, pullGist, pushGist } from './db.js';
import { createKey, openKey, encryptWith, decryptWith } from './vault.js';
import { generationOf, fatherOf, motherOf, childOf, sexOf, relationLabel, pathLabel, branchOf, genTitle, slotsInGen } from './sosa.js';
import { toGedcom } from './gedcom.js';
import { REPOSITORIES, SOURCE_TYPES } from './catalog.js';

const VERSION = '0.5.0';
const SCHEMA = 1;

let state = null;     // documento en memoria (solo mientras está desbloqueado)
let session = null;   // clave AES derivada; null = sin cifrar
let showAllGens = false;
let personFilter = 'all';

function initTheme() {
  const saved = localStorage.getItem('raices-theme');
  if (saved === 'light' || saved === 'dark') document.documentElement.dataset.theme = saved;
  const toggle = () => {
    const isLight = document.documentElement.dataset.theme === 'light';
    const next = isLight ? 'dark' : 'light';
    document.documentElement.dataset.theme = next;
    localStorage.setItem('raices-theme', next);
    toast(next === 'dark' ? 'Tema obsidiana' : 'Tema claro');
  };
  $('#themeToggle')?.addEventListener('click', toggle);
  let ma = $('#mobileActions');
  if (!ma) {
    ma = document.createElement('div');
    ma.id = 'mobileActions';
    ma.className = 'mobile-actions';
    ma.innerHTML = `<button class="icon-btn" id="mobileTheme" type="button" aria-label="Cambiar tema"><svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="4"/><path d="M12 2v2m0 16v2M4.93 4.93l1.41 1.41m11.32 11.32 1.41 1.41M2 12h2m16 0h2M4.93 19.07l1.41-1.41m11.32-11.32 1.41-1.41"/></svg></button>
      <button class="btn sm" id="mobileLock" data-action="lock" hidden>Bloquear</button>`;
    document.body.append(ma);
    $('#mobileTheme').addEventListener('click', toggle);
  }
}

const $ = (s, el = document) => el.querySelector(s);
const $$ = (s, el = document) => [...el.querySelectorAll(s)];
const view = $('#view');
const dlg = $('#dialog');

// ---------- utilidades ----------
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const uid = () => (crypto.randomUUID ? crypto.randomUUID() : Date.now().toString(36) + Math.random().toString(36).slice(2));
const yearOf = (s) => (String(s || '').match(/\d{4}/) || [])[0];
const fullName = (p) => (p ? [p.given, p.surname1, p.surname2].filter(Boolean).join(' ') : '') || 'Sin nombre';
const initials = (p) => ((p?.given || '?')[0] + ((p?.surname1 || '')[0] || '')).toUpperCase();
const lifespan = (p) => { const b = yearOf(p.birthDate || p.baptismDate), d = yearOf(p.deathDate); return b || d ? `${b || '?'} – ${d || ''}` : ''; };
const safeUrl = (u) => (/^https?:\/\//i.test(u || '') ? u : '');
const pct = (a, b) => (b ? Math.round((a / b) * 100) : 0);
const plural = (k, one, many) => `${k} ${k === 1 ? one : many}`;

const STATUS = {
  hipotesis: { label: 'Hipótesis', cls: 'st-h' },
  probable: { label: 'Probable', cls: 'st-p' },
  confirmado: { label: 'Confirmado', cls: 'st-c' },
};
const TASK_STATUS = {
  pendiente: 'Pendiente', curso: 'En curso', hecha: 'Hecha', nada: 'Sin resultado',
};
const QUALITY = { original: 'Original (imagen del documento)', derivada: 'Derivada (transcripción/certificado)', indice: 'Índice / árbol de terceros' };

function emptyState() {
  return { schema: SCHEMA, createdAt: new Date().toISOString(), persons: {}, sources: [], tasks: [], logs: [], settings: { goalGen: 6 } };
}
function migrate(s) {
  const base = emptyState();
  return { ...base, ...s, logs: Array.isArray(s.logs) ? s.logs : [], settings: { ...base.settings, ...(s.settings || {}) } };
}

function toast(msg) {
  const t = $('#toast');
  t.textContent = msg;
  t.classList.add('show');
  clearTimeout(toast._t);
  toast._t = setTimeout(() => t.classList.remove('show'), 2400);
}

// ---------- persistencia ----------
async function persist() {
  state.updatedAt = new Date().toISOString();
  const payload = session ? { enc: true, box: await encryptWith(session, state) } : { enc: false, data: state };
  await kvSet('vault', payload);
  updateBadge();
}

function download(name, text, type = 'application/json') {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([text], { type }));
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}

// ---------- diálogos ----------
function openDialog(html, onSubmit, onCancel) {
  dlg.innerHTML = html;
  if (!dlg.open) dlg.showModal();
  const form = $('form', dlg);
  const cancel = () => { dlg.close(); onCancel?.(); };
  $$('[data-close]', dlg).forEach((b) => (b.onclick = cancel));
  dlg.oncancel = (e) => { e.preventDefault(); cancel(); };
  form.onsubmit = async (e) => {
    e.preventDefault();
    const data = Object.fromEntries(new FormData(form));
    dlg.close(); // cerrar antes: el callback puede abrir otro diálogo
    await onSubmit(data, form);
  };
  setTimeout(() => $('input:not([type=hidden]),select,textarea', form)?.focus(), 30);
}

function confirmDialog(title, msg, danger = true) {
  return new Promise((resolve) => {
    openDialog(`<form class="dlg-body">
      <h2>${esc(title)}</h2><p class="muted">${esc(msg)}</p>
      <div class="dlg-actions"><button type="button" class="btn ghost" data-close>Cancelar</button>
      <button class="btn ${danger ? 'danger' : 'primary'}">Confirmar</button></div></form>`, () => resolve(true), () => resolve(false));
  });
}

function passDialog(title, msg) {
  return new Promise((resolve) => {
    openDialog(`<form class="dlg-body">
      <h2>${esc(title)}</h2><p class="muted">${esc(msg)}</p>
      <label class="field"><span>Frase de paso</span><input type="password" name="p" required autocomplete="off"></label>
      <div class="dlg-actions"><button type="button" class="btn ghost" data-close>Cancelar</button><button class="btn primary">Aceptar</button></div></form>`,
    (d) => resolve(d.p), () => resolve(null));
  });
}

// ---------- campos de formulario ----------
const input = (name, label, val = '', o = {}) => `<label class="field ${o.wide ? 'wide' : ''}"><span>${label}</span>
  <input name="${name}" value="${esc(val)}" type="${o.type || 'text'}" ${o.ph ? `placeholder="${esc(o.ph)}"` : ''} ${o.req ? 'required' : ''} ${o.list ? `list="${o.list}"` : ''} ${o.min ? `minlength="${o.min}"` : ''} autocomplete="off"></label>`;
const select = (name, label, opts, val, o = {}) => `<label class="field ${o.wide ? 'wide' : ''}"><span>${label}</span><select name="${name}">
  ${opts.map(([v, l]) => `<option value="${esc(v)}" ${String(v) === String(val ?? '') ? 'selected' : ''}>${esc(l)}</option>`).join('')}</select></label>`;
const textarea = (name, label, val = '', ph = '') => `<label class="field wide"><span>${label}</span><textarea name="${name}" rows="3" placeholder="${esc(ph)}">${esc(val)}</textarea></label>`;

// ---------- métricas ----------
function personChecks(n, p) {
  const src = state.sources.filter((s) => s.sosa === n);
  const checks = [
    ['Nombre y dos apellidos', !!(p.given && p.surname1 && p.surname2)],
    ['Fecha de nacimiento/bautismo', !!(p.birthDate || p.baptismDate)],
    ['Lugar de nacimiento/bautismo', !!(p.birthPlace || p.baptismPlace)],
    ['Matrimonio (fecha o lugar)', !!(p.marriageDate || p.marriagePlace)],
    ['Defunción o "vivo"', !!(p.deathDate || p.deathPlace || p.living)],
    ['Al menos una fuente', src.length > 0],
    ['Fuente original', src.some((s) => s.quality === 'original')],
    ['Estado confirmado', p.status === 'confirmado'],
  ];
  return n === 1 ? checks.filter((c) => !c[0].startsWith('Matrimonio')) : checks;
}
const personScore = (n, p) => { const c = personChecks(n, p); return pct(c.filter((x) => x[1]).length, c.length); };

function stats() {
  const goal = +state.settings.goalGen;
  const P = state.persons;
  const gens = [];
  for (let g = 0; g <= goal; g++) {
    const expected = slotsInGen(g);
    let known = 0, confirmed = 0;
    for (let n = expected; n < expected * 2; n++) if (P[n]) { known++; if (P[n].status === 'confirmado') confirmed++; }
    gens.push({ g, expected, known, confirmed });
  }
  const total = gens.reduce((a, x) => a + x.expected, 0);
  const known = gens.reduce((a, x) => a + x.known, 0);
  const confirmed = gens.reduce((a, x) => a + x.confirmed, 0);
  const keys = Object.keys(P).map(Number);
  const branch = { paterna: keys.filter((n) => branchOf(n) === 'paterna').length, materna: keys.filter((n) => branchOf(n) === 'materna').length };
  const deepest = keys.length ? Math.max(...keys.map(generationOf)) : 0;
  const avgScore = keys.length ? Math.round(keys.reduce((a, n) => a + personScore(n, P[n]), 0) / keys.length) : 0;
  return { goal, gens, total, known, confirmed, branch, deepest, avgScore, all: keys.length };
}

function suggestions() {
  const P = state.persons;
  const goal = +state.settings.goalGen;
  const out = [];
  if (!P[1]) return [{ text: 'Empieza registrándote a ti (Sosa 1).', action: 'new-person', sosa: 1 }];
  const keys = Object.keys(P).map(Number).sort((a, b) => a - b);
  for (const n of keys) {
    const p = P[n];
    if (generationOf(n) < goal) {
      if (!P[fatherOf(n)]) out.push({ text: `Identificar al padre de ${fullName(p)}`, action: 'new-person', sosa: fatherOf(n), w: 1 });
      if (!P[motherOf(n)]) out.push({ text: `Identificar a la madre de ${fullName(p)}`, action: 'new-person', sosa: motherOf(n), w: 1 });
    }
    if (!state.sources.some((s) => s.sosa === n)) out.push({ text: `Documentar con una fuente a ${fullName(p)}`, action: 'goto', sosa: n, w: 2 });
    else if (p.status !== 'confirmado') out.push({ text: `Revisar si ${fullName(p)} puede marcarse como confirmado`, action: 'goto', sosa: n, w: 3 });
  }
  return out.sort((a, b) => a.w - b.w).slice(0, 7);
}

// ---------- arranque ----------
async function boot() {
  initTheme();
  if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').catch(() => {});
  navigator.storage?.persist?.();
  bindGlobalEvents();
  const v = await kvGet('vault');
  if (!v) return renderOnboarding();
  if (v.enc) return renderUnlock(v.box);
  state = migrate(v.data);
  start();
}

function start() {
  $('#sidebar').hidden = false;
  updateBadge();
  window.onhashchange = route;
  if (!start._syncBound) {
    start._syncBound = true;
    window.addEventListener('focus', async () => {
      if (!state || dlg.open) return;
      const v = await kvGet('vault');
      if (!v) return;
      const fresh = v.enc ? (session ? await decryptWith(session, v.box).catch(() => null) : null) : v.data;
      if (fresh && fresh.updatedAt && fresh.updatedAt !== state.updatedAt) {
        state = migrate(fresh);
        route();
        toast('Sincronizado');
      }
    });
  }
  if (!location.hash) location.hash = '#/panel'; else route();
}

function updateBadge() {
  const ml = $('#mobileLock');
  if (ml) ml.hidden = !session || !state;
  const b = $('#privacyBadge');
  b.className = 'privacy-badge ' + (session ? 'ok' : 'warn');
  b.innerHTML = session
    ? `<strong>● Cifrado AES-256</strong><small>Solo en este equipo · 0 conexiones</small><button class="btn ghost sm" data-action="lock">Bloquear</button>`
    : `<strong>● Sin cifrar</strong><small>Solo local. <a href="#/ajustes">Activar cifrado</a></small>`;
}

function renderOnboarding() {
  $('#sidebar').hidden = true;
  view.innerHTML = `<section class="gate">
    <div class="gate-card">
      <img src="icons/icon-192.png" width="64" height="64" class="brand-logo" alt="Raíces">
      <h1>Raíces</h1>
      <p class="lead">Tu investigación genealógica, <strong>privada por diseño</strong>.</p>
      <ul class="checks">
        <li>Los datos se guardan solo en este navegador (IndexedDB).</li>
        <li>Sin servidores, sin analítica, sin CDNs: la política CSP bloquea cualquier conexión externa.</li>
        <li>Cifrado AES-256-GCM con tu frase de paso. <strong>Si la olvidas, no hay recuperación.</strong></li>
      </ul>
      <form id="createForm" class="stack">
        ${input('p1', 'Frase de paso (mín. 10 caracteres)', '', { type: 'password', req: true, min: 10 })}
        ${input('p2', 'Repite la frase', '', { type: 'password', req: true, min: 10 })}
        <p class="err" id="err"></p>
        <button class="btn primary lg">Crear bóveda cifrada</button>
        <button type="button" class="btn ghost" id="connectGistInit">Conectar mi GitHub Gist privado</button>
        <button type="button" class="btn link" id="noEnc">Continuar sin cifrar (no recomendado)</button>
      </form>
    </div></section>`;
  $('#createForm').onsubmit = async (e) => {
    e.preventDefault();
    const d = Object.fromEntries(new FormData(e.target));
    if (d.p1 !== d.p2) return ($('#err').textContent = 'Las frases no coinciden.');
    $('#err').textContent = 'Derivando clave…';
    session = await createKey(d.p1);
    state = emptyState();
    await persist();
    start();
  };
  $('#connectGistInit').onclick = () => openGistModal(true);
  $('#noEnc').onclick = async () => { session = null; state = emptyState(); await persist(); start(); };
}

function renderUnlock(box) {
  $('#sidebar').hidden = true;
  view.innerHTML = `<section class="gate"><div class="gate-card">
    <img src="icons/icon-192.png" width="64" height="64" class="brand-logo" alt="Raíces">
    <h1>Bóveda bloqueada</h1><p class="lead">Introduce tu frase de paso para descifrar tus datos.</p>
    <form id="unlockForm" class="stack">
      ${input('p', 'Frase de paso', '', { type: 'password', req: true })}
      <p class="err" id="err"></p>
      <button class="btn primary lg">Desbloquear</button>
      <button type="button" class="btn link danger-text" id="wipe">He olvidado la frase: borrar todo</button>
    </form></div></section>`;
  $('#unlockForm').onsubmit = async (e) => {
    e.preventDefault();
    $('#err').textContent = 'Descifrando…';
    try {
      const r = await openKey(new FormData(e.target).get('p'), box);
      session = r.session; state = migrate(r.data); start();
    } catch { $('#err').textContent = 'Frase incorrecta.'; }
  };
  $('#wipe').onclick = wipeAll;
}

async function wipeAll() {
  if (!(await confirmDialog('Borrar todos los datos', 'Se eliminará la bóveda de este navegador. Esta acción no se puede deshacer.'))) return;
  await kvDel('vault');
  state = null; session = null;
  location.hash = '';
  renderOnboarding();
}

// ---------- router ----------
const ROUTES = { panel: renderPanel, arbol: renderTree, personas: renderPersons, persona: renderPerson, investigacion: renderResearch, fuentes: renderSources, ajustes: renderSettings };

function route() {
  if (!state) return;
  const [name = 'panel', arg] = location.hash.replace(/^#\/?/, '').split('/');
  const fn = ROUTES[name] || renderPanel;
  $$('.nav a').forEach((a) => a.classList.toggle('active', a.dataset.route === (name === 'persona' ? 'personas' : name)));
  view.innerHTML = fn(arg) || '';
  $$('[data-w]', view).forEach((el) => (el.style.width = el.dataset.w + '%'));
  $$('[data-p]', view).forEach((el) => el.style.setProperty('--p', el.dataset.p));
  window.scrollTo(0, 0);
}

// ---------- vistas ----------
function personChip(n) {
  const p = state.persons[n];
  if (!p) return `<button class="chip empty" data-action="new-person" data-sosa="${n}">+ ${esc(relationLabel(n))}</button>`;
  return `<a class="chip" href="#/persona/${n}"><span class="dot ${STATUS[p.status]?.cls || ''}"></span>${esc(fullName(p))}</a>`;
}

function renderPanel() {
  const s = stats();
  const P = state.persons;
  if (!P[1]) {
    return `<header class="page-head"><h1>Bienvenido a Raíces</h1><p class="muted">Empecemos por la raíz del árbol: tú.</p></header>
    <section class="hero card">
      <div><h2>Paso 1 · Regístrate como Sosa 1</h2>
      <p class="muted">Usamos la numeración <strong>Sosa-Stradonitz</strong>: tú eres el 1, tu padre el 2, tu madre el 3, y el padre de cualquier persona <em>n</em> es <em>2n</em> y su madre <em>2n+1</em>. Así sabemos exactamente cuánto falta en cada generación.</p>
      <button class="btn primary lg" data-action="new-person" data-sosa="1">Empezar</button></div>
      <div class="hero-art">${miniTreeArt()}</div>
    </section>`;
  }
  const sug = suggestions();
  const visibleLimit = showAllGens ? s.goal : Math.min(s.goal, Math.max(s.deepest + 1, 6));
  const shownGens = s.gens.filter((x) => x.g <= visibleLimit);
  const openTasks = state.tasks.filter((t) => t.status === 'pendiente' || t.status === 'curso').length;
  return `<header class="page-head">
      <div><span class="eyebrow">Archivo genealógico · Objetivo ${s.goal} generaciones</span>
      <h1>Tu historia, <span class="hl">trazada.</span></h1>
      <p class="muted">${s.known} de ${s.total.toLocaleString('es-ES')} antepasados directos identificados · Sincronización local automática.</p></div>
      <div class="row"><a class="btn ghost" href="#/investigacion">Investigación</a><a class="btn primary" href="#/arbol">Explorar árbol →</a></div>
    </header>
  <section class="stat-strip" aria-label="Resumen">
    <div class="stat-cell"><span class="stat-k">01 · Identificados</span><strong class="stat-v">${s.known} <span class="hl">/ ${s.total.toLocaleString('es-ES')}</span></strong><span class="stat-s">${pct(s.known, s.total)}% del objetivo</span></div>
    <div class="stat-cell"><span class="stat-k">02 · Alcance</span><strong class="stat-v">Gen <span class="hl">0${s.deepest}</span></strong><span class="stat-s">${s.confirmed} confirmados · calidad ${s.avgScore}%</span></div>
    <div class="stat-cell"><span class="stat-k">03 · Fuentes</span><strong class="stat-v">${String(state.sources.length).padStart(2, '0')}</strong><span class="stat-s">${state.sources.length === 1 ? 'registro vinculado' : 'registros vinculados'}</span></div>
    <div class="stat-cell"><span class="stat-k">04 · Tareas</span><strong class="stat-v">${String(openTasks).padStart(2, '0')}</strong><span class="stat-s">${openTasks === 1 ? 'investigación abierta' : 'investigaciones abiertas'}</span></div>
  </section>
  <section class="card branch-bar-card">
    <span class="eyebrow">Equilibrio de ramas</span>
    <div class="balance"><span>Paterna ${s.branch.paterna}</span>
      <div class="bar split"><div class="fill pat" data-w="${pct(s.branch.paterna, s.branch.paterna + s.branch.materna || 1)}"></div></div>
      <span>Materna ${s.branch.materna}</span></div>
  </section>
  <section class="grid two">
    <div class="card wm" data-wm="01">
      <div class="sec-head"><h2>Progreso por generación</h2>
        ${s.goal > Math.max(s.deepest + 1, 6) ? `<button class="btn ghost sm" data-action="toggle-gens">${showAllGens ? 'Ver menos' : `Ver todas (${s.goal})`}</button>` : ''}
      </div>
      <ul class="gen-bars">${shownGens.map((x) => `<li>
        <div class="gen-label"><strong>${genTitle(x.g)}</strong><span>${x.known}/${x.expected}</span></div>
        <div class="bar"><div class="fill" data-w="${pct(x.known, x.expected)}"></div><div class="fill conf" data-w="${pct(x.confirmed, x.expected)}"></div></div></li>`).join('')}
      </ul>
      <p class="legend"><span class="sw known"></span>Identificados <span class="sw conf"></span>Confirmados</p>
    </div>
    <div class="card wm" data-wm="02"><h2>Siguientes pasos</h2>
      <ol class="todo">${sug.map((x) => `<li><button class="link-btn" data-action="${x.action}" data-sosa="${x.sosa}"><span>${esc(x.text)}</span><span class="chev" aria-hidden="true">→</span></button></li>`).join('') || '<li class="muted pad">¡Todo al día para el objetivo actual!</li>'}</ol>
    </div>
  </section>`;
}

function miniTreeArt() {
  return `<svg viewBox="0 0 200 140" class="art" aria-hidden="true">
    <g stroke="currentColor" stroke-width="2" fill="none" opacity=".5"><path d="M100 120V90M100 90L50 60M100 90l50-30M50 60L25 30M50 60l25-30M150 60l-25-30M150 60l25-30"/></g>
    <g fill="currentColor"><circle cx="100" cy="120" r="9"/><circle cx="50" cy="60" r="7"/><circle cx="150" cy="60" r="7"/>
    <circle cx="25" cy="25" r="5"/><circle cx="75" cy="25" r="5"/><circle cx="125" cy="25" r="5"/><circle cx="175" cy="25" r="5"/></g></svg>`;
}

function treeCard(n, isFrontier) {
  const p = state.persons[n];
  const side = branchOf(n) || 'root';
  if (!p) {
    return `<button class="tcard empty ${side}" data-action="new-person" data-sosa="${n}">
      <small>${esc(relationLabel(n))}</small><span>+ Añadir</span><em>Sosa ${n}</em></button>`;
  }
  return `<div class="tcard ${side}">
    <a href="#/persona/${n}" class="tlink">
      <small>${esc(relationLabel(n))}</small>
      <strong>${esc(fullName(p))}</strong>
      <span>${esc([lifespan(p), p.birthPlace].filter(Boolean).join(' · '))}</span>
      <em><span class="dot ${STATUS[p.status]?.cls || ''}"></span>${esc(STATUS[p.status]?.label || 'Sin estado')} · Sosa ${n}</em>
    </a>
    ${isFrontier ? `<a class="tmore" href="#/arbol/${n}" title="Ver antepasados de esta persona">↗</a>` : ''}
  </div>`;
}

function renderTree(arg) {
  const root = Math.max(1, parseInt(arg, 10) || 1);
  const depth = 4;
  const cols = [];
  for (let d = 0; d < depth; d++) {
    const start = root * 2 ** d;
    const ids = Array.from({ length: 2 ** d }, (_, i) => start + i);
    cols.push(`<div class="tcol"><h3>${genTitle(generationOf(start))}</h3><div class="tslots">${ids.map((n) => treeCard(n, d === depth - 1)).join('')}</div></div>`);
  }
  return `<header class="page-head"><div><span class="eyebrow">Pedigrí · Sosa ${root}</span><h1>Árbol de <span class="hl">raíces.</span></h1>
    <p class="muted">Desde <strong>${esc(state.persons[root] ? fullName(state.persons[root]) : relationLabel(root))}</strong></p></div>
    <div class="pills">
      <a class="pill ${root === 1 ? 'active' : ''}" href="#/arbol/1">Raíz</a>
      ${state.persons[2] ? `<a class="pill ${branchOf(root) === 'paterna' ? 'active' : ''}" href="#/arbol/2">Rama paterna</a>` : ''}
      ${state.persons[3] ? `<a class="pill ${branchOf(root) === 'materna' ? 'active' : ''}" href="#/arbol/3">Rama materna</a>` : ''}
      ${root > 1 ? `<a class="pill" href="#/arbol/${childOf(root)}">↙ Bajar nivel</a>` : ''}
    </div></header>
    <section class="tree">${cols.join('')}</section>
    <p class="legend"><span class="sw pat"></span>Rama paterna <span class="sw mat"></span>Rama materna · Pulsa ↗ en una tarjeta para subir más generaciones.</p>`;
}

function renderPersons() {
  const P = state.persons;
  const keys = Object.keys(P).map(Number).sort((a, b) => a - b);
  const filtered = keys.filter((n) => {
    const p = P[n];
    if (personFilter === 'paterna' || personFilter === 'materna') return branchOf(n) === personFilter;
    if (personFilter === 'hipotesis' || personFilter === 'probable' || personFilter === 'confirmado') return (p.status || 'hipotesis') === personFilter;
    return true;
  });
  const rows = filtered.map((n) => {
    const p = P[n], sc = personScore(n, p);
    return `<a class="prow" href="#/persona/${n}" data-search="${esc((fullName(p) + ' ' + relationLabel(n) + ' ' + (p.birthPlace || '') + ' ' + (p.occupation || '') + ' ' + (p.highlights || '')).toLowerCase())}">
      <span class="avatar ${branchOf(n) || 'root'}">${esc(initials(p))}</span>
      <span class="pmain"><strong>${esc(fullName(p))}</strong><small>${esc(relationLabel(n))} · Sosa ${n}${lifespan(p) ? ' · ' + esc(lifespan(p)) : ''}${p.occupation ? ' · ' + esc(p.occupation) : ''}</small></span>
      <span class="pstat"><span class="badge ${STATUS[p.status]?.cls || ''}">${esc(STATUS[p.status]?.label || 'Sin estado')}</span>
      <span class="mini-bar"><span data-w="${sc}"></span></span><small>${sc}%</small></span></a>`;
  }).join('');
  const goal = +state.settings.goalGen;
  const gaps = [];
  for (const n of keys) if (generationOf(n) < goal) for (const m of [fatherOf(n), motherOf(n)]) if (!P[m]) gaps.push(m);
  const filters = [['all', `Todos (${keys.length})`], ['paterna', 'Paterna'], ['materna', 'Materna'], ['hipotesis', 'Hipótesis'], ['probable', 'Probable'], ['confirmado', 'Confirmado']];
  return `<header class="page-head"><div><span class="eyebrow">Índice nominal</span><h1>Archivo de <span class="hl">personas.</span></h1><p class="muted">${keys.length} antepasados registrados</p></div></header>
    <div class="toolbar">
      <input class="search" id="search" type="search" placeholder="Buscar por nombre, parentesco o lugar…" aria-label="Buscar">
      <div class="pills" role="group" aria-label="Filtros">${filters.map(([k, l]) => `<button class="pill ${personFilter === k ? 'active' : ''}" data-action="filter-persons" data-filter="${k}">${l}</button>`).join('')}</div>
    </div>
    <section class="card plist" id="plist">${rows || '<p class="muted pad">Ninguna persona coincide con este filtro.</p>'}</section>
    ${gaps.length ? `<section class="card"><h2>Huecos próximos por investigar</h2><div class="chips">${gaps.slice(0, 24).map(personChip).join('')}</div></section>` : ''}`;
}

function factRow(label, date, place) {
  if (!date && !place) return `<div class="fact missing"><span>${label}</span><em>Sin datos</em></div>`;
  return `<div class="fact"><span>${label}</span><strong>${esc(date || '—')}</strong><small>${esc(place || '')}</small></div>`;
}

function renderPerson(arg) {
  const n = parseInt(arg, 10);
  const p = state.persons[n];
  if (!n) return renderPersons();
  if (!p) {
    return `<section class="gate"><div class="gate-card"><h1>${esc(relationLabel(n))}</h1><p class="muted">Sosa ${n} · ${esc(pathLabel(n))}</p>
      <p>Esta persona aún no está identificada.</p><button class="btn primary lg" data-action="new-person" data-sosa="${n}">Añadir datos</button></div></section>`;
  }
  const src = state.sources.filter((s) => s.sosa === n);
  const tasks = state.tasks.filter((t) => t.sosa === n);
  const checks = personChecks(n, p);
  const sc = personScore(n, p);
  return `<header class="person-head card">
      <span class="avatar xl ${branchOf(n) || 'root'}">${esc(initials(p))}</span>
      <div class="ph-main"><small class="muted">${esc(relationLabel(n))} · Sosa ${n} · Generación ${generationOf(n)}</small>
        <h1>${esc(fullName(p))}</h1><p class="muted">${esc(pathLabel(n))}${p.occupation ? ' · ' + esc(p.occupation) : ''}</p>
        <span class="badge ${STATUS[p.status]?.cls || ''}">${esc(STATUS[p.status]?.label || 'Sin estado')}</span></div>
      <div class="ph-actions"><button class="btn primary" data-action="edit-person" data-sosa="${n}">Editar</button>
        <button class="btn ghost" data-action="delete-person" data-sosa="${n}">Eliminar</button></div>
    </header>
    <section class="grid two">
      <div class="card"><h2>Hechos vitales</h2><div class="facts">
        ${factRow('Nacimiento', p.birthDate, p.birthPlace)}${factRow('Bautismo', p.baptismDate, p.baptismPlace)}
        ${n > 1 ? factRow('Matrimonio', p.marriageDate, p.marriagePlace) : ''}${p.living ? '<div class="fact"><span>Defunción</span><strong>Vive</strong></div>' : factRow('Defunción', p.deathDate, p.deathPlace)}
      </div>
      ${p.occupation || p.highlights ? `<div class="highlight-box">
        ${p.occupation ? `<div><span class="lbl">Oficio / Profesión</span><strong>${esc(p.occupation)}</strong></div>` : ''}
        ${p.highlights ? `<div><span class="lbl">Datos interesantes</span><p class="notes">${esc(p.highlights)}</p></div>` : ''}
      </div>` : ''}
      <h3>Familia directa</h3><div class="chips">
        <span class="lbl">Padre</span>${personChip(fatherOf(n))}<span class="lbl">Madre</span>${personChip(motherOf(n))}
        ${n > 1 ? `<span class="lbl">Hijo/a en la línea</span>${personChip(childOf(n))}` : ''}</div>
      ${p.notes ? `<h3>Notas</h3><p class="notes">${esc(p.notes)}</p>` : ''}</div>
      <div class="card"><h2>Calidad de la ficha · ${sc}%</h2><div class="bar"><div class="fill" data-w="${sc}"></div></div>
        <ul class="checklist">${checks.map(([l, ok]) => `<li class="${ok ? 'ok' : ''}">${ok ? '✓' : '○'} ${esc(l)}</li>`).join('')}</ul></div>
    </section>
    <section class="card"><div class="sec-head"><h2>Fuentes (${src.length})</h2><button class="btn primary sm" data-action="add-source" data-sosa="${n}">+ Fuente</button></div>
      ${src.length ? `<ul class="items">${src.map(sourceItem).join('')}</ul>` : '<p class="muted">Sin fuentes. Una genealogía sin fuentes es una hipótesis.</p>'}</section>
    <section class="card"><div class="sec-head"><h2>Tareas de investigación (${tasks.length})</h2><button class="btn primary sm" data-action="add-task" data-sosa="${n}">+ Tarea</button></div>
      ${tasks.length ? `<ul class="items">${tasks.map(taskItem).join('')}</ul>` : '<p class="muted">Sin tareas para esta persona.</p>'}</section>`;
}

function sourceItem(s) {
  const url = safeUrl(s.url);
  const img = /^data:image\//i.test(s.image || '') ? s.image : '';
  return `<li class="item">${img ? `<button class="thumb-btn" data-action="view-img" data-id="${s.id}" title="Ver captura del registro"><img class="src-thumb" src="${img}" alt="Captura del registro"></button>` : ''}
    <div><strong>${esc(s.title || s.type)}</strong>
    <small>${esc(s.type)}${s.repository ? ' · ' + esc(s.repository) : ''}${s.reference ? ' · ' + esc(s.reference) : ''}</small>
    <small class="q q-${esc(s.quality)}">${esc(QUALITY[s.quality] || '')}</small>
    ${s.sosa && location.hash.indexOf('/persona/') < 0 ? `<small>Persona: ${personChip(s.sosa)}</small>` : ''}</div>
    <div class="row">${url ? `<a class="btn ghost sm" href="${esc(url)}" target="_blank" rel="noreferrer noopener">Abrir</a>` : ''}
    <button class="btn ghost sm" data-action="edit-source" data-id="${s.id}">Editar</button>
    <button class="btn ghost sm" data-action="del-source" data-id="${s.id}">✕</button></div></li>`;
}

function taskItem(t) {
  return `<li class="item task-${t.status}"><div><strong>${esc(t.title)}</strong>
    <small>${t.repository ? esc(t.repository) : ''}${t.sosa && location.hash.indexOf('/persona/') < 0 && state.persons[t.sosa] ? ' · ' + esc(fullName(state.persons[t.sosa])) : ''}</small>
    ${t.result ? `<small class="result">↳ ${esc(t.result)}</small>` : ''}</div>
    <div class="row"><select data-task-status="${t.id}" aria-label="Estado">${Object.entries(TASK_STATUS).map(([k, l]) => `<option value="${k}" ${t.status === k ? 'selected' : ''}>${l}</option>`).join('')}</select>
    <button class="btn ghost sm" data-action="edit-task" data-id="${t.id}">Editar</button>
    <button class="btn ghost sm" data-action="del-task" data-id="${t.id}">✕</button></div></li>`;
}

const OUTCOME = {
  hallazgo: { label: 'Hallazgo', cls: 'st-c' },
  pista: { label: 'Pista', cls: 'st-p' },
  sin_resultado: { label: 'Sin resultado', cls: 'st-h' },
};

function logItem(l) {
  const url = safeUrl(l.url);
  const o = OUTCOME[l.outcome] || OUTCOME.pista;
  return `<li class="item"><div>
    <div class="row wrap"><span class="badge ${o.cls}">${esc(o.label)}</span><strong>${esc(l.source)}</strong><small>${esc(l.phase || '')}${l.date ? ' · ' + esc(l.date) : ''}</small></div>
    ${l.query ? `<small>Consulta: <code>${esc(l.query)}</code></small>` : ''}
    ${l.summary ? `<small class="result">${esc(l.summary)}</small>` : ''}
  </div><div class="row">
    ${url ? `<a class="btn ghost sm" href="${esc(url)}" target="_blank" rel="noreferrer noopener">Abrir</a>` : ''}
    <button class="btn ghost sm" data-action="del-log" data-id="${l.id}" aria-label="Eliminar registro">✕</button>
  </div></li>`;
}

function renderResearch() {
  const cols = Object.entries(TASK_STATUS).map(([k, l]) => {
    const list = state.tasks.filter((t) => t.status === k);
    return `<div class="kcol"><h3>${l} <span class="count">${list.length}</span></h3><ul class="items">${list.map(taskItem).join('') || '<li class="muted pad">—</li>'}</ul></div>`;
  }).join('');
  const logs = [...(state.logs || [])].reverse();
  return `<header class="page-head"><div><span class="eyebrow">Plan y metodología</span><h1>Investigación y <span class="hl">bitácora.</span></h1><p class="muted">Tareas activas y registro completo de dónde y cómo se ha buscado cada dato.</p></div>
    <div class="row wrap"><button class="btn ghost" data-action="gen-tasks">Generar tareas</button>
    <button class="btn ghost" data-action="add-log">+ Registrar búsqueda</button>
    <button class="btn primary" data-action="add-task">+ Tarea</button></div></header>
    <section class="kanban">${cols}</section>
    <section class="card wm" data-wm="LOG" style="margin-top:1.25rem">
      <div class="sec-head"><div><h2>Bitácora de búsqueda · Cómo lo hemos hecho (${logs.length})</h2><p class="muted small">Incluye hallazgos, pistas y búsquedas negativas para no repetir trabajo y documentar la metodología.</p></div>
      <button class="btn ghost sm" data-action="add-log">+ Añadir entrada</button></div>
      ${logs.length ? `<ul class="items">${logs.map(logItem).join('')}</ul>` : '<p class="muted">Aún no hay búsquedas registradas.</p>'}
    </section>`;
}

function renderSources() {
  return `<header class="page-head"><div><span class="eyebrow">Evidencia documental</span><h1>Fuentes y <span class="hl">archivos.</span></h1><p class="muted">Cada dato debe respaldarse con su fuente y calidad (Original · Derivada · Índice).</p></div></header>
    <section class="card wm" data-wm="GPS"><h2>Metodología en 6 fases (España)</h2>
      <div class="facts">
        <div class="fact"><span>Fase 1</span><strong>Familia</strong><small>Entrevista, Libros de Familia, esquelas, nombres oficiales.</small></div>
        <div class="fact"><span>Fase 2</span><strong>Registro Civil</strong><small>Certificados literales gratis desde 1871 (traen padres y abuelos).</small></div>
        <div class="fact"><span>Fase 3</span><strong>Árboles e índices</strong><small>FamilySearch y Geneanet (pistas; verificar con actas).</small></div>
        <div class="fact"><span>Fase 4</span><strong>Prensa y BOP</strong><small>Prensa Histórica, Hemeroteca BNE, boletines provinciales.</small></div>
        <div class="fact"><span>Fase 5</span><strong>Parroquiales</strong><small>Libros sacramentales anteriores a 1871 (Archivos Diocesanos).</small></div>
        <div class="fact"><span>Fase 6</span><strong>Archivos estatales</strong><small>PARES, Catastro de Ensenada (1752), padrones y protocolos.</small></div>
      </div>
    </section>
    <section class="card"><h2>Fuentes registradas (${state.sources.length})</h2>
    ${state.sources.length ? `<ul class="items">${state.sources.map(sourceItem).join('')}</ul>` : '<p class="muted">Aún no hay fuentes. Añádelas desde la ficha de cada persona.</p>'}</section>
    <p class="note">Estos enlaces abren webs externas. La app no les envía nada; lo que busques allí queda sujeto a su política de privacidad.</p>
    ${REPOSITORIES.map((g) => `<section><h2 class="group-title">${esc(g.group)}</h2><div class="grid repos">
      ${g.items.map((r) => `<a class="card repo" href="${esc(r.url)}" target="_blank" rel="noreferrer noopener"><strong>${esc(r.name)} ↗</strong><small>${esc(r.desc)}</small></a>`).join('')}
    </div></section>`).join('')}`;
}

function renderSettings() {
  const goal = +state.settings.goalGen;
  const gcfg = getGistConfig();
  return `<header class="page-head"><div><span class="eyebrow">Configuración</span><h1>Ajustes y <span class="hl">privacidad.</span></h1><p class="muted">Cifrado, sincronización privada, objetivo y copias de seguridad.</p></div></header>
  <section class="grid two">
    <div class="card"><h2>Privacidad y cifrado</h2>
      <p>${session ? 'Tus datos están <strong>cifrados</strong> con AES-256-GCM.' : 'Tus datos están <strong>sin cifrar</strong> en este navegador.'}</p>
      <div class="row wrap"><button class="btn primary" data-action="set-pass">${session ? 'Cambiar frase de paso' : 'Activar cifrado'}</button>
      ${session ? '<button class="btn ghost" data-action="remove-pass">Quitar cifrado</button><button class="btn ghost" data-action="lock">Bloquear ahora</button>' : ''}</div>
      <p class="muted small">Sin analítica ni servidores propios. Solo se conecta a <code>api.github.com</code> si activas tu Gist privado.</p></div>
    <div class="card"><h2>Sincronización automática (GitHub Gist)</h2>
      <p>${gcfg ? `Conectado al Gist privado <code>${esc(gcfg.gistId.slice(0, 10))}…</code>` : 'Desactivada. Conecta tu propio Gist privado para sincronizar PC y móvil sin importar archivos.'}</p>
      <div class="row wrap">
        <button class="btn primary" data-action="config-gist">${gcfg ? 'Configurar / cambiar' : 'Conectar Gist privado'}</button>
        ${gcfg ? '<button class="btn ghost" data-action="sync-gist">Sincronizar ahora</button><button class="btn ghost" data-action="disconnect-gist">Desconectar</button>' : ''}
      </div>
      <p class="muted small">El token se guarda solo en este dispositivo (<code>localStorage</code>) y requiere únicamente el permiso <code>gist</code>.</p></div>
    <div class="card"><h2>Objetivo</h2>
      <label class="field"><span>Generaciones a investigar</span><select id="goalGen">
      ${[3, 4, 5, 6, 7, 8, 9, 10, 12].map((g) => `<option value="${g}" ${g === goal ? 'selected' : ''}>${g} generaciones · ${2 ** (g + 1) - 1} personas</option>`).join('')}</select></label>
      <p class="muted small">Con registros parroquiales españoles es realista llegar a 8-10 generaciones (s. XVII).</p></div>
    <div class="card"><h2>Copias de seguridad</h2>
      <div class="stack">
        <button class="btn primary" data-action="export-backup">Exportar copia ${session ? 'cifrada' : '(sin cifrar)'}</button>
        <button class="btn ghost" data-action="import-backup">Importar copia</button>
        <button class="btn ghost" data-action="export-gedcom">Exportar GEDCOM (sin cifrar)</button>
        <input type="file" id="importFile" accept=".json,application/json" hidden>
      </div>
      <p class="muted small">Guarda las copias fuera de carpetas públicas. El GEDCOM no va cifrado.</p></div>
    <div class="card danger-zone"><h2>Zona peligrosa</h2>
      <button class="btn danger" data-action="wipe">Borrar todos los datos de este navegador</button>
      <p class="muted small">Versión ${VERSION} · esquema ${SCHEMA}</p></div>
  </section>`;
}

// ---------- editores ----------
function openPersonEditor(n) {
  const p = state.persons[n] || {};
  const isNew = !state.persons[n];
  const sx = sexOf(n);
  openDialog(`<form class="dlg-body wide">
    <div class="dlg-head"><div><small class="muted">Sosa ${n} · ${esc(pathLabel(n))}</small><h2>${isNew ? 'Añadir' : 'Editar'} · ${esc(relationLabel(n))}</h2></div>
    <button type="button" class="btn ghost sm" data-close aria-label="Cerrar">✕</button></div>
    <div class="form-grid">
      ${input('given', 'Nombre(s)', p.given, { req: true })}
      ${input('surname1', 'Primer apellido', p.surname1)}
      ${input('surname2', 'Segundo apellido', p.surname2)}
      ${sx ? `<input type="hidden" name="sex" value="${sx}">` : select('sex', 'Sexo', [['', '—'], ['M', 'Hombre'], ['F', 'Mujer']], p.sex)}
      ${input('birthDate', 'Fecha de nacimiento', p.birthDate, { ph: 'p. ej. 12 MAR 1921 · c. 1890' })}
      ${input('birthPlace', 'Lugar de nacimiento', p.birthPlace, { ph: 'Localidad, provincia, país' })}
      ${input('baptismDate', 'Fecha de bautismo', p.baptismDate)}
      ${input('baptismPlace', 'Parroquia / lugar de bautismo', p.baptismPlace)}
      ${n > 1 ? input('marriageDate', 'Fecha de matrimonio', p.marriageDate) + input('marriagePlace', 'Lugar de matrimonio', p.marriagePlace) : ''}
      ${input('deathDate', 'Fecha de defunción', p.deathDate)}
      ${input('deathPlace', 'Lugar de defunción', p.deathPlace)}
      ${input('occupation', 'Oficio / profesión', p.occupation, { ph: 'p. ej. Marino, labrador, maestro…' })}
      ${select('living', '¿Vive?', [['', 'No / desconocido'], ['1', 'Sí']], p.living ? '1' : '')}
      ${select('status', 'Certeza de la identificación', Object.entries(STATUS).map(([k, v]) => [k, v.label]), p.status || 'hipotesis', { wide: true })}
      ${textarea('highlights', 'Datos interesantes / historia de vida', p.highlights, 'Anécdotas, cargos, servicio militar, migración…')}
      ${textarea('notes', 'Notas de investigación', p.notes, 'Tradición oral, dudas, pistas…')}
    </div>
    <div class="dlg-actions"><button type="button" class="btn ghost" data-close>Cancelar</button><button class="btn primary">Guardar</button></div></form>`,
  async (d) => {
    d.living = d.living === '1';
    Object.keys(d).forEach((k) => typeof d[k] === 'string' && (d[k] = d[k].trim()));
    state.persons[n] = { ...p, ...d, createdAt: p.createdAt || new Date().toISOString(), updatedAt: new Date().toISOString() };
    await persist();
    toast(isNew ? 'Persona añadida' : 'Cambios guardados');
    if (isNew && location.hash !== `#/persona/${n}` && !location.hash.startsWith('#/arbol')) location.hash = `#/persona/${n}`; else route();
  });
}

function compressImage(file, maxW = 1200) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = reject;
    reader.onload = () => {
      const img = new Image();
      img.onerror = reject;
      img.onload = () => {
        const scale = Math.min(1, maxW / img.width);
        const c = document.createElement('canvas');
        c.width = Math.round(img.width * scale);
        c.height = Math.round(img.height * scale);
        c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
        resolve(c.toDataURL('image/jpeg', 0.78));
      };
      img.src = reader.result;
    };
    reader.readAsDataURL(file);
  });
}

function openSourceEditor(sosa, id) {
  const s = state.sources.find((x) => x.id === id) || { sosa, quality: 'original', type: SOURCE_TYPES[0] };
  let pendingImg = s.image || '';
  openDialog(`<form class="dlg-body wide">
    <div class="dlg-head"><h2>${id ? 'Editar' : 'Nueva'} fuente${state.persons[s.sosa] ? ' · ' + esc(fullName(state.persons[s.sosa])) : ''}</h2>
    <button type="button" class="btn ghost sm" data-close>✕</button></div>
    <div class="form-grid">
      ${select('type', 'Tipo', SOURCE_TYPES.map((t) => [t, t]), s.type)}
      ${select('quality', 'Calidad', Object.entries(QUALITY), s.quality)}
      ${input('title', 'Título / descripción', s.title, { wide: true, ph: 'Bautismo de Juan en San Pedro, Libro 12' })}
      ${input('repository', 'Archivo / repositorio', s.repository, { list: 'repoList' })}
      ${input('reference', 'Signatura / libro / folio', s.reference)}
      ${input('url', 'URL (opcional)', s.url, { type: 'url', wide: true })}
      ${input('consulted', 'Fecha de consulta', s.consulted, { type: 'date' })}
      <label class="field wide"><span>Captura / imagen del registro (opcional, se comprime automáticamente)</span>
        <input type="file" id="srcImgInput" accept="image/*">
        <div id="srcImgPreview" class="row wrap" style="margin-top:.4rem">${pendingImg ? `<img class="src-thumb" src="${pendingImg}" alt=""><button type="button" class="btn ghost sm" id="clearSrcImg">Quitar imagen</button>` : ''}</div>
      </label>
      ${textarea('notes', 'Transcripción / extracto', s.notes, 'Datos clave: padres, abuelos, padrinos, testigos…')}
    </div>
    <datalist id="repoList">${REPOSITORIES.flatMap((g) => g.items).map((r) => `<option value="${esc(r.name)}">`).join('')}</datalist>
    <div class="dlg-actions"><button type="button" class="btn ghost" data-close>Cancelar</button><button class="btn primary">Guardar</button></div></form>`,
  async (d) => {
    d.image = pendingImg;
    if (id) Object.assign(s, d); else state.sources.push({ id: uid(), sosa, ...d, createdAt: new Date().toISOString() });
    await persist(); toast('Fuente guardada'); route();
  });
  const inp = $('#srcImgInput', dlg);
  const prev = $('#srcImgPreview', dlg);
  const bindClear = () => $('#clearSrcImg', prev)?.addEventListener('click', () => { pendingImg = ''; prev.innerHTML = ''; inp.value = ''; });
  bindClear();
  inp?.addEventListener('change', async () => {
    if (!inp.files[0]) return;
    prev.innerHTML = '<small class="muted">Comprimiendo imagen…</small>';
    try {
      pendingImg = await compressImage(inp.files[0]);
      prev.innerHTML = `<img class="src-thumb" src="${pendingImg}" alt=""><button type="button" class="btn ghost sm" id="clearSrcImg">Quitar imagen</button>`;
      bindClear();
    } catch { prev.innerHTML = '<small class="err">No se pudo leer la imagen.</small>'; }
  });
}

function openTaskEditor(sosa, id) {
  const t = state.tasks.find((x) => x.id === id) || { sosa: sosa ?? null, status: 'pendiente' };
  const people = Object.keys(state.persons).map(Number).sort((a, b) => a - b).map((n) => [n, `${fullName(state.persons[n])} (Sosa ${n})`]);
  openDialog(`<form class="dlg-body wide">
    <div class="dlg-head"><h2>${id ? 'Editar' : 'Nueva'} tarea</h2><button type="button" class="btn ghost sm" data-close>✕</button></div>
    <div class="form-grid">
      ${input('title', '¿Qué hay que buscar?', t.title, { req: true, wide: true, ph: 'Partida de bautismo de …' })}
      ${select('sosa', 'Persona', [['', '— General —'], ...people], t.sosa ?? '')}
      ${select('status', 'Estado', Object.entries(TASK_STATUS), t.status)}
      ${input('repository', 'Dónde buscar', t.repository, { list: 'repoList', wide: true })}
      ${textarea('result', 'Resultado', t.result)}
    </div>
    <datalist id="repoList">${REPOSITORIES.flatMap((g) => g.items).map((r) => `<option value="${esc(r.name)}">`).join('')}</datalist>
    <div class="dlg-actions"><button type="button" class="btn ghost" data-close>Cancelar</button><button class="btn primary">Guardar</button></div></form>`,
  async (d) => {
    d.sosa = d.sosa ? +d.sosa : null;
    if (id) Object.assign(t, d); else state.tasks.push({ id: uid(), ...d, createdAt: new Date().toISOString() });
    await persist(); toast('Tarea guardada'); route();
  });
}

function openGistModal(fromOnboarding = false) {
  const cur = getGistConfig() || { gistId: '', token: '' };
  openDialog(`<form class="dlg-body">
    <div class="dlg-head"><h2>Sincronización · GitHub Gist privado</h2><button type="button" class="btn ghost sm" data-close>✕</button></div>
    <p class="muted small">Conecta tu Gist privado para sincronizar automáticamente PC y móvil. El token se guarda solo en este navegador.</p>
    ${input('gistId', 'ID del Gist privado', cur.gistId, { req: true, ph: 'p. ej. a1b2c3d4e5f6…' })}
    ${input('token', 'Token de GitHub (solo permiso gist)', cur.token, { type: 'password', req: true, ph: 'ghp_…' })}
    <div class="dlg-actions"><button type="button" class="btn ghost" data-close>Cancelar</button><button class="btn primary">Conectar y sincronizar</button></div></form>`,
  async (d) => {
    setGistConfig(d);
    try {
      const remote = await pullGist();
      if (remote) {
        await kvSet('vault', remote);
        if (remote.enc) { state = null; session = null; toast('Gist conectado · desbloquea tu bóveda'); return renderUnlock(remote.box); }
        state = migrate(remote.data);
        toast('Sincronizado desde tu Gist privado');
        if (fromOnboarding) return start();
        return route();
      }
      if (state) { await persist(); toast('Gist conectado y datos subidos'); return route(); }
      toast('Gist vacío: crea tu bóveda');
    } catch (err) {
      toast('Error de conexión: ' + (err.message || 'revisa token/ID'));
    }
  });
}

function openLogEditor() {
  openDialog(`<form class="dlg-body wide">
    <div class="dlg-head"><h2>Registrar búsqueda en bitácora</h2><button type="button" class="btn ghost sm" data-close>✕</button></div>
    <div class="form-grid">
      ${input('source', 'Archivo / plataforma', '', { req: true, list: 'repoList', ph: 'FamilySearch, Geneanet, Prensa Histórica…' })}
      ${input('phase', 'Fase metodología', 'Fase 3 · Índices', { ph: 'Fase 1..6' })}
      ${select('outcome', 'Resultado', Object.entries(OUTCOME).map(([k, v]) => [k, v.label]), 'pista')}
      ${input('date', 'Fecha', new Date().toISOString().slice(0, 10), { type: 'date' })}
      ${input('query', 'Consulta exacta realizada', '', { wide: true, ph: 'p. ej. "Alba Utrera" en Cádiz' })}
      ${input('url', 'URL (opcional)', '', { type: 'url', wide: true })}
      ${textarea('summary', 'Qué encontramos (o por qué no hubo resultados)', '', 'Resumen verificable del hallazgo o descarte…')}
    </div>
    <datalist id="repoList">${REPOSITORIES.flatMap((g) => g.items).map((r) => `<option value="${esc(r.name)}">`).join('')}</datalist>
    <div class="dlg-actions"><button type="button" class="btn ghost" data-close>Cancelar</button><button class="btn primary">Guardar</button></div></form>`,
  async (d) => {
    state.logs.push({ id: uid(), ...d });
    await persist(); toast('Búsqueda registrada'); route();
  });
}

/** Metodología básica: por cada persona, los registros que suelen desbloquear la siguiente generación. */
function generateTasks() {
  const P = state.persons;
  let added = 0;
  const add = (key, sosa, title, repository) => {
    if (state.tasks.some((t) => t.auto === key)) return;
    state.tasks.push({ id: uid(), auto: key, sosa, title, repository, status: 'pendiente', createdAt: new Date().toISOString() });
    added++;
  };
  const repoFor = (year) => (year && +year >= 1871 ? 'Registro Civil (certificado literal)' : 'Archivo diocesano / FamilySearch (libros sacramentales)');
  for (const k of Object.keys(P)) {
    const n = +k, p = P[n], name = fullName(p);
    const y = yearOf(p.birthDate || p.baptismDate);
    const hasType = (re) => state.sources.some((s) => s.sosa === n && re.test(s.type));
    if (!hasType(/nacimiento|bautismo/i))
      add(`birth-${n}`, n, `Acta de nacimiento o partida de bautismo de ${name} (aporta nombres de padres y abuelos)`, repoFor(y));
    if (n > 1 && n % 2 === 0 && P[n + 1] && !hasType(/matrimonio/i))
      add(`marr-${n}`, n, `Acta de matrimonio de ${name} y ${fullName(P[n + 1])} (aporta padres de ambos)`, repoFor(yearOf(p.marriageDate) || (y && +y + 25)));
    if (!p.living && (p.deathDate || (y && +y < 1940)) && !hasType(/defunci/i))
      add(`death-${n}`, n, `Acta de defunción de ${name} (edad, cónyuge, hijos, últimas voluntades)`, repoFor(yearOf(p.deathDate)));
    if (y && +y >= 1850 && +y <= 1950 && !hasType(/padr|censo/i))
      add(`census-${n}`, n, `Padrón municipal donde vivía ${name} (composición del hogar)`, 'Archivo municipal / Archivo Histórico Provincial');
    if (p.sex === 'M' || n % 2 === 0) if (y && +y >= 1850 && +y <= 1950 && !hasType(/militar|quinta/i))
      add(`mil-${n}`, n, `Expediente de quintas / servicio militar de ${name}`, 'Archivo municipal / Archivo General Militar');
  }
  return added;
}

// ---------- eventos ----------
function bindGlobalEvents() {
  document.addEventListener('click', async (e) => {
    const el = e.target.closest('[data-action]');
    if (!el || !state) return;
    const a = el.dataset.action, sosa = el.dataset.sosa ? +el.dataset.sosa : null, id = el.dataset.id;
    switch (a) {
      case 'new-person': case 'edit-person': return openPersonEditor(sosa);
      case 'goto': location.hash = `#/persona/${sosa}`; return;
      case 'delete-person': {
        if (!(await confirmDialog('Eliminar persona', `Se eliminará ${fullName(state.persons[sosa])} y sus fuentes y tareas asociadas.`))) return;
        delete state.persons[sosa];
        state.sources = state.sources.filter((s) => s.sosa !== sosa);
        state.tasks = state.tasks.filter((t) => t.sosa !== sosa);
        await persist(); toast('Persona eliminada'); location.hash = '#/personas'; return;
      }
      case 'add-source': return openSourceEditor(sosa);
      case 'edit-source': return openSourceEditor(null, id);
      case 'view-img': {
        const s = state.sources.find((x) => x.id === id);
        if (!s?.image) return;
        openDialog(`<form class="dlg-body wide">
          <div class="dlg-head"><div><small class="muted">${esc(s.repository || s.type)}</small><h2>${esc(s.title || 'Captura del registro')}</h2></div>
          <button type="button" class="btn ghost sm" data-close>✕</button></div>
          <img class="lightbox-img" src="${s.image}" alt="Captura del registro">
          ${s.notes ? `<p class="notes">${esc(s.notes)}</p>` : ''}
          <div class="dlg-actions">${safeUrl(s.url) ? `<a class="btn ghost" href="${esc(safeUrl(s.url))}" target="_blank" rel="noreferrer noopener">Abrir fuente original ↗</a>` : ''}<button class="btn primary">Cerrar</button></div></form>`, () => {});
        return;
      }
      case 'del-source':
        if (!(await confirmDialog('Eliminar fuente', '¿Seguro?'))) return;
        state.sources = state.sources.filter((s) => s.id !== id); await persist(); return route();
      case 'add-task': return openTaskEditor(sosa);
      case 'edit-task': return openTaskEditor(null, id);
      case 'del-task':
        state.tasks = state.tasks.filter((t) => t.id !== id); await persist(); return route();
      case 'add-log': return openLogEditor();
      case 'del-log':
        state.logs = (state.logs || []).filter((l) => l.id !== id); await persist(); return route();
      case 'gen-tasks': { const k = generateTasks(); await persist(); toast(k ? `${plural(k, 'tarea creada', 'tareas creadas')}` : 'No hay tareas nuevas que sugerir'); return route(); }
      case 'toggle-gens': showAllGens = !showAllGens; return route();
      case 'filter-persons': personFilter = el.dataset.filter || 'all'; return route();
      case 'lock': state = null; session = null; $('#sidebar').hidden = true; $('#mobileLock').hidden = true; dlg.close?.(); return renderUnlock((await kvGet('vault')).box);
      case 'set-pass': {
        const p1 = await passDialog(session ? 'Nueva frase de paso' : 'Activar cifrado', 'Mínimo 10 caracteres. Si la olvidas, los datos no se pueden recuperar.');
        if (!p1) return; if (p1.length < 10) return toast('Mínimo 10 caracteres');
        const p2 = await passDialog('Confirma la frase', 'Escríbela de nuevo.');
        if (p1 !== p2) return toast('Las frases no coinciden');
        session = await createKey(p1); await persist(); toast('Cifrado activado'); return route();
      }
      case 'remove-pass':
        if (!(await confirmDialog('Quitar cifrado', 'Los datos quedarán en claro en este navegador.'))) return;
        session = null; await persist(); toast('Cifrado desactivado'); return route();
      case 'export-backup': {
        const stamp = new Date().toISOString().slice(0, 10);
        const payload = session ? { app: 'raices', enc: true, box: await encryptWith(session, state) } : { app: 'raices', enc: false, data: state };
        return download(`arbol-${stamp}.raices.json`, JSON.stringify(payload));
      }
      case 'export-gedcom':
        if (!(await confirmDialog('Exportar GEDCOM', 'El archivo GEDCOM no va cifrado. Guárdalo en un lugar seguro.', false))) return;
        return download(`arbol-${new Date().toISOString().slice(0, 10)}.ged`, toGedcom(state), 'text/plain');
      case 'import-backup': return $('#importFile').click();
      case 'config-gist': return openGistModal(false);
      case 'sync-gist': {
        try {
          const remote = await pullGist();
          if (remote && !remote.enc && remote.data?.updatedAt > (state.updatedAt || '')) {
            state = migrate(remote.data); await persist(); toast('Actualizado desde Gist'); return route();
          }
          await persist(); toast('Sincronizado con Gist privado'); return route();
        } catch (err) { return toast('Error al sincronizar: ' + (err.message || 'revisa red/token')); }
      }
      case 'disconnect-gist':
        setGistConfig(null); toast('Gist desconectado'); return route();
      case 'wipe': return wipeAll();
    }
  });

  document.addEventListener('change', async (e) => {
    const t = e.target;
    if (t.dataset.taskStatus) {
      const task = state.tasks.find((x) => x.id === t.dataset.taskStatus);
      if (task) { task.status = t.value; await persist(); route(); }
    } else if (t.id === 'goalGen') {
      state.settings.goalGen = +t.value; await persist(); toast('Objetivo actualizado');
    } else if (t.id === 'importFile' && t.files[0]) {
      try {
        const obj = JSON.parse(await t.files[0].text());
        if (obj.app !== 'raices') throw new Error('Formato no reconocido');
        let data = obj.data;
        if (obj.enc) {
          const p = await passDialog('Copia cifrada', 'Introduce la frase con la que se cifró la copia.');
          if (!p) return;
          data = (await openKey(p, obj.box)).data;
        }
        if (!(await confirmDialog('Reemplazar datos', 'La copia sustituirá todos los datos actuales.'))) return;
        state = migrate(data); await persist(); toast('Copia restaurada'); location.hash = '#/panel'; route();
      } catch (err) { toast('No se pudo importar: ' + (err.message || 'frase incorrecta')); }
      t.value = '';
    }
  });

  document.addEventListener('input', (e) => {
    if (e.target.id !== 'search') return;
    const q = e.target.value.toLowerCase().trim();
    $$('#plist .prow').forEach((r) => (r.hidden = q && !r.dataset.search.includes(q)));
  });
}

boot();
