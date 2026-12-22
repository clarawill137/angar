// ✦ Ангар — ядро: состояние чата, эпоха, железо (стволы, гаджеты, броня, легенды), гараж, костюмы, лаба,
// счёт патронов по постам, кубики, заметка модели, поле Летописца, магазин и сборки от умной модели.
//
// Счёт по постам. Всё, что меняет история (выстрелы, перезарядка, бензин, урон, работа в лабе), Летописец пишет
// записью ПОСТА — под ключом «вариант : хеш текста» (как память Летописца в Life). Текущее состояние каждой вещи —
// её «база» (что выставили руками, с номером поста) плюс записи всех постов после неё, которые сейчас в чате.
// Свайпнула, удалила, перегенерила пост — его запись выпала сама: патроны не считаются дважды.

import * as D from './data.js';

export let A = null;
export function setApi(a) { A = a; }

const ctx = () => SillyTavern.getContext();
export const MODULE = 'angar';
export const VERSION = '0.7.0';

// ───────────── мелочи ─────────────

export const uid = () => Math.random().toString(36).slice(2, 8);
export const esc = (v) => String(v ?? '').replace(/[&<>"']/g, ch => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch]));
export const norm = (v) => String(v ?? '').toLowerCase().replace(/ё/g, 'е').replace(/[«»"“”„'`]/g, '').replace(/\s+/g, ' ').trim();
export const clamp = (v, a = 0, b = 100) => Math.max(a, Math.min(b, Math.round(Number(v) || 0)));
export const cut = (t, n) => { t = String(t ?? ''); return t.length > n ? t.slice(0, n - 1).trimEnd() + '…' : t; };
export const str = (v) => (typeof v === 'string' ? v.trim() : typeof v === 'number' ? String(v) : '');
export const arr = (v) => (Array.isArray(v) ? v : v == null || v === '' ? [] : [v]);
export const num = (v, d = 0) => { const n = Number(v); return Number.isFinite(n) ? n : d; };
export const rnd = (list) => list[Math.floor(Math.random() * list.length)];
export const d20 = () => 1 + Math.floor(Math.random() * 20);
const clone = (o) => JSON.parse(JSON.stringify(o ?? null));
const pad = (n) => String(n).padStart(2, '0');

/** Длинное — начало и длинный конец: «первые 1200 знаков» нынешнего поста — это шапка и один абзац. */
const mid = (t, n) => { t = String(t || ''); if (t.length <= n) return t; const h = Math.floor(n * 0.35); return `${t.slice(0, h).trimEnd()} […] ${t.slice(-(n - h)).trimStart()}`; };
export function plain(mes) {
    return String(mes || '')
        .replace(/<(horae\w*|details|think|thinking|summary|style|script|compass|matrix|preg)\b[^>]*>[\s\S]*?<\/\1>/gi, ' ')
        .replace(/<[^>]+>/g, ' ').replace(/```[\s\S]*?```/g, ' ').replace(/[*_~`#|]/g, '').replace(/[ \t]+/g, ' ').trim();
}

/** Пока Ангар открыт, тосты таверны прячутся под ним (верхний слой) — показываю свои внутри окна. */
export function toast(kind, msg, title = '✦ Ангар', opts = {}) {
    const app = document.getElementById('ang-dialog')?.open && document.getElementById('ang-app');
    if (app) {
        const el = document.createElement('div');
        el.className = `ang-toast ${kind}`;
        el.innerHTML = String(msg);
        // 0.6: два тоста подряд (выпуск + Гардероб) не ложатся друг на друга — новый ниже прежних
        const below = [...app.querySelectorAll('.ang-toast')].reduce((y, t) => Math.max(y, t.offsetTop + t.offsetHeight), 0);
        if (below) el.style.top = `${below + 8}px`;
        app.append(el);
        requestAnimationFrame(() => el.classList.add('on'));
        setTimeout(() => { el.classList.remove('on'); setTimeout(() => el.remove(), 300); }, opts.timeOut || 3400);
        return;
    }
    try { window.toastr?.[kind]?.(msg, title, { timeOut: 4500, ...opts }); } catch { /* */ }
}

// ───────────── настройки (общие) и данные чата ─────────────

const DEF = {
    on: true,
    chron: true,          // поле в Летописце (выстрелы, бензин, урон, лаба)
    prompt: 'auto',       // auto — боекомплект модели, когда есть что сказать; always; off
    dice: true,           // кубики сами: клин, отказ прототипа, занос
    model: 'deep',        // deep — умная модель Life; chron — модель Летописца
    shopN: 10,            // сколько товара за раз
    fx: true,
    eraMode: 'auto',
    syncHero: true,       // основной костюм → Life → Герои (кадры видят костюм)
    artur: true,          // лаба Арта открывается тут
    stashNote: 'fight',   // 0.5: тайники комнаты — модели: fight — когда стреляют и дерутся; always; off
};

export function cfg() {
    const ext = ctx().extensionSettings;
    if (!ext[MODULE] || typeof ext[MODULE] !== 'object') ext[MODULE] = {};
    const s = ext[MODULE];
    for (const [k, v] of Object.entries(DEF)) if (s[k] === undefined) s[k] = clone(v);
    return s;
}
export const saveCfg = () => { try { ctx().saveSettingsDebounced(); } catch { /* */ } };

function blank() {
    return {
        v: 1, ver: 0, seeded: 0,
        items: [], vehicles: [], suits: [], projects: [], materials: [], stashes: [],
        posts: {}, shots: [], rolls: {}, shop: {}, table: { who: [], pick: [], note: '' },
        range: [], insights: [], log: [], hide: [],
        dossier: {}, kits: {}, spar: [], train: {}, orders: [],
    };
}
export function M() {
    const md = ctx().chatMetadata;
    if (!md) return blank();
    if (!md.angar || typeof md.angar !== 'object') md.angar = blank();
    const m = md.angar;
    const b = blank();
    for (const [k, v] of Object.entries(b)) {
        if (m[k] === undefined) m[k] = v;
        else if (Array.isArray(v) && !Array.isArray(m[k])) m[k] = v;
        else if (v && typeof v === 'object' && !Array.isArray(v) && (typeof m[k] !== 'object' || Array.isArray(m[k]) || !m[k])) m[k] = v;
    }
    return m;
}
export const hasChat = () => { try { return A?.hasChat ? A.hasChat() : !!ctx().chatMetadata; } catch { return false; } };
export function save() { try { ctx().saveMetadataDebounced?.(); } catch { /* */ } }
export function touch() { const m = M(); m.ver = (Number(m.ver) || 0) + 1; memo = null; save(); }

export function logFeed(t, kind = 'sys') {
    const m = M();
    const k = clock();
    m.log.unshift({ id: uid(), t: cut(t, 240), kind, at: [k.date, k.time].filter(Boolean).join(' · '), mes: lastIndex() });
    m.log = m.log.slice(0, 80);
}

// ───────────── время истории и эпоха ─────────────

export function clock() {
    let st = {};
    try { st = A?.worldState?.() || {}; } catch { /* */ }
    const date = String(st.timestamp?.story_date || '');
    const time = String(st.timestamp?.story_time || '');
    let d = null;
    try { d = A?.parseDate?.(date) || null; } catch { /* */ }
    if (d && isNaN(d)) d = null;
    const tm = time.match(/(\d{1,2})[:.](\d{2})/);
    const day = d ? `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}` : '';
    return {
        d, day, year: d ? d.getFullYear() : null, hour: tm ? +tm[1] : null, date, time,
        loc: String(st.scene?.location || ''), cast: arr(st.scene?.characters_present).map(String).filter(Boolean),
    };
}
function timeline() { try { return window.SacredTimeline?.context?.() || null; } catch { return null; } }
export function timelineDay() {
    const cx = timeline();
    if (!cx?.explicit) return null;
    const d = String(cx.date || cx.era?.from || '');
    if (/^\d{4}-\d{2}-\d{2}/.test(d)) return d.slice(0, 10);
    if (/^\d{4}-\d{2}$/.test(d)) return `${d}-15`;
    if (/^\d{4}$/.test(d)) return `${d}-06-15`;
    return null;
}
export const storyDay = () => timelineDay() || clock().day || '';
/** Год истории с долями — до дня (0.4: кольцо 24 декабря и подарок 25-го различаются). */
export function storyYear() {
    const d = storyDay();
    if (d) return Number(d.slice(0, 4)) + (Number(d.slice(5, 7)) - 1) / 12 + Math.max(0, (Number(d.slice(8, 10)) || 1) - 1) / 365;
    return 2024.9;
}
export function era() {
    const c = cfg();
    if (c.eraMode && c.eraMode !== 'auto') return D.ERAS.find(e => e.id === c.eraMode) || D.ERAS[D.ERAS.length - 1];
    const day = storyDay();
    if (!day) return D.ERAS[D.ERAS.length - 1];
    let cur = D.ERAS[0];
    for (const e of D.ERAS) if (e.start <= day) cur = e;
    return day < D.ERAS[0].start ? D.eraById('none') : cur;
}
/** Год в жизни самой Хеди: в 1940-е она попала из 2020-го (путешествие во времени). */
export function hedyYear() {
    const y = storyYear();
    if (era().id === 'ssr' || (y >= 1939 && y < 1947)) return 2020.4 + Math.max(0, Math.min(2.5, y - 1943)) * 0.2;
    return y;
}

// ───────────── люди ─────────────

export const canon = (n) => { try { return A?.canonName?.(n) || String(n || '').trim(); } catch { return String(n || '').trim(); } };
export const same = (a, b) => { if (!a || !b) return false; try { return A?.sameName ? A.sameName(a, b) : norm(a) === norm(b); } catch { return norm(a) === norm(b); } };
export const short = (n) => { try { return A?.shortName?.(canon(n)) || canon(n); } catch { return canon(n); } };
export const userName = () => canon(ctx().name1 || 'Хеди');
/** Главные: персона и участники группы. */
export function cast() {
    const out = [];
    const add = (n) => { n = canon(n); if (n && !out.some(x => same(x, n))) out.push(n); };
    add(ctx().name1);
    try { (A?.groupMembers?.() || []).forEach(add); } catch { /* */ }
    return out;
}
/** Кто сейчас в сцене (Horae), плюс персона. */
export function inScene() {
    const out = [];
    const add = (n) => { n = canon(n); if (n && !out.some(x => same(x, n))) out.push(n); };
    add(ctx().name1);
    for (const n of clock().cast) add(n);
    return out;
}
/** Все, у кого в Ангаре что-то есть, — тоже люди для выбора владельца. */
export function people() {
    const out = [...cast()];
    const add = (n) => { n = canon(n); if (n && !out.some(x => same(x, n))) out.push(n); };
    const m = M();
    for (const x of m.items) add(x.owner);
    for (const x of m.suits) add(x.who);
    return out.filter(n => n && !/^[А-ЯA-Z](\.[А-ЯA-Z])+\.?$/.test(n));
}
export const avatarUrl = (n) => { try { return A?.avatarUrl?.(n, true) || ''; } catch { return ''; } };

// ───────────── записи постов ─────────────

// Картинка — не история. SLAY, когда дорисует, меняет её тег (путь, loading/decoding, ролик вместо картинки, метка промта), и
// ключ, посчитанный по всему тексту, «терял» пост: записанное пропадало, хотя история та же. Ключ — по тексту без картинок;
// записи, сделанные раньше, узнаём по прежнему виду тега и перекладываем под новый ключ.
const MEDIA_RE = /<(?:img|video)\b(?:[^>"']|"[^"]*"|'[^']*')*>(?:\s*<\/video>)?/gi;
const VOL_RE = / (?:loading|decoding|preload|poster|data-iig-error)="[^"]*"| (?:controls|autoplay|loop|muted|playsinline)(?=[ >])/gi;
export const bareText = (s) => { const t = String(s || ''); return /<(?:img|video)\b/i.test(t) ? t.replace(MEDIA_RE, x => (x.length > 12000 ? x : '<media>')) : t; };
/** Ключи, под которыми этот же текст записывали до сих пор: как есть и с ещё не нарисованной картинкой. */
export function oldTexts(mes) {
    const t = String(mes || '');
    if (!/<(?:img|video)\b/i.test(t)) return [];
    const gen = t.replace(MEDIA_RE, x => x.replace(VOL_RE, '').replace(/\bsrc="[^"]*"/i, 'src="[IMG:GEN]"'));
    return [...new Set([t, gen, gen.replace(/,"pm":"[^"]*"/g, '')])];
}

const keyMemo = new WeakMap();
function hash(s) {
    try { if (A?.hash) return A.hash(s); } catch { /* */ }
    let h = 5381;
    for (let i = 0; i < s.length; i++) h = ((h << 5) + h + s.charCodeAt(i)) | 0;
    return (h >>> 0).toString(36);
}
export function keyOf(m) {
    if (!m || typeof m !== 'object') return '';
    const mes = m.mes || '', sw = m.swipe_id ?? 0;
    const c = keyMemo.get(m);
    if (c && c.mes === mes && c.sw === sw) return c.key;
    const key = `${sw}:${hash(bareText(mes))}`;
    keyMemo.set(m, { mes, sw, key });
    return key;
}
/** Запись поста: под нынешним ключом или под прежним (тогда переезжает). */
export function recOf(m) {
    const key = keyOf(m), P = key && M().posts;
    if (!P) return null;
    if (P[key]) return P[key];
    const c = keyMemo.get(m), n = Object.keys(P).length;
    if (!c || !n || c.miss === n) return null;                 // этот текст уже искали среди стольких записей
    for (const t of oldTexts(m.mes)) {
        const old = `${m.swipe_id ?? 0}:${hash(t)}`;
        if (old === key || !P[old]) continue;
        P[key] = P[old]; delete P[old];
        P[key].hk ||= hash(old).slice(0, 7);                   // на записи ссылаются по прежнему ключу
        touch();
        return P[key];
    }
    c.miss = n;
    return null;
}
/** Life поправил текст поста, а пост тот же (дописан хвост, починена плашка, Реплики подменили фразу): запись остаётся за ним. */
export function rekey(i, oldMes) {
    const m = chat()[i], P = M().posts;
    if (!m) return false;
    const sw = m.swipe_id ?? 0, key = keyOf(m);
    for (const t of [bareText(oldMes), String(oldMes ?? '')]) {
        const old = `${sw}:${hash(t)}`;
        if (old === key || !P[old]) continue;
        if (!P[key]) { P[key] = P[old]; P[key].hk ||= hash(old).slice(0, 7); }
        delete P[old];
        touch();
        return true;
    }
    return false;
}
export const chat = () => ctx().chat || [];
export const lastIndex = () => chat().length - 1;
export function eventsAt(i) {
    const m = chat()[i];
    if (!m || m.extra?.type === 'comment') return null;
    return recOf(m)?.ev || null;
}

// ───────────── вещи: базовые значения ─────────────

const GUN_DYN = (it) => ({ inMag: num(it.cap, 0), mags: [], cond: 100, charges: num(it.gadget?.max, 0), qty: num(it.qty, 1), slot: it.slot || '', holder: canon(it.owner || ''), where: it.where || '', state: 'ok', hands: false, in: '' });
const VEH_DYN = () => ({ fuel: 100, dmg: {}, burn: 0, state: 'ok', where: '', driver: '' });
const SUIT_DYN = (s) => ({ st: 'intact', dmg: {}, where: s.where || '', worn: false });
const PROJ_DYN = () => ({ stage: 0, pct: 0 });

function baseOf(e, kind) {
    const def = kind === 'item' ? GUN_DYN(e) : kind === 'veh' ? VEH_DYN(e) : kind === 'suit' ? SUIT_DYN(e) : PROJ_DYN(e);
    const b = e.base && typeof e.base === 'object' ? e.base : {};
    const s = { ...def, ...clone(b) };
    if (!Array.isArray(s.mags)) s.mags = [];
    if (s.dmg && typeof s.dmg !== 'object') s.dmg = {};
    delete s.at;
    return s;
}

// ───────────── состояние «сейчас» = база + записи постов ─────────────

let memo = null;
export function bump() { memo = null; }
function sig() {
    const c = chat();
    const l = c[c.length - 1];
    return `${c.length}|${l?.mes?.length || 0}|${l?.swipe_id ?? 0}|${M().ver}|${Object.keys(M().posts).length}`;
}

function poolFor(items, it, holder) {
    const cal = norm(it.caliber);
    if (!cal) return null;
    for (const [id, s] of items) {
        const x = itemById(id);
        if (!x || x.kind !== 'ammo' || norm(x.caliber) !== cal) continue;
        if (same(s.holder || x.owner, holder)) return s;
    }
    return null;
}

function applyEv(ev, i, W) {
    const { items, veh, suits, proj } = W;
    const at = (map, id) => { const s = map.get(id); return s && i > s._at ? s : null; };
    switch (ev.t) {
        case 'fire': {
            const s = at(items, ev.id); if (!s) return;
            const it = itemById(ev.id);
            const n = Math.max(0, Math.min(200, num(ev.n, 1)));
            if (it && D.isGun(it.kind)) {
                const before = s.inMag;
                s.inMag = Math.max(0, s.inMag - n);
                s.fired = (s.fired || 0) + Math.min(n, before);
                if (n > before) s.dry = true;
                s.cond = Math.max(0, s.cond - n * 0.35);
            } else if (it && ['throw', 'explosive'].includes(it.kind)) s.qty = Math.max(0, s.qty - Math.max(1, n));
            else if (it && ['nonlethal', 'gadget'].includes(it.kind)) s.charges = Math.max(0, s.charges - Math.max(1, n));
            s.hands = !!(it && D.isGun(it.kind));
            s.last = i;
            return;
        }
        case 'reload': {
            const s = at(items, ev.id); if (!s) return;
            const it = itemById(ev.id); if (!it) return;
            const cap = num(it.cap, 0);
            if (s.state === 'jammed') s.state = 'ok';
            if (!cap) return;
            if (['mag', 'clip', 'belt'].includes(it.feed || 'mag') && s.mags.length) {
                s.mags.sort((a, b) => b - a);
                const take = s.mags.shift();
                if (s.inMag > 0) s.mags.push(s.inMag);
                s.inMag = Math.min(cap, take);
            } else {
                const pool = poolFor(items, it, s.holder || it.owner);
                if (pool && pool.qty > 0) { const k = Math.min(cap - s.inMag, pool.qty); pool.qty -= k; s.inMag += k; }
                else if (!['mag', 'clip', 'belt'].includes(it.feed || 'mag')) s.noAmmo = true;
                else s.noMag = true;
            }
            s.dry = false; s.last = i;
            return;
        }
        case 'draw': { const s = at(items, ev.id); if (s) { s.hands = true; s.in = ''; if (s.state === 'dropped') s.state = 'ok'; s.last = i; } return; }
        case 'holster': { const s = at(items, ev.id); if (s) { s.hands = false; s.last = i; } return; }
        case 'give': { const s = at(items, ev.id); if (s && ev.to) { s.holder = canon(ev.to); s.where = ''; s.hands = false; s.state = 'ok'; s.in = ''; s.last = i; } return; }
        case 'take': { const s = at(items, ev.id); if (s) { s.holder = canon(ev.who || s.holder); s.where = ''; s.state = 'ok'; s.in = ''; s.last = i; } return; }
        case 'drop': { const s = at(items, ev.id); if (s) { s.holder = ''; s.where = str(ev.where) || 'осталось на месте'; s.state = 'dropped'; s.hands = false; s.in = ''; s.last = i; } return; }
        case 'dirty': { const s = at(items, ev.id); if (s) { s.cond = Math.max(0, s.cond - 30); s.last = i; } return; }
        case 'clean': { const s = at(items, ev.id); if (s) { s.cond = 100; if (s.state === 'jammed') s.state = 'ok'; s.last = i; } return; }
        case 'jam': { const s = at(items, ev.id); if (s) { s.state = 'jammed'; s.last = i; } return; }
        case 'break': { const s = at(items, ev.id); if (s) { s.state = 'broken'; s.hands = false; s.last = i; } return; }
        case 'use': {
            const s = at(items, ev.id); if (!s) return;
            const it = itemById(ev.id);
            const n = Math.max(1, Math.min(50, num(ev.n, 1)));
            if (it && (it.gadget || ['gadget', 'nonlethal'].includes(it.kind)) && num(it.gadget?.max, 0) > 0) s.charges = Math.max(0, s.charges - n);
            else s.qty = Math.max(0, s.qty - n);
            s.used = (s.used || 0) + n; s.last = i;
            return;
        }
        case 'veh': {
            const s = at(veh, ev.id); if (!s) return;
            if (ev.fuel) s.fuel = clamp(s.fuel + num(ev.fuel));
            for (const [z, v] of Object.entries(ev.dmg || {})) s.dmg[z] = clamp((s.dmg[z] || 0) + num(v));
            if (ev.burn) s.burn = clamp(s.burn + num(ev.burn));
            if (ev.where) s.where = str(ev.where);
            if (ev.driver) s.driver = canon(ev.driver);
            if (ev.state && D.VSTATE[ev.state]) s.state = ev.state;
            else if (Object.values(s.dmg).some(v => v >= 85)) s.state = 'wreck';
            else if (Object.values(s.dmg).some(v => v >= 25) && s.state === 'ok') s.state = 'damaged';
            s.last = i;
            return;
        }
        case 'suit': {
            const s = at(suits, ev.id); if (!s) return;
            for (const [z, v] of Object.entries(ev.dmg || {})) s.dmg[z] = clamp((s.dmg[z] || 0) + num(v));
            if (ev.st && D.SUIT_ST[ev.st]) s.st = ev.st;
            else if (Object.values(s.dmg).some(v => v >= 30) && s.st === 'intact') s.st = 'damaged';
            if (typeof ev.worn === 'boolean') s.worn = ev.worn;
            if (ev.where) s.where = str(ev.where);
            s.last = i;
            return;
        }
        case 'lab': {
            const s = at(proj, ev.id); if (!s) return;
            if (s.stage >= D.STAGES.length - 1) { (W.labLog[ev.id] ||= []).push({ i, t: str(ev.note) || 'работа в лаборатории' }); return; }
            s.pct += 5;
            while (s.pct >= 100 && s.stage < D.STAGES.length - 1) { s.pct -= 100; s.stage++; }
            if (s.stage >= D.STAGES.length - 1) s.pct = 100;
            (W.labLog[ev.id] ||= []).push({ i, t: str(ev.note) || 'работа в лаборатории' });
            return;
        }
        case 'seen': W.seen.push({ ...ev, i }); return;
        case 'newlab': W.newlab.push({ ...ev, i }); return;
        default:
    }
}

/** Всё «сейчас»: Map id → состояние (база + посты после неё). Память на пару секунд, сброс — bump(). */
export function world() {
    const c = chat();
    const s = sig();
    if (memo && memo.chat === c && memo.sig === s && Date.now() - memo.at < 2500) return memo;
    const m = M();
    const items = new Map(), veh = new Map(), suits = new Map(), proj = new Map();
    for (const x of m.items) items.set(x.id, { ...baseOf(x, 'item'), _at: num(x.base?.at, -1) });
    for (const x of m.vehicles) veh.set(x.id, { ...baseOf(x, 'veh'), _at: num(x.base?.at, -1) });
    for (const x of m.suits) suits.set(x.id, { ...baseOf(x, 'suit'), _at: num(x.base?.at, -1) });
    for (const x of m.projects) proj.set(x.id, { ...baseOf(x, 'proj'), _at: num(x.base?.at, -1) });
    const W = { items, veh, suits, proj, seen: [], newlab: [], labLog: {} };
    for (let i = 0; i < c.length; i++) {
        const evs = eventsAt(i);
        if (!evs) continue;
        for (const ev of evs) { try { applyEv(ev, i, W); } catch (e) { console.warn('[Ангар] запись поста', i, e); } }
    }
    // 0.6: что лежит в сумке — у того же человека и там же, где сумка (дома — дома, вышла с ним — при себе)
    for (const [, x] of items) {
        if (!x.in || x.hands) continue;
        const b = items.get(x.in);
        if (!b) { x.in = ''; continue; }
        x.holder = b.holder || x.holder;
        x.where = b.where;
        x.slot = 'bag';
    }
    memo = { chat: c, sig: s, at: Date.now(), ...W };
    return memo;
}
export const dyn = (id) => world().items.get(id) || null;
export const vdyn = (id) => world().veh.get(id) || null;
export const sdyn = (id) => world().suits.get(id) || null;
export const pdyn = (id) => world().proj.get(id) || null;

/** Руками: новое «сейчас» вещи — от текущего состояния, с этого поста. */
function rebase(e, cur, patch) {
    const keep = { ...cur, ...patch };
    for (const k of ['_at', 'last', 'fired', 'used', 'dry', 'noAmmo', 'noMag']) delete keep[k];
    e.base = { ...clone(keep), at: lastIndex() };
    touch();
}
export function setDyn(id, patch) { const it = itemById(id); const cur = dyn(id); if (it && cur) rebase(it, cur, patch); }
export function setVdyn(id, patch) { const v = vehById(id); const cur = vdyn(id); if (v && cur) rebase(v, cur, patch); }
export function setSdyn(id, patch) { const s = suitById(id); const cur = sdyn(id); if (s && cur) rebase(s, cur, patch); }
export function setPdyn(id, patch) { const p = projById(id); const cur = pdyn(id); if (p && cur) rebase(p, cur, patch); }

// ───────────── вещи ─────────────

export const itemById = (id) => M().items.find(x => x.id === id) || null;
export const vehById = (id) => M().vehicles.find(x => x.id === id) || null;
export const suitById = (id) => M().suits.find(x => x.id === id) || null;
export const projById = (id) => M().projects.find(x => x.id === id) || null;
export const matById = (id) => M().materials.find(x => x.id === id) || null;
export const stashById = (id) => M().stashes.find(x => x.id === id) || null;

// ───────────── 0.5: тайники по дому (расширение «Дом») ─────────────
// Тайник с комнатой: { id, name: «Гостиная: под подушкой дивана», place, note, secret, room: id комнаты Дома, home: id дома }.
// Имя с комнатой — потому что вещь лежит в тайнике по имени (where), а «под подушкой» бывает и в спальне.

/** Дом эпохи от Дома: { id, place, rooms: [{ id, name }] } или null (Дома нет). */
export function domHome() { try { const h = globalThis.Dom?.home?.(); return h && Array.isArray(h.rooms) && h.rooms.length ? h : null; } catch { return null; } }
const spotOf = (name) => { const s = str(name); const i = s.indexOf(':'); return i > 0 ? s.slice(i + 1).trim() || s : s; };
/** Тайник в комнате Дома: найти по комнате и месту или завести. */
export function homeStash(roomId, name, { note = '', secret = true } = {}) {
    const h = domHome();
    const r = h?.rooms.find(x => x.id === roomId);
    if (!r) return null;
    const spot = cut(spotOf(name) || 'тайник', 60);
    const full = `${r.name}: ${spot}`;
    const m = M();
    let st = m.stashes.find(x => x.room === roomId && (!x.home || x.home === h.id) && norm(spotOf(x.name)) === norm(spot));
    if (!st) { st = { id: uid(), name: full, place: `${h.place} · ${r.name}`, note: cut(str(note), 200), secret: !!secret, room: roomId, home: h.id }; m.stashes.push(st); touch(); }
    return st;
}
/** Тайники комнаты Дома и что в них лежит (сломанное и потерянное — нет). */
export function stashesIn(roomId) {
    const h = domHome();
    const r = h?.rooms.find(x => x.id === roomId);
    if (!r) return [];
    const W = world();
    const m = M();
    const pre = norm(`${r.name}:`);
    return m.stashes.filter(x => (x.room === roomId && (!x.home || x.home === h.id)) || (!x.room && norm(x.name).startsWith(pre))).map(x => ({
        id: x.id, name: x.name, spot: spotOf(x.name), secret: !!x.secret, note: x.note || '',
        items: m.items.filter(it => { const d = W.items.get(it.id); return d && norm(d.where) === norm(x.name) && !d.hands && !['lost', 'broken'].includes(d.state); })
            .map(it => ({ id: it.id, name: it.name, kind: it.kind, kindName: D.kindName(it.kind), owner: it.owner, img: it.img || '', homemade: !!it.homemade })),
    }));
}
/** Модели: тайники комнаты, где сцена, — чтобы в драке рука шла туда, где правда лежит. */
export function stashLine() {
    const c = cfg();
    if (c.stashNote === 'off') return '';
    let room = '';
    try { room = globalThis.Dom?.roomOf?.(clock().loc) || ''; } catch { /* */ }
    if (!room) return '';
    const list = stashesIn(room).filter(x => x.items.length);
    if (!list.length) return '';
    return `[Тайники в этой комнате (знают только хозяева; достают, только если до этого дойдёт по сцене): ${list.map(x => `${x.spot} — ${x.items.map(it => `${it.name}${it.owner ? ` (${short(it.owner)})` : ''}`).join(', ')}`).join('; ')}]`;
}

const STAT_KEYS = ['dmg', 'acc', 'range', 'conceal', 'noise', 'reliab'];
function cleanStats(s) {
    const o = {};
    if (!s || typeof s !== 'object') return o;
    for (const k of STAT_KEYS) if (s[k] != null && s[k] !== '') o[k] = Math.max(1, Math.min(5, Math.round(num(s[k], 3))));
    for (const k of ['weight', 'eff', 'rate']) if (s[k] != null && str(s[k])) o[k] = cut(str(s[k]), 40);
    return o;
}

/** Любой ответ модели или формы → чистая вещь оружейной. */
export function normItem(x, defaults = {}) {
    const kind = D.KINDS.some(k => k[0] === str(x?.kind)) ? str(x.kind) : (defaults.kind || 'other');
    const it = {
        id: uid(), kind, name: cut(str(x?.name) || D.kindName(kind), 80), model: cut(str(x?.model), 80), desc: cut(str(x?.desc), 900),
        img: str(x?.img), owner: canon(str(x?.owner) || defaults.owner || ''), src: defaults.src || str(x?.src) || 'me', created: storyDay() || '',
        price: x?.price != null ? cut(str(x.price), 40) : '', from: cut(str(x?.from) || defaults.from || '', 60),
        caliber: cut(str(x?.caliber), 40), cap: Math.max(0, Math.min(250, Math.round(num(x?.cap, 0)))),
        feed: D.FEEDS[str(x?.feed)] ? str(x.feed) : (D.FEED_BY_KIND[kind] || (D.isGun(kind) ? 'mag' : 'none')),
        ammo: D.AMMO_TYPES.some(a => a[0] === str(x?.ammo)) ? str(x.ammo) : 'fmj',
        mods: arr(x?.mods).map(m => cut(str(m), 50)).filter(Boolean).slice(0, 8),
        stats: cleanStats(x?.stats), story: cut(str(x?.story), 400), why: cut(str(x?.why), 240), lock: !!x?.lock,
        slot: D.slotById(str(x?.slot)) ? str(x.slot) : '', where: cut(str(x?.where), 80),
        qty: Math.max(0, Math.round(num(x?.qty, ['ammo', 'throw', 'explosive'].includes(kind) ? (kind === 'ammo' ? 50 : 2) : 1))),
    };
    if (x?.homemade) it.homemade = true;   // 0.5: самоделка Хеди для дома (не проект лабы)
    if (kind === 'gadget' || kind === 'nonlethal' || x?.gadget) {
        const g = x?.gadget || {};
        it.gadget = {
            does: cut(str(g.does) || str(x?.does), 300), max: Math.max(0, Math.min(99, Math.round(num(g.max ?? g.charges, kind === 'gadget' ? 3 : 0)))),
            recharge: cut(str(g.recharge), 80), side: cut(str(g.side), 200), limit: cut(str(g.limit), 200),
            reliab: Math.max(1, Math.min(5, Math.round(num(g.reliab, x?.proto ? 2 : 4)))), proto: !!(g.proto ?? x?.proto),
        };
    }
    if (kind === 'armor' || x?.armor) { const a = x?.armor || {}; it.armor = { level: Math.max(1, Math.min(5, Math.round(num(a.level ?? x?.level, 3)))), covers: cut(str(a.covers) || 'корпус', 80) }; }
    if (kind === 'legend' || x?.legend) { const l = x?.legend || {}; it.legend = { alias: cut(str(l.alias) || str(x?.alias), 80), nation: cut(str(l.nation) || str(x?.nation), 40), docs: cut(str(l.docs) || str(x?.docs), 120), cover: cut(str(l.cover) || str(x?.cover), 160), burned: !!l.burned, note: cut(str(l.note), 200) }; }
    if (kind === 'disguise' || x?.disguise) { const g = x?.disguise || {}; it.disguise = { parts: cut(str(g.parts) || str(x?.parts), 200), look: cut(str(g.look) || str(x?.look), 200) }; }
    const mags = Math.max(0, Math.min(12, Math.round(num(x?.mags, D.isGun(it.kind) && it.feed === 'mag' ? 2 : 0))));
    it.base = { at: lastIndex(), inMag: it.cap, mags: Array.from({ length: mags }, () => it.cap), cond: 100, charges: it.gadget?.max || 0, qty: it.qty, slot: it.slot, holder: it.owner, where: it.where, state: 'ok', hands: false };
    return it;
}
export function addItem(x, defaults = {}) {
    const it = x?.id && x?.base ? x : normItem(x, defaults);
    M().items.unshift(it);
    touch();
    return it;
}
export function delItem(id) {
    const m = M();
    m.items = m.items.filter(x => x.id !== id);
    m.table.pick = m.table.pick.filter(x => x !== id);
    for (const v of m.vehicles) v.stash = arr(v.stash).filter(x => x !== id);
    touch();
}
// ───────────── 0.6: сумки ─────────────
// Сумка — вещь (вид «Снаряжение») с полем bag: { type, cap, skin, scen, lay, layScen, ai }. Что в ней — у вещи dyn.in
// (id сумки) и слот 'bag'; у кого и где — как у сумки (проход в world): сумка дома — всё в ней дома, вышла с человеком —
// всё в ней при себе. Взял в руки, отдал, забрали, выронил — вынуто (applyEv). Скин — вещь шкафа Гардероба (bag.skin).
export const isBag = (it) => !!it && !!it.bag && typeof it.bag === 'object';
export const bagById = (id) => { const it = itemById(id); return isBag(it) ? it : null; };
export function bagsOf(who) { return M().items.filter(it => isBag(it) && (same(it.owner, who) || same(dyn(it.id)?.holder, who))); }
export const sizeOf = (it) => (isBag(it) ? 3 : num(D.SIZE[it?.kind], 1));
export function bagItems(bag) {
    if (!bag) return [];
    const W = world();
    return M().items.filter(it => it.id !== bag.id && W.items.get(it.id)?.in === bag.id && W.items.get(it.id)?.state !== 'broken');
}
export const bagCap = (bag) => Math.max(1, Math.round(num(bag?.bag?.cap, D.bagType(bag?.bag?.type).cap)));
export const bagUsed = (bag) => Math.round(bagItems(bag).reduce((a, it) => a + sizeOf(it), 0) * 2) / 2;
/** Сумка с человеком (не дома, не в тайнике). */
export const bagWith = (bag) => { const s = bag ? dyn(bag.id) : null; return !!s && !s.where && !!s.holder && !['lost', 'broken'].includes(s.state); };
export function addBag(x = {}) {
    const t = D.bagType(str(x.type));
    const it = normItem({ kind: 'gear', name: str(x.name) || t.name, owner: x.owner || userName(), where: x.where ?? 'дома', desc: str(x.desc) }, { src: x.src || 'me' });
    it.bag = { type: t.id, cap: Math.max(1, Math.round(num(x.cap, t.cap))), skin: '', scen: D.bagScen(str(x.scen)).id, lay: '', layScen: '' };
    if (x.seed) it.bag.seed = true;
    M().items.unshift(it);
    touch();
    return it;
}
/** Её 15.12: у Хеди сумка, рюкзак и клатч, у Баки сумка и рюкзак — раз на чат (удалённая не вернётся). */
export function seedBags() {
    const m = M();
    if (m.bagSeed) return 0;
    const old = era().id === 'ssr';
    const hedy = userName();
    const bucky = cast().find(n => /баки|bucky|барнс|barnes/i.test(n)) || '';
    let n = 0;
    const put = (who, list) => { if (!who || bagsOf(who).length) return; for (const [type, name] of list) { addBag({ type, name, owner: who, seed: true }); n++; } };
    if (isHedy(hedy)) put(hedy, old ? D.BAG_SEED.hedy40 : D.BAG_SEED.hedy);
    put(bucky, old ? D.BAG_SEED.bucky40 : D.BAG_SEED.bucky);
    m.bagSeed = 1;
    touch();
    return n;
}
/** Положить в сумку, если влезет. → { ok, need, free } */
export function packIn(itemId, bagId) {
    const it = itemById(itemId), bag = bagById(bagId);
    if (!it || !bag || isBag(it)) return { ok: false, need: 0, free: 0 };
    const cur = dyn(it.id);
    const need = sizeOf(it);
    const free = bagCap(bag) - bagUsed(bag) + (cur?.in === bag.id ? need : 0);
    if (need > free + 1e-9) return { ok: false, need, free };
    const b = dyn(bag.id);
    setDyn(it.id, { in: bag.id, slot: 'bag', hands: false, holder: b?.holder || canon(bag.owner) || cur?.holder || '', where: b?.where || '' });
    return { ok: true, need, free: free - need };
}
/** Вынуть: остаётся там, где была сумка (дома — дома, при себе — при себе). */
export function unpack(itemId) {
    const s = dyn(itemId);
    if (!s?.in) return false;
    setDyn(itemId, { in: '', slot: '' });
    return true;
}
function wdWear(who, skin, on) {
    try { if (skin && who && globalThis.Wardrobe?.wearItem) globalThis.Wardrobe.wearItem(who, skin, on); } catch (e) { console.warn('[Ангар] Гардероб: сумка', e); }
}
/** «Выхожу» — сумка на человеке, всё в ней — при себе; в Гардеробе надевается её скин; сборы — в следующий пост. */
export function bagTake(bagId, who = '') {
    const bag = bagById(bagId);
    if (!bag) return null;
    const owner = canon(who) || canon(bag.owner) || userName();
    const t = D.bagType(bag.bag.type);
    setDyn(bag.id, { holder: owner, where: '', slot: t.slot, hands: false, in: '' });
    wdWear(owner, bag.bag.skin, true);
    const list = bagItems(bag);
    arm('pack', `[Сборы (Ангар): ${short(owner)} берёт с собой «${bag.name}»${bag.model ? ` (${bag.model})` : ''} — ${list.length ? `внутри: ${list.map(it => it.name).join(', ')}` : 'пустую'}. Что в сумке — не под рукой: достать — это время. Если к месту — покажи коротко.]`, { key: `bag:${bag.id}` });
    logFeed(`${short(owner)}: «${bag.name}» с собой${list.length ? ` (${list.length})` : ''}`, 'arm');
    touch();
    return bag;
}
export function bagHome(bagId, where = 'дома') {
    const bag = bagById(bagId);
    if (!bag) return null;
    const s = dyn(bag.id);
    setDyn(bag.id, { where: str(where) || 'дома', slot: '', hands: false });
    wdWear(s?.holder || bag.owner, bag.bag.skin, false);
    return bag;
}
/** Скин из Гардероба: картинка и как выглядит; '' — снять скин. */
export function setSkin(bagId, wdId) {
    const bag = bagById(bagId);
    if (!bag) return null;
    const w = wdId && globalThis.Wardrobe?.item ? globalThis.Wardrobe.item(wdId) : null;
    bag.bag.skin = w ? w.id : '';
    bag.model = w ? cut(w.name, 80) : '';
    if (w?.img) bag.img = w.img;
    touch();
    return w;
}
/** Что забыли — сразу, по правилам: стволы без патронов, тело Хеди, сцена. [{ t, why, add }] — add: вещь, которую можно положить. */
export function forgotRules(bag, scenId = bag?.bag?.scen) {
    if (!bag) return [];
    const W = world();
    const who = canon(W.items.get(bag.id)?.holder || bag.owner) || userName();
    const scen = D.bagScen(scenId).id;
    const inBag = bagItems(bag);
    const onMe = carried(who).filter(it => it.id !== bag.id && !inBag.includes(it));
    const have = [...inBag, ...onMe];
    const mine = M().items.filter(it => !isBag(it) && (same(it.owner, who) || same(W.items.get(it.id)?.holder, who)) && !['lost', 'broken'].includes(W.items.get(it.id)?.state));
    const txt = (it) => norm(`${it.name} ${it.model} ${it.desc} ${it.gadget?.does || ''}`);
    const has = (re) => have.some(it => re.test(txt(it)));
    const spare = (pred) => mine.find(it => pred(it) && !have.includes(it))?.id || '';
    const out = [];
    for (const g of have.filter(it => D.isGun(it.kind) && it.cap)) {
        const st = W.items.get(g.id);
        const box = mine.find(it => it.kind === 'ammo' && norm(it.caliber) && norm(it.caliber) === norm(g.caliber));
        if (st && !st.mags.length && !(box && have.includes(box))) out.push({ t: `Патроны к «${g.name}»`, why: `${st.inMag}/${g.cap} в магазине, запасных нет`, add: box && !have.includes(box) ? box.id : '' });
    }
    if (isHedy(who) && pregnant() && !has(/сахар|глюкоз|перекус|батончик|орех|сок/)) out.push({ t: 'Перекус или глюкоза', why: 'беременна — сахар может упасть', add: spare(it => /сахар|глюкоз|перекус|батончик/.test(txt(it))) });
    if ((scen === 'mission' || scen === 'cover') && !has(/аптеч|жгут|бинт|гемостат|медпак/)) out.push({ t: 'Аптечка или жгут', why: scen === 'mission' ? 'на задание без аптечки не ходят' : 'маленькая — не выдаст легенду', add: spare(it => /аптеч|жгут|бинт|гемостат|медпак/.test(txt(it))) });
    if (scen === 'cover' && !have.some(it => it.kind === 'legend')) out.push({ t: 'Документы легенды', why: 'без паспорта — провал на первой проверке', add: spare(it => it.kind === 'legend') });
    if (scen === 'mission' && !has(/рация|горошин|наушник|коммуникат|передатчик|связ/)) out.push({ t: 'Связь', why: 'рация или горошина в ухо', add: spare(it => /рация|горошин|наушник|коммуникат|передатчик/.test(txt(it))) });
    if (scen === 'mission' && !have.some(it => D.isGun(it.kind) || ['knife', 'melee', 'nonlethal'].includes(it.kind))) out.push({ t: 'Оружие', why: 'на задание — ни ствола, ни ножа', add: spare(it => D.isGun(it.kind)) });
    const h = clock().hour;
    if (scen === 'mission' && h != null && (h >= 20 || h < 6) && !has(/фонар|тепловиз|мгла|ночн/)) out.push({ t: 'Фонарь', why: 'ночь', add: spare(it => /фонар|тепловиз|мгла/.test(txt(it))) });
    return out.slice(0, 6);
}
/** Что забыли — умной моделью: по сцене, телу, делу и тому, что уже взял. Ответ — в bag.bag.ai. */
export async function forgotAsk(bag, scenId = bag?.bag?.scen) {
    const W = world();
    const who = canon(W.items.get(bag.id)?.holder || bag.owner) || userName();
    const scen = D.bagScen(scenId);
    const inBag = bagItems(bag);
    const onMe = carried(who).filter(it => it.id !== bag.id && !inBag.includes(it));
    const rest = M().items.filter(it => !isBag(it) && !inBag.includes(it) && !onMe.includes(it) && (same(it.owner, who) || same(W.items.get(it.id)?.holder, who)) && !['lost', 'broken'].includes(W.items.get(it.id)?.state)).slice(0, 40);
    const line = (it) => `${it.name}${it.caliber ? ` (${it.caliber})` : ''}${ammoLine(it) ? ` ${ammoLine(it)}` : ''}`;
    const body = await bodyNow(who).catch(() => '');
    const sys = `Ты — напарник-квартирмейстер в ролевой истории. ${STYLE} Человек собирает сумку перед выходом. Назови, что он забыл (0–5 пунктов): по сцене, по делу, по телу и по тому, что уже взял. Не повторяй то, что уже в сумке или при нём. Если забытое есть у него — дай его id из списка «Ещё есть». Ответ — только JSON: {"forgot":[{"t":"что, 2–5 слов","why":"почему, коротко","id":"id или пусто"}]}`;
    const usr = `${ERA_LINE()}\nКто: ${short(who)}. Куда: ${scen.name}. Сумка: «${bag.name}»${bag.model ? ` (${bag.model})` : ''}, место ${bagUsed(bag)}/${bagCap(bag)}.\nВ сумке: ${inBag.map(line).join('; ') || 'пусто'}\nПри себе: ${onMe.map(line).join('; ') || 'ничего'}\nЕщё есть (id — что): ${rest.map(it => `${it.id} — ${line(it)}`).join('; ') || 'ничего'}${body ? `\nТело: ${body}` : ''}`;
    const j = await askJson(sys, usr, 900, 'что забыли', (x) => x && Array.isArray(x.forgot));
    const ids = new Set(rest.map(it => it.id));
    const list = arr(j?.forgot).map(x => ({ t: cut(str(x?.t), 60), why: cut(str(x?.why), 160), add: ids.has(str(x?.id)) ? str(x.id) : '' })).filter(x => x.t).slice(0, 5);
    bag.bag.ai = { scen: scen.id, at: lastIndex(), list };
    touch();
    return list;
}
/** Раскладка по сцене: сумка открыта, всё, что в ней, разложено рядом (рисует Гардероб через Life). */
export async function drawLay(bag, scenId = bag?.bag?.scen) {
    if (!A?.drawPicture) throw new Error('Рисую через Life → Гардероб, а их нет. Можно загрузить свою картинку.');
    const scen = D.bagScen(scenId);
    const t = D.bagType(bag.bag.type);
    const old = era().id === 'ssr';
    const list = bagItems(bag).map(it => it.model || it.name).slice(0, 14);
    const prompt = `${old ? '1940s ' : ''}Knolling flat lay photo, top-down: ${bag.model || bag.name} (${t.id}) lying open on ${scen.id === 'mission' ? 'a dark workbench' : scen.id === 'evening' ? 'a vanity table' : 'a wooden table'}, its contents neatly arranged around it${list.length ? `: ${list.join(', ')}` : ''}. Packed for ${scen.en}${old ? ' in 1943' : ''}. Soft directional light, realistic materials, no people, no text.`;
    const url = await A.drawPicture(prompt, { aspect: '4:3', max: 1400, prefix: 'angar_bag' });
    bag.bag.lay = url;
    bag.bag.layScen = scen.id;
    touch();
    return url;
}

// ───────────── 0.6: костюм ↔ Гардероб (образ «Миссия») ─────────────
// Её выбор 15.12: костюм из Ангара — образ «Миссия» на владельце в Гардеробе (в полный рост; «Надеть» там = надет тут).
// Вид, броню и системы ведёт Ангар; что она меняет в образе — живёт в Гардеробе (в Ангар не тянем). s.wd = { set, worn }.
export const wdKey = (s) => `angar:${s.id}`;
export function suitLook(s) { try { return s?.wd && globalThis.Wardrobe?.missionOf ? globalThis.Wardrobe.missionOf(wdKey(s)) : null; } catch { return null; } }
/** Надет ли. С образом в Гардеробе: «Надеть/Снять» там подхватывается сюда — кто поменял последним, тот и прав. */
export function suitWorn(s) {
    const d = s ? sdyn(s.id) : null;
    if (!d) return false;
    const look = suitLook(s);
    if (look && typeof look.worn === 'boolean' && look.worn !== !!s.wd.worn) {
        s.wd.worn = look.worn;
        if (look.worn !== !!d.worn) { setSdyn(s.id, { worn: look.worn, where: look.worn ? 'на нём' : d.where === 'на нём' ? '' : d.where }); return look.worn; }
        save();
    }
    return !!d.worn;
}
/** Надеть/снять здесь — и в Гардеробе. */
export function setWorn(s, on) {
    const d = sdyn(s.id);
    if (!d) return;
    setSdyn(s.id, { worn: !!on, where: on ? 'на нём' : d.where === 'на нём' ? '' : d.where });
    if (s.wd) {
        try { globalThis.Wardrobe?.wearMission?.(wdKey(s), !!on); } catch (e) { console.warn('[Ангар] Гардероб: надеть', e); }
        s.wd.worn = !!on;
        save();
    }
}
async function suitBrief(s) {
    const sys = 'You write short visual briefs for an illustrator. English, 35–70 words, one paragraph: the whole outfit as worn — silhouette, materials, colours, armour plates and seams, fastenings, boots, gloves, any visible tech; era-accurate. No faces, no names, no logos, no weapons in hands. Answer JSON only: {"prompt":"..."}';
    const usr = `${ERA_LINE()}\nКостюм: ${s.name} (${D.SKINDS.find(k => k[0] === s.kind)?.[1] || s.kind}, броня ${s.armor}/5), чей: ${short(s.who)}.${s.look ? `\nКак выглядит: ${s.look}` : ''}${s.note ? `\nО нём: ${s.note}` : ''}${s.systems.length ? `\nСистемы: ${s.systems.map(y => y.name).join(', ')}` : ''}${s.upgrades.length ? `\nАпгрейды: ${s.upgrades.map(u => u.name).join(', ')}` : ''}`;
    const j = await askJson(sys, usr, 600, 'образ костюма', (x) => x && str(x.prompt));
    return cut(str(j?.prompt), 700);
}
/** Костюм → образ «Миссия» в Гардеробе (Гардероб 1.9+). Промт — по-английски от умной модели, нет её — по-русски. */
export async function toWardrobe(s, { draw = true } = {}) {
    const W = globalThis.Wardrobe;
    if (!s || !W?.upsertMission) return null;
    let prompt = '';
    try { prompt = await suitBrief(s); } catch (e) { console.warn('[Ангар] образ костюма: промт', e); }
    const desc = cut([s.look, s.note].filter(Boolean).join(' '), 400);
    const r = W.upsertMission({ key: wdKey(s), owner: canon(s.who) || userName(), name: s.name, prompt: prompt || desc, desc, draw });
    if (!r) return null;
    s.wd = { set: r.setId, worn: !!W.missionOf?.(wdKey(s))?.worn };
    touch();
    return r;
}

// ───────────── 0.6: для Life → Вещи и Гараж ─────────────
/** Всё Ангара у человека: вещи (и сумки, и что в них), костюмы, техника. on — при себе сейчас (костюм — надет). */
export function inventory(who) {
    const out = { items: [], vehicles: [] };
    if (!who || !hasChat()) return out;
    const W = world();
    for (const it of M().items) {
        const st = W.items.get(it.id);
        if (!st || st.state === 'lost' || !(same(it.owner, who) || same(st.holder, who))) continue;
        if (it.kind === 'ammo' && !num(st.qty)) continue;
        const on = same(st.holder, who) && !st.where && st.state !== 'broken';
        const bag = st.in ? itemById(st.in) : null;
        const bt = isBag(it) ? D.bagType(it.bag.type) : null;
        const place = bag ? `${D.bagType(bag.bag?.type).word} «${bag.name}»` : st.hands ? 'в руках' : bt && on ? bt.on : D.slotById(st.slot)?.short || '';
        out.items.push({ id: it.id, kind: isBag(it) ? 'bag' : 'item', name: it.name, img: it.img || '', ico: D.kindOf(it.kind)[2], gun: D.isGun(it.kind),
            sub: [it.model && it.model !== it.name ? it.model : D.kindName(it.kind), ammoLine(it, st)].filter(Boolean).join(' · '),
            on, where: on ? place || 'при себе' : st.where || 'дома', inBag: bag ? bag.name : '', state: st.state,
            bag: isBag(it) ? { type: it.bag.type, used: bagUsed(it), cap: bagCap(it), n: bagItems(it).length } : null });
    }
    for (const s of M().suits) {
        if (!same(s.who, who)) continue;
        const d = sdyn(s.id);
        if (!d || d.st === 'lost') continue;
        const worn = suitWorn(s);
        out.items.push({ id: s.id, kind: 'suit', name: s.name, img: s.img || suitLook(s)?.img || '', ico: 'shield', gun: false,
            sub: [D.SKINDS.find(k => k[0] === s.kind)?.[1], `броня ${s.armor}/5`].filter(Boolean).join(' · '), on: worn, where: worn ? 'надет' : d.where || 'дома', inBag: '', state: d.st });
    }
    for (const v of M().vehicles) {
        const d = vdyn(v.id);
        if (!d || !(same(v.owner, who) || same(d.driver, who))) continue;
        out.vehicles.push({ id: v.id, name: v.name, img: v.img || '', ico: D.vkindOf(v.kind)[2], sub: [v.model, D.vkindOf(v.kind)[1]].filter(Boolean).join(' · '),
            where: d.where || '', line: `${D.FUEL[v.fuelType] || 'бак'} ${d.fuel}%`, state: d.state, driver: d.driver || '' });
    }
    return out;
}

/** Что у человека с собой (держит, на нём, в его сумке) — не в тайниках. */
export function carried(who) {
    const W = world();
    return M().items.filter(it => { const s = W.items.get(it.id); return s && same(s.holder, who) && !s.where && !['lost', 'broken'].includes(s.state) && it.kind !== 'ammo'; });
}
export function ammoOf(who) {
    const W = world();
    return M().items.filter(it => it.kind === 'ammo' && same(W.items.get(it.id)?.holder || it.owner, who));
}
export function itemsWhere(where) {
    const W = world();
    return M().items.filter(it => norm(W.items.get(it.id)?.where) === norm(where));
}
/** Строка патронов: «3/15 · +2 маг.» */
export function ammoLine(it, s = dyn(it.id)) {
    if (!s) return '';
    if (D.isGun(it.kind) && it.cap) return `${s.inMag}/${it.cap}${s.mags.length ? ` · +${s.mags.length} маг.` : ''}`;
    if (it.gadget?.max) return `${s.charges}/${it.gadget.max} зар.`;
    if (['throw', 'explosive', 'ammo'].includes(it.kind)) return `×${s.qty}`;
    return '';
}
export const empty = (it, s = dyn(it.id)) => !!s && D.isGun(it.kind) && it.cap > 0 && s.inMag <= 0;

// ───────────── ручные действия с вещью ─────────────

export function reloadNow(id) {
    const it = itemById(id); const s = dyn(id);
    if (!it || !s || !it.cap) return '';
    const W = world();
    const next = { mags: [...s.mags], inMag: s.inMag, state: s.state === 'jammed' ? 'ok' : s.state };
    if (['mag', 'clip', 'belt'].includes(it.feed) && next.mags.length) {
        next.mags.sort((a, b) => b - a);
        const take = next.mags.shift();
        if (next.inMag > 0) next.mags.push(next.inMag);
        next.inMag = take;
    } else {
        const pool = M().items.find(x => x.kind === 'ammo' && norm(x.caliber) === norm(it.caliber) && same(W.items.get(x.id)?.holder || x.owner, s.holder || it.owner));
        const ps = pool && W.items.get(pool.id);
        if (!ps || ps.qty <= 0) return 'нечем: нет магазинов и патронов этого калибра';
        const k = Math.min(it.cap - next.inMag, ps.qty);
        setDyn(pool.id, { qty: ps.qty - k });
        next.inMag += k;
    }
    setDyn(id, next);
    return `${it.name}: ${next.inMag}/${it.cap}`;
}
export function fillMags(id, n = null) {
    const it = itemById(id); const s = dyn(id);
    if (!it || !s || !it.cap) return;
    const count = n == null ? Math.max(s.mags.length, 2) : Math.max(0, Math.min(12, n));
    setDyn(id, { inMag: it.cap, mags: Array.from({ length: count }, () => it.cap), state: 'ok' });
}

// ───────────── гараж ─────────────

export function normVeh(x, defaults = {}) {
    const kind = D.VKINDS.some(k => k[0] === str(x?.kind)) ? str(x.kind) : 'car';
    const st = x?.stats || {};
    const v = {
        id: uid(), kind, name: cut(str(x?.name) || D.vkindOf(kind)[1], 80), model: cut(str(x?.model), 80), color: cut(str(x?.color), 40),
        plate: cut(str(x?.plate), 20), fake: cut(str(x?.fake), 20), desc: cut(str(x?.desc), 700), img: str(x?.img),
        owner: canon(str(x?.owner) || defaults.owner || ''), src: defaults.src || 'me', created: storyDay() || '', price: x?.price != null ? cut(str(x.price), 40) : '',
        fuelType: D.FUEL[str(x?.fuelType)] ? str(x.fuelType) : (kind === 'ship' ? 'warp' : kind === 'jet' ? 'jet' : kind === 'boat' ? 'diesel' : 'gas'),
        stats: { speed: Math.max(1, Math.min(5, Math.round(num(st.speed, 3)))), handling: Math.max(1, Math.min(5, Math.round(num(st.handling, 3)))), armor: Math.max(1, Math.min(5, Math.round(num(st.armor, 1)))), seats: Math.max(1, Math.min(60, Math.round(num(st.seats, kind === 'bike' ? 2 : 5)))), range: Math.max(0, Math.round(num(st.range, kind === 'bike' ? 300 : 600))) },
        mods: arr(x?.mods).map(m => (typeof m === 'string' ? { name: cut(m, 60), from: '' } : { name: cut(str(m?.name), 60), from: cut(str(m?.from), 30) })).filter(m => m.name).slice(0, 12),
        stash: [], story: cut(str(x?.story), 400), why: cut(str(x?.why), 240),
    };
    v.base = { at: lastIndex(), fuel: clamp(x?.fuel ?? 100), dmg: {}, burn: 0, state: 'ok', where: cut(str(x?.where), 80), driver: '' };
    return v;
}
export function addVeh(x, defaults = {}) { const v = x?.id && x?.base ? x : normVeh(x, defaults); M().vehicles.unshift(v); touch(); return v; }
export function delVeh(id) { const m = M(); m.vehicles = m.vehicles.filter(x => x.id !== id); touch(); }
export function vehDmg(v, s = vdyn(v.id)) {
    if (!s) return 0;
    const z = D.zonesOf(v.kind).map(([k]) => s.dmg[k] || 0);
    return z.length ? Math.round(z.reduce((a, b) => a + b, 0) / z.length) : 0;
}
export const kmLeft = (v, s = vdyn(v.id)) => (s ? Math.round(num(v.stats?.range, 600) * s.fuel / 100) : 0);
/** Ремонт у механика: грубая цена по урону. */
export const repairCost = (v, s = vdyn(v.id)) => Math.round(Object.values(s?.dmg || {}).reduce((a, b) => a + b, 0) * (v.kind === 'jet' || v.kind === 'ship' ? 900 : v.kind === 'bike' ? 18 : 35) / 10) * 10;

// ───────────── костюмы ─────────────

export function normSuit(x, defaults = {}) {
    const kind = D.SKINDS.some(k => k[0] === str(x?.kind)) ? str(x.kind) : 'hero';
    const s = {
        id: uid(), who: canon(str(x?.who) || defaults.who || ''), name: cut(str(x?.name) || 'Костюм', 80), kind, look: cut(str(x?.look), 600),
        img: str(x?.img), note: cut(str(x?.note), 600), src: defaults.src || 'me', created: storyDay() || '',
        armor: Math.max(1, Math.min(5, Math.round(num(x?.armor, kind === 'hero' ? 4 : 2)))),
        systems: arr(x?.systems).map(y => (typeof y === 'string' ? { id: uid(), name: cut(y, 60), pct: 100 } : { id: uid(), name: cut(str(y?.name), 60), pct: clamp(y?.pct ?? 100) })).filter(y => y.name).slice(0, 10),
        upgrades: arr(x?.upgrades).map(y => (typeof y === 'string' ? { name: cut(y, 80), from: '' } : { name: cut(str(y?.name), 80), from: cut(str(y?.from), 30) })).filter(y => y.name).slice(0, 12),
        main: !!x?.main, key: str(x?.key), why: cut(str(x?.why), 240),
    };
    const def = D.SUIT_STATS[kind] || D.SUIT_STATS.other;
    const st = x?.stats || {};
    s.stats = { mob: Math.max(1, Math.min(5, Math.round(num(st.mob, def.mob)))), stealth: Math.max(1, Math.min(5, Math.round(num(st.stealth, def.stealth)))), power: Math.max(1, Math.min(5, Math.round(num(st.power, def.power)))) };
    s.base = { at: lastIndex(), st: 'intact', dmg: {}, where: cut(str(x?.where), 80), worn: false };
    return s;
}
/** Статы костюма (подвижность, скрытность, автономность): у старых костюмов — по виду, один раз. */
export function suitStats(s) {
    if (!s.stats || typeof s.stats !== 'object') s.stats = { ...(D.SUIT_STATS[s.kind] || D.SUIT_STATS.other) };
    return s.stats;
}
/** Наноткань: раз в день истории мелкий урон по зонам сходит сам (−25%). */
export function selfFix(s) {
    if (!s?.selfFix) return false;
    const day = storyDay() || 'x';
    if (s.fixDay === day) return false;
    const d = sdyn(s.id);
    if (!d) return false;
    const dmg = {};
    for (const [z] of D.SZONES) dmg[z] = Math.max(0, (d.dmg[z] || 0) - 25);
    setSdyn(s.id, { dmg });
    s.fixDay = day;
    touch();
    return true;
}
export function addSuit(x, defaults = {}) { const s = x?.id && x?.base ? x : normSuit(x, defaults); M().suits.unshift(s); touch(); return s; }
export function delSuit(id) {
    const m = M();
    const s = suitById(id);
    if (s?.life) m.hide = [...new Set([...m.hide, `suit:${norm(s.who)}`])];
    m.suits = m.suits.filter(x => x.id !== id);
    touch();
}

/** Основной костюм → Life → Герои: кадры Оператора видят, как он выглядит, и берут картинку рефом. */
export function heroSync(s) {
    if (!cfg().syncHero || !s) return false;
    try {
        const ls = A?.settings?.();
        if (!ls) return false;
        if (!ls.hero || typeof ls.hero !== 'object') ls.hero = {};
        if (!ls.hero.list || typeof ls.hero.list !== 'object') ls.hero.list = {};
        let k = Object.keys(ls.hero.list).find(n => same(n, s.who));
        if (!k) { k = canon(s.who); ls.hero.list[k] = { alias: '', eras: [] }; }
        const h = ls.hero.list[k];
        if (s.look) { h.suitLook = cut(s.look, 400); h.suitHand = true; }
        if (s.img) h.suitImg = s.img;
        A.saveSettings?.();
        return true;
    } catch (e) { console.warn('[Ангар] костюм → Герои', e); return false; }
}
/** Костюмы, которые уже описаны в Life → Герои: подтянуть сюда (раз, без дублей). */
export function heroImport() {
    let n = 0;
    try {
        const list = A?.settings?.()?.hero?.list || {};
        const y = storyYear();
        const yr = (v) => Number(String(v || '').slice(0, 4)) || null;
        for (const [name, h] of Object.entries(list)) {
            if (!h || (!str(h.suitLook) && !str(h.suitImg)) || M().hide.includes(`suit:${norm(name)}`)) continue;
            const eras = arr(h.eras).filter(r => r && (r.from || r.to));
            const now = eras.length ? eras.some(r => (!yr(r.from) || yr(r.from) <= y) && (!yr(r.to) || yr(r.to) + 1 > y)) : y >= 2008;
            if (!now) continue;   // в 1944-м костюма Сэма ещё нет
            if (M().suits.some(s => same(s.who, name) && (s.life || norm(s.look) === norm(h.suitLook)))) continue;
            const s = normSuit({ who: name, name: str(h.alias) || 'Геройский костюм', look: str(h.suitLook), img: str(h.suitImg), kind: 'hero', main: true }, { src: 'life' });
            s.life = true;
            M().suits.push(s);
            n++;
        }
        if (n) touch();
    } catch (e) { console.warn('[Ангар] костюмы из Героев', e); }
    return n;
}

// ───────────── Зёрнышко: срок (если стоит) ─────────────

let Z = null;
export async function loadZ() {
    if (Z !== null) return Z;
    try { Z = await import('../zernyshko/engine.js'); } catch { Z = false; }
    return Z;
}
/** Беременна ли Хеди сейчас: { week, text } или null. */
export function pregnant() {
    if (!Z) return null;
    try {
        const k = Z.kids().find(x => x.stage === 'preg');
        if (!k) return null;
        const tm = Z.term(k);
        if (!tm || tm.before) return null;
        return { week: tm.ow, text: `${tm.ow} нед ${tm.od} дн` };
    } catch { return null; }
}

// ───────────── лаба ─────────────

export function normProject(x, defaults = {}) {
    const p = {
        id: uid(), name: cut(str(x?.name) || 'Новый проект', 90), field: D.FIELDS.some(f => f[0] === str(x?.field)) ? str(x.field) : 'other',
        out: D.OUT_TYPES.some(o => o[0] === str(x?.out)) ? str(x.out) : 'gadget', note: cut(str(x?.note), 900), img: str(x?.img),
        team: arr(x?.team).map(t => cut(str(t), 40)).filter(Boolean).slice(0, 8), needs: arr(x?.needs).map(str).filter(Boolean),
        mats: arr(x?.mats).filter(y => y && str(y.id)).map(y => ({ id: str(y.id), n: Math.max(1, Math.round(num(y.n, 1))) })),
        bans: cut(str(x?.bans), 200), lock: !!x?.lock, src: defaults.src || str(x?.src) || 'me', created: storyDay() || '',
        ty: num(x?.ty, hedyYear()), y: x?.y != null ? num(x.y) : null, key: str(x?.key), dead: !!x?.dead, deadWhy: cut(str(x?.deadWhy), 400),
        spec: cut(str(x?.spec), 900), released: [], log: [], artur: str(x?.artur),
    };
    const stage = Math.max(0, Math.min(D.STAGES.length - 1, Math.round(num(x?.stage, 0))));
    p.base = { at: lastIndex(), stage, pct: stage >= D.STAGES.length - 1 ? 100 : clamp(x?.pct ?? 0) };
    return p;
}
export function addProject(x, defaults = {}) { const p = x?.id && x?.base ? x : normProject(x, defaults); M().projects.unshift(p); projLog(p, `Проект заведён: ${p.name}`, 'sys'); touch(); return p; }
export function delProject(id) { const m = M(); m.projects = m.projects.filter(x => x.id !== id); for (const p of m.projects) p.needs = p.needs.filter(n => n !== id); touch(); }
export function projLog(p, t, kind = 'note', extra = {}) {
    const k = clock();
    p.log.unshift({ t: cut(t, 240), kind, at: [k.date, k.time].filter(Boolean).join(' · '), mes: lastIndex(), ...extra });
    p.log = p.log.slice(0, 50);
}
/** Проекты, о которых Хеди уже знает в этой точке своей жизни (путешествие во времени — по её годам). */
export function projectsNow() {
    const ty = hedyYear() + 0.001;
    return M().projects.filter(p => !(num(p.ty, 0) > ty));
}
export const projStage = (p) => pdyn(p.id)?.stage ?? 0;
export const projPct = (p) => pdyn(p.id)?.pct ?? 0;
export function bumpProject(p, delta, why = '') {
    const s = pdyn(p.id); if (!s) return;
    let pct = s.pct + delta, stage = s.stage, moved = 0;
    while (pct >= 100 && stage < D.STAGES.length - 1) { pct -= 100; stage++; moved++; }
    while (pct < 0 && stage > 0 && delta < -15) { pct += 100; stage--; moved--; }
    pct = stage >= D.STAGES.length - 1 ? 100 : clamp(pct);
    setPdyn(p.id, { stage, pct });
    if (moved > 0) { projLog(p, `Стадия: ${D.STAGES[stage]}${why ? ` — ${why}` : ''}`, 'stage'); logFeed(`«${p.name}» → ${D.STAGES[stage]}`, 'lab'); }
    if (moved < 0) projLog(p, `Откат на стадию «${D.STAGES[stage]}»`, 'stage');
}
export function setStage(p, stage) { setPdyn(p.id, { stage, pct: stage >= D.STAGES.length - 1 ? 100 : 0 }); projLog(p, `Стадия: ${D.STAGES[stage]}`, 'stage'); }
/** Что мешает начать: незаконченные «нужно сначала». */
export function blockedBy(p) { return p.needs.map(projById).filter(q => q && projStage(q) < D.STAGES.length - 1); }
export function unlocks(p) { return M().projects.filter(q => q.needs.includes(p.id)); }

/** 0.5.2 — поручения Claude (D.ORDERS): раз на чат, при открытии Ангара. 'max' — корни и всё, что им «нужно сначала»
 *  (вглубь), → «Готово», как тапом по стадии (база с последнего поста, запись в журнал проекта); что на кладбище — не
 *  трогает и называет. Нет корней в этом чате — ждёт другого чата. Выполненное — ключом в M().orders. */
export function runOrders(now = new Date()) {
    const m = M();
    if (!Array.isArray(m.orders)) m.orders = [];
    const top = D.STAGES.length - 1;
    const res = [];
    for (const o of D.ORDERS || []) {
        if (m.orders.includes(o.key)) continue;
        if (o.until && now > new Date(`${o.until}T23:59:59`)) continue;
        const roots = m.projects.filter(p => arr(o.roots).some(re => re.test(norm(p.name))));
        if (!roots.length) continue;
        const all = new Map();
        const walk = (p) => { if (!p || all.has(p.id)) return; all.set(p.id, p); for (const id of arr(p.needs)) walk(projById(id)); };
        roots.forEach(walk);
        const done = [], dead = [], renamed = [];
        for (const p of roots) {
            for (const [re, to] of arr(o.rename)) {
                if (!re.test(p.name)) continue;
                const was = p.name;
                p.name = p.name.replace(re, to);
                projLog(p, `Название: «${was}» → «${p.name}»`, 'sys');
                renamed.push(p.name);
            }
        }
        if (o.what === 'max') {
            for (const p of all.values()) {
                if (p.dead) { dead.push(p.name); continue; }
                if (projStage(p) >= top) continue;
                setPdyn(p.id, { stage: top, pct: 100 });
                projLog(p, `Стадия: ${D.STAGES[top]} — ${o.why}`, 'stage');
                done.push(p.name);
            }
        }
        if (done.length) logFeed(`Лаба → «${D.STAGES[top]}» ${o.why}: ${done.join(', ')}`, 'lab');
        m.orders.push(o.key);
        res.push({ key: o.key, text: o.text || o.key, done, dead, renamed });
    }
    if (res.length) touch();
    return res;
}

/** Поправки к кубику опыта (как у Арта; потолок ±6). */
export const MOD_CAP = 6;
export function modsFor(p) {
    const e = era();
    const k = clock();
    const team = (p.team || []).map(norm);
    const out = [];
    const add = (key, label, v, on = true) => out.push({ key, label, v, on });
    const gear = D.LAB_GEAR[e.id] ?? 0;
    if (gear) add('gear', gear > 0 ? 'оборудование базы' : 'лаба на коленке', gear);
    const sm = D.STAGE_MOD[projStage(p)] ?? 0;
    if (sm) add('stage', `стадия «${D.STAGES[projStage(p)]}»`, sm);
    if (k.hour != null && k.hour >= 1 && k.hour < 6) add('night', 'глубокая ночь, недосып', -2);
    if (blockedBy(p).length) add('needs', 'не готово то, на чём строится', -2);
    const mats = p.mats.map(x => ({ x, m: matById(x.id) })).filter(y => y.m);
    if (mats.some(y => num(y.m.qty) < y.x.n)) add('mats', 'не хватает материалов', -3);
    try { const st = A?.senses?.stones?.(); if (st && num(st.lvl) >= 2) add('stones', 'Камни неспокойны', -2); } catch { /* */ }
    if (pregnant()) add('preg', D.RISKY.includes(p.field) ? 'беременность: Амара против, всё медленно' : 'осторожность (беременность)', D.RISKY.includes(p.field) ? -2 : -1);
    if (team.some(n => n.includes('айрис'))) add('iris', 'Айрис помогает', 2);
    if (team.some(n => n.includes('тони') || n.includes('старк'))) add('tony', 'Тони рядом (и спорит)', 2);
    if (team.some(n => n.includes('шури'))) add('shuri', 'Шури на связи', 2);
    if (team.some(n => n.includes('оберин'))) add('oberin', 'Оберин лезет (+3, но рискованно)', 3);
    add('focus', 'полная сосредоточенность', 2, false);
    add('rush', 'спешка', -2, false);
    return out;
}
export function rollExp(p, mods) {
    const e = era();
    const roll = d20();
    const on = mods.filter(x => x.on);
    const modSum = Math.max(-MOD_CAP, Math.min(MOD_CAP, on.reduce((a, x) => a + x.v, 0)));
    const sum = roll + modSum;
    const risky = D.RISKY.includes(p.field) || on.some(x => x.key === 'oberin');
    let out = D.OUTCOMES.find(o => sum >= o.min) || D.OUTCOMES[D.OUTCOMES.length - 1];
    if (roll === 20) out = D.OUTCOMES[0];
    if (roll === 1) out = risky ? D.OUTCOMES[D.OUTCOMES.length - 1] : D.OUTCOMES.find(o => o.id === 'fail');
    if (out.id === 'boom' && !risky) out = D.OUTCOMES.find(o => o.id === 'fail');
    if (on.some(x => x.key === 'oberin') && roll <= 4 && out.id !== 'boom') out = D.OUTCOMES[D.OUTCOMES.length - 1];
    const fl = (e.id === 'ssr' && D.FLAVOR_40S[out.id]) || D.FLAVOR[out.id] || [''];
    return { pid: p.id, roll, mods: on.map(x => ({ label: x.label, v: x.v })), modSum, sum, out: out.id, name: out.name, delta: out.delta, flavor: rnd(fl) };
}
export function applyExp(r, scene) {
    const p = projById(r.pid);
    if (!p) return;
    bumpProject(p, r.delta);
    projLog(p, `Опыт: ${r.name.toLowerCase()} — ${r.flavor} (d20 ${r.roll} → ${r.sum})`, r.out, { roll: r.roll, sum: r.sum });
    for (const x of p.mats) { const m = matById(x.id); if (m && num(m.qty) > 0 && ['win', 'break', 'part', 'boom'].includes(r.out)) m.qty = Math.max(0, num(m.qty) - (r.out === 'boom' ? x.n : Math.ceil(x.n / 2))); }
    if (scene) arm('lab', `[Лаборатория: в этом ответе опыт по проекту «${p.name}» (${D.STAGES[projStage(p)].toLowerCase()}) заканчивается так — ${r.name.toLowerCase()}: ${r.flavor}. Покажи это действиями, звуком и реакцией людей. Исход решён кубиком, не меняй его. Цифр и кубиков не называй.]`, { key: p.id });
    touch();
}
/** Готово → выпустить: вещь в Оружейную, мод на технику или костюм, новую технику. */
/** 0.6: «Выпустить» — кому: тот, кто в названии («… для Баки» → Баки), иначе персона. */
const CAST_RE = [[/^(баки|бак|bucky|барнс|barnes|джеймс|james)$/, /баки|bucky|barnes|барнс/i], [/^(хеди|hedy|тео|барлоу|barlow)$/, /хеди|hedy|тео(?![а-яёa-z0-9])|теодор|barlow|барлоу/i],
    [/^(тони|tony|старк|stark)$/, /тони|tony|stark|старк/i], [/^(наташ\S*|natasha|нат|романофф)$/, /наташ|natasha|romanoff|романофф/i], [/^(стив\S*|steve|роджерс\S*)$/, /стив|steve|rogers|роджерс/i]];
export function ownerFromName(name) {
    const m = norm(name).match(/(?:^|\s)для\s+([^\s,.;:!?()]+)/);
    if (!m) return '';
    const w = m[1];
    const list = people();
    const byRe = CAST_RE.find(([k]) => k.test(w));
    return list.find(n => same(n, w)) || list.find(n => norm(short(n)) === w) || (byRe ? list.find(n => byRe[1].test(n)) : '')
        || list.find(n => w.length >= 4 && norm(n).split(/\s+/).some(x => x.startsWith(w.slice(0, -1)))) || '';
}
/** Вид костюма по названию: «Тактический…» — тактический, а не геройский. */
export function suitKindOf(name) {
    const t = norm(name);
    if (/тактич/.test(t)) return 'tactical';
    if (/шпион|стелс|невидим/.test(t)) return 'stealth';
    if (/скафандр|космич/.test(t)) return 'space';
    if (/форма|мундир/.test(t)) return 'uniform';
    if (/доспех|экзо|латы/.test(t)) return 'armor';
    return 'hero';
}
/** «…с повышенной системой брони» — броня 4 из 5. */
export const armorFromName = (name, def) => (/(повышенн|усиленн|тяжел)\S*\s+(\S+\s+)?брон/.test(norm(name)) ? 4 : def);
export function release(p, target = '', o = {}) {
    const out = p.out;
    const owner = canon(o.who) || ownerFromName(p.name) || userName();
    let made = null;
    if (['gadget', 'weapon', 'ammo', 'armor', 'med', 'other', 'soft'].includes(out)) {
        const kind = out === 'weapon' ? 'pistol' : out === 'ammo' ? 'ammo' : out === 'armor' ? 'armor' : 'gadget';
        made = addItem({ kind, name: p.name, desc: p.note || p.spec, owner, gadget: kind === 'gadget' ? { does: cut(p.spec || p.note, 300), max: 3, reliab: 4 } : undefined }, { src: 'lab', from: 'лаба' });
    } else if (out === 'mod') {
        const v = vehById(target), s = suitById(target), it = itemById(target);
        if (v) { v.mods.push({ name: p.name, from: 'лаба' }); made = v; }
        else if (s) { s.upgrades.push({ name: p.name, from: 'лаба' }); made = s; }
        else if (it) { it.mods.push(p.name); made = it; }
    } else if (out === 'suit') {
        const kind = D.SKINDS.some(k => k[0] === o.kind) ? o.kind : suitKindOf(p.name);
        made = addSuit({ who: owner, name: p.name, look: p.spec, note: p.note, kind, armor: armorFromName(p.name, kind === 'hero' ? 4 : 2) }, { src: 'lab' });
    }
    else if (out === 'vehicle') made = addVeh({ name: p.name, desc: p.note, owner }, { src: 'lab' });
    if (made) { p.released.push(made.id); projLog(p, `Выпущено: ${made.name || p.name}`, 'stage'); logFeed(`Из лабы: ${p.name}`, 'lab'); touch(); }
    return made;
}
export function bury(p, why) { p.dead = true; p.deadWhy = cut(str(why), 400) || 'брошен'; projLog(p, `На кладбище: ${p.deadWhy}`, 'boom'); touch(); }
export function revive(p) {
    const n = addProject({ name: `${p.name} — заново`, field: p.field, out: p.out, note: `Вырос из старого: ${p.deadWhy || p.note}`, team: p.team, ty: hedyYear() });
    n.needs = [];
    projLog(n, `Оживлён из кладбища: ${p.name}`, 'sys');
    touch();
    return n;
}

// ───────────── полигон, клин, занос, тир ─────────────

export function protoTest(it) {
    const g = it.gadget || {};
    const r = d20();
    const fail = D.PROTO_FAIL[Math.max(1, Math.min(5, num(g.reliab, 3)))];
    const out = r <= Math.max(1, Math.round(fail / 3)) && g.proto ? 'boom' : r <= fail ? 'fail' : r <= fail + 4 ? 'weak' : 'ok';
    return { roll: r, fail, out, text: rnd(D.PROTO_OUT[out]) };
}
export function skidRoll(v, s = vdyn(v.id)) {
    const r = d20();
    const grip = arr(v.ups).reduce((a, u) => a + num(u.x?.skid), 0);
    const sum = r + num(v.stats?.handling, 3) * 2 - Math.round((s?.dmg?.tires || 0) / 10) * (grip ? 0.5 : 1) + grip;
    return { roll: r, sum: Math.round(sum), ok: sum >= D.SKID_OK || r === 20, crash: r === 1 };
}
export function rangeSkill(who) {
    const n = norm(who);
    for (const [k, v] of Object.entries(D.RANGE_SKILL)) if (n.includes(k)) return v;
    return 3;
}
/** Тир: 10 выстрелов, каждый — d20 + навык·2 + точность ствола → кольца 0–10. */
export function rangeShoot(who, it) {
    const sk = rangeSkill(who);
    const acc = num(it?.stats?.acc, 3);
    const shots = [];
    for (let i = 0; i < 10; i++) {
        const r = d20();
        const v = r === 1 ? 0 : Math.max(0, Math.min(10, Math.round((r + sk * 2 + acc) / 3.1)));
        shots.push(v);
    }
    return { who, item: it?.name || 'ствол', shots, total: shots.reduce((a, b) => a + b, 0) };
}

// ───────────── мастерская: апгрейды на кубике (0.4) ─────────────
// Апгрейд — из каталога эпохи или готовое изобретение лабы. Кубик d20 + кто ставит, сложность, материалы, база;
// исход как у опыта в лабе. Удалось — меняются характеристики и растёт ценность; запись в x.ups (снять — с откатом).

export const targetById = (id) => itemById(id) || vehById(id) || suitById(id) || null;
/** К чему апгрейд: gun | blade | gadget | armor | veh | suit, '' — нельзя. */
export function upType(x) {
    if (!x) return '';
    if (vehById(x.id)) return 'veh';
    if (suitById(x.id)) return 'suit';
    if (D.isGun(x.kind)) return 'gun';
    if (['knife', 'melee'].includes(x.kind)) return 'blade';
    if (x.kind === 'armor') return 'armor';
    if (x.gadget || ['gadget', 'nonlethal'].includes(x.kind)) return 'gadget';
    return '';
}
const eraK = () => (storyYear() < 1950 ? D.ERA_PRICE_40S : 1);
/** Ценность без апгрейдов: цена вещи, а нет — средняя по виду (в 1940-х — доллары сороковых). */
export function baseValue(x) {
    const p = priceNum(x?.price);
    if (p > 0) return p;
    const t = upType(x);
    if (t === 'suit') return 0;
    const k = t === 'veh' ? (D.BASE_VALUE[x.kind] ?? D.BASE_VALUE.vother) : (D.BASE_VALUE[x?.kind] ?? 0);
    return Math.round(k * eraK());
}
export function valueOf(x) {
    const base = baseValue(x);
    const ups = arr(x?.ups).reduce((a, u) => a + num(u.val), 0);
    return { base, ups, total: base + ups, priceless: base === 0 };
}
const nowY = () => storyYear() + 0.01;
/** Каталог мастерской для этой вещи: по типу, эпохе, виду техники и питанию ствола. */
export function upCatalog(x) {
    const t = upType(x);
    if (!t) return [];
    const y = nowY();
    const have = new Set(arr(x.ups).map(u => u.cat).filter(Boolean));
    return D.UPGRADES.filter(u => u.t === t && u.from <= y && (!u.vk || u.vk.includes(x.kind)) && (!u.feeds || u.feeds.includes(x.feed)))
        .map(u => ({ ...u, name: y < 1950 && u.name40 ? u.name40 : u.name, have: have.has(u.id), cost: Math.round(num(u.cost) * eraK()) }));
}
const LAB_OUT = {
    gun: ['mod', 'weapon', 'ammo'], blade: ['mod', 'weapon'], gadget: ['mod', 'gadget', 'soft'],
    armor: ['mod', 'armor'], veh: ['mod', 'armor', 'vehicle'], suit: ['mod', 'armor', 'gadget', 'med', 'suit'],
};
/** Готовые изобретения лабы, которые можно поставить на эту вещь как апгрейд. */
export function upLab(x) {
    const t = upType(x);
    if (!t) return [];
    // готовое, подходящее по виду; из лора (у них ключ) — только помеченные up: большие изобретения вроде Арта апгрейдом не ставятся
    const loreUp = new Map(D.INVENTIONS.filter(i => i.up).map(i => [i.key, i]));
    const fitsLore = (p) => { if (!p.key) return true; const inv = loreUp.get(p.key); return !!inv && (!inv.ut || inv.ut.includes(t)) && (!inv.vk || (t === 'veh' && inv.vk.includes(x.kind))); };
    return projectsNow().filter(p => !p.dead && projStage(p) >= D.STAGES.length - 1 && LAB_OUT[t].includes(p.out) && fitsLore(p) && !arr(p.released).includes(x.id))
        .map(p => ({ id: `lab:${p.id}`, pid: p.id, name: p.name, lab: true, field: p.field, note: cut(p.spec || p.note, 220), focus: D.FIELD_FOCUS[p.field]?.[t] || D.FOCUS[t][0][0], diff: -1, cost: 0, adds: cut(p.spec || p.note, 160) }));
}
export function upSpec(x, key) {
    if (!x || !key) return null;
    if (key.startsWith('lab:')) return upLab(x).find(u => u.id === key) || null;
    return upCatalog(x).find(u => u.id === key) || null;
}
const matOf = (name) => M().materials.find(m => norm(m.name).includes(norm(name)));
export const matHave = (name) => { const m = matOf(name); return !!m && num(m.qty) > 0; };
export function workerOf(who) {
    if (!who) return null;
    if (norm(who) === norm(D.MASTER)) return { master: true, share: 1, tag: D.MASTER };
    return D.WORKERS.find(w => w.re.test(who)) || null;
}
const isHedy = (who) => /хеди|hedy|тео(?![а-яёa-z0-9])|теодор/i.test(String(who || ''));
/** Цена работ: мастер со стороны — целиком, свои руки — детали (доля). */
export function upCost(up, who) {
    const w = workerOf(who);
    const share = w?.master ? 1 : w ? num(w.share, 0.6) : 0.6;
    return Math.round(num(up?.cost) * share / 10) * 10;
}
/** Поправки к кубику установки (потолок ±6, как у лабы). */
export function upMods(x, up, who = '') {
    const t = upType(x);
    const out = [];
    const add = (key, label, v, on = true) => out.push({ key, label, v, on });
    if (up.lab) { const g = D.LAB_GEAR[era().id] ?? 0; if (g) add('gear', g > 0 ? 'оборудование базы' : 'лаба на коленке', g); }
    const w = workerOf(who);
    if (w?.master) add('who', D.MASTER, D.MASTER_SKILL);
    else if (w && w[t]) add('who', `${short(who)}: ${w.tag}`, w[t]);
    if (up.diff) add('diff', up.diff > 0 ? 'простая работа' : up.diff <= -3 ? 'очень сложная работа' : 'сложная работа', up.diff);
    if (up.pid && isHedy(who)) add('own', 'своё изобретение', 1);
    if (up.mat && !matHave(up.mat)) add('mat', `нет материала: ${up.mat}`, -3);
    const k = clock();
    if (k.hour != null && k.hour >= 1 && k.hour < 6) add('night', 'глубокая ночь, недосып', -2);
    if (pregnant() && isHedy(who) && (up.lab || t === 'gun')) add('preg', 'осторожность (беременность)', -1);
    if (t === 'veh') { if (vehDmg(x) >= 50) add('cond', 'машина побита', -1); }
    else if (t === 'suit') { const d = sdyn(x.id); const avg = d ? D.SZONES.reduce((a, [z]) => a + (d.dmg[z] || 0), 0) / D.SZONES.length : 0; if (avg >= 50) add('cond', 'костюм побит', -1); }
    else { const s = dyn(x.id); if (s && num(s.cond, 100) < 35) add('cond', 'вещь запущена', -1); }
    add('focus', 'полная сосредоточенность', 2, false);
    add('rush', 'спешка', -2, false);
    return out;
}
const SIDE = { gun: 'reliab', blade: 'conceal', gadget: 'reliab', armor: 'conceal', veh: 'handling', suit: 'mob' };
const goodWay = (k, v) => (k === 'noise' ? v < 0 : v > 0);
/** Что даст апгрейд при этом исходе: сдвиги, доп. эффекты, прибавка ценности. */
export function upEffect(x, up, out, focus = '') {
    const t = upType(x);
    if (['fail', 'boom'].includes(out)) return { ok: false, d: {}, extra: {}, val: 0, side: '' };
    let d;
    if (up.pid) { const f = focus || up.focus || D.FOCUS[t][0][0]; d = { [f]: f === 'noise' ? -1 : 1 }; }
    else d = { ...((t === 'veh' ? up.vd : t === 'suit' ? up.sd : up.d) || {}) };
    const pos = Object.keys(d).filter(k => goodWay(k, d[k]));
    const main = pos[0] || '';
    if (out === 'break' && main) d[main] += d[main] < 0 ? -1 : 1;
    let side = '';
    if (out === 'part') {
        const big = pos.find(k => Math.abs(d[k]) >= 2);
        if (big) d[big] += d[big] > 0 ? -1 : 1;
        else { side = SIDE[t]; d[side] = (d[side] || 0) - 1; if (!d[side]) delete d[side]; }
    }
    const valX = { break: 1.5, win: 1, part: 0.6, odd: 1.1 }[out] ?? 1;
    const base = baseValue(x);
    const floor = (t === 'veh' ? 5000 : 2500) * eraK();
    const val = t === 'suit' ? 0 : up.pid ? Math.round(Math.max(base * 0.25, floor) * valX) : Math.round(base * num(up.val) * valX);
    const extra = {};
    for (const k of ['capX', 'rangeX', 'charges', 'lvl', 'recharge', 'sys', 'selfFix', 'skid', 'burn']) if (up[k] != null) extra[k] = up[k];
    if (out === 'break' && extra.charges) extra.charges += 1;
    if (up.pid && t === 'suit') extra.sys = up.name;
    return { ok: true, d, extra, val, side };
}
export const fxWord = (k, t) => (t === 'veh' ? { speed: 'скорость', handling: 'управляемость', armor: 'броня', range: 'запас хода' }[k] : t === 'suit' ? D.SUIT_STAT_RU[k] : { dmg: 'урон', acc: 'точность', range: 'дальность', conceal: 'скрытность', noise: 'шум', reliab: 'надёжность', max: 'заряды', lvl: 'класс брони' }[k]) || k;
/** Подпись эффекта: «+1 точность, −2 шум, ёмкость ×1.5». */
export function fxLine(fx, t) {
    if (!fx?.ok) return '';
    const bits = Object.entries(fx.d).filter(([, v]) => v).map(([k, v]) => (t === 'veh' && k === 'range' ? `запас хода ${v > 0 ? '+' : '−'}${Math.abs(v) * 25}%` : `${v > 0 ? '+' : '−'}${Math.abs(v)} ${fxWord(k, t)}`));
    const e = fx.extra || {};
    if (e.capX) bits.push(`ёмкость ×${e.capX}`);
    if (e.rangeX) bits.push(`запас хода ×${e.rangeX}`);
    if (e.charges) bits.push(`+${e.charges} зар.`);
    if (e.lvl) bits.push(`класс брони +${e.lvl}`);
    if (e.recharge) bits.push(`подзарядка: ${e.recharge}`);
    if (e.sys) bits.push(`система «${e.sys}»`);
    if (e.selfFix) bits.push('самопочинка');
    if (e.skid) bits.push(`занос +${e.skid}`);
    if (e.burn) bits.push(`засветка ${e.burn}%`);
    return bits.join(', ');
}
export function rollUp(x, up, mods, o = {}) {
    const t = upType(x);
    const roll = o.roll ?? d20();
    const on = mods.filter(m => m.on);
    const modSum = Math.max(-MOD_CAP, Math.min(MOD_CAP, on.reduce((a, m) => a + m.v, 0)));
    const sum = roll + modSum;
    const w = workerOf(o.who);
    const risky = !!(up.lab && (['gun', 'veh'].includes(t) || ['Щит', 'Ускорители', 'Поглотители'].includes(up.sys) || D.RISKY.includes(up.field))) || !!w?.risky;
    let out = D.OUTCOMES.find(r => sum >= r.min) || D.OUTCOMES[D.OUTCOMES.length - 1];
    if (roll === 20) out = D.OUTCOMES[0];
    if (roll === 1) out = risky ? D.OUTCOMES[D.OUTCOMES.length - 1] : D.OUTCOMES.find(r => r.id === 'fail');
    if (out.id === 'boom' && !risky) out = D.OUTCOMES.find(r => r.id === 'fail');
    const old = storyYear() < 1950;
    const quirk = out.id === 'odd' ? rnd((old && D.QUIRKS[`${t}40`]) || D.QUIRKS[t] || D.QUIRKS.gadget) : '';
    return { xid: x.id, t, up: { ...up }, who: o.who || '', focus: o.focus || '', roll, mods: on.map(m => ({ label: m.label, v: m.v })), modSum, sum, out: out.id, name: out.name, flavor: rnd(D.UP_FLAVOR[out.id] || ['']), quirk, fx: upEffect(x, up, out.id, o.focus || ''), cost: upCost(up, o.who) };
}
function upBump(x, t, k, v) {
    if (!v) return 0;
    const step = (old, lo = 1, hi = 5) => { const nv = Math.max(lo, Math.min(hi, Math.round(old + v))); return nv; };
    if (t === 'veh') {
        if (k === 'range') { const old = num(x.stats.range, 600); const nv = Math.max(0, Math.round(old * (1 + 0.25 * v))); x.stats.range = nv; return nv - old; }
        const old = num(x.stats[k], 3); x.stats[k] = step(old); return x.stats[k] - old;
    }
    if (t === 'suit') {
        if (k === 'armor') { const old = num(x.armor, 3); x.armor = step(old); return x.armor - old; }
        const st = suitStats(x); const old = num(st[k], 3); st[k] = step(old); return st[k] - old;
    }
    if (k === 'max') { x.gadget ||= { does: '', max: 0, recharge: '', side: '', limit: '', reliab: 4, proto: false }; const old = num(x.gadget.max); x.gadget.max = step(old, 0, 99); const got = x.gadget.max - old; const s = dyn(x.id); if (s && got > 0) setDyn(x.id, { charges: Math.min(x.gadget.max, num(s.charges) + got) }); return got; }
    if (k === 'lvl') { x.armor ||= { level: 2, covers: 'корпус' }; const old = num(x.armor.level, 3); x.armor.level = step(old); return x.armor.level - old; }
    if (k === 'reliab' && x.gadget) { const old = num(x.gadget.reliab, 3); x.gadget.reliab = step(old); if (x.gadget.reliab >= 4) x.gadget.proto = false; return x.gadget.reliab - old; }
    x.stats ||= {};
    const old = num(x.stats[k], 3); x.stats[k] = step(old); return x.stats[k] - old;
}
function upUnbump(x, t, k, v) {
    if (!v) return;
    if (t === 'veh' && k === 'range') { x.stats.range = Math.max(0, num(x.stats.range) - v); return; }
    if (t === 'veh') { x.stats[k] = Math.max(1, Math.min(5, num(x.stats[k], 3) - v)); return; }
    if (t === 'suit') { if (k === 'armor') x.armor = Math.max(1, Math.min(5, num(x.armor, 3) - v)); else { const st = suitStats(x); st[k] = Math.max(1, Math.min(5, num(st[k], 3) - v)); } return; }
    if (k === 'max' && x.gadget) { x.gadget.max = Math.max(0, num(x.gadget.max) - v); const s = dyn(x.id); if (s && num(s.charges) > x.gadget.max) setDyn(x.id, { charges: x.gadget.max }); return; }
    if (k === 'lvl' && x.armor) { x.armor.level = Math.max(1, Math.min(5, num(x.armor.level, 3) - v)); return; }
    if (k === 'reliab' && x.gadget) { x.gadget.reliab = Math.max(1, Math.min(5, num(x.gadget.reliab, 3) - v)); return; }
    if (x.stats) x.stats[k] = Math.max(1, Math.min(5, num(x.stats[k], 3) - v));
}
function upBoom(x, t) {
    if (t === 'veh') {
        const zs = D.zonesOf(x.kind); const [z, zt] = rnd(zs); const s = vdyn(x.id);
        if (s) setVdyn(x.id, { dmg: { ...s.dmg, [z]: Math.min(100, (s.dmg[z] || 0) + 40) } });
        return `${zt}: +40% урона`;
    }
    if (t === 'suit') {
        const [z, zt] = rnd(D.SZONES); const d = sdyn(x.id);
        if (d) setSdyn(x.id, { dmg: { ...d.dmg, [z]: Math.min(100, (d.dmg[z] || 0) + 35) } });
        const sy = x.systems.length ? rnd(x.systems) : null;
        if (sy) sy.pct = clamp(num(sy.pct, 100) - 30);
        return `${zt}: +35% урона${sy ? `, «${sy.name}» −30%` : ''}`;
    }
    const s = dyn(x.id);
    if (s) setDyn(x.id, { cond: Math.max(0, num(s.cond, 100) - 40) });
    if (t === 'gadget' && x.gadget) x.gadget.reliab = Math.max(1, num(x.gadget.reliab, 3) - 1);
    return 'состояние −40%';
}
/** Применить бросок: статы, ценность, видимые списки (моды, тюнинг, апгрейды), деньги и материал. */
export async function applyUp(r, { scene = false, pay: doPay = false, acc = '', payer = '' } = {}) {
    const x = targetById(r.xid);
    if (!x) throw new Error('Этой вещи больше нет');
    const t = r.t, up = r.up;
    let paid = '';
    const due = r.out === 'fail' ? Math.round(r.cost / 20) * 10 : r.cost;   // провал — детали пропали наполовину
    if (doPay && due > 0) {
        const res = await pay(due, `Мастерская: ${up.name} → ${x.name}`, t === 'veh' ? 'транспорт' : 'оружие', acc, payer || x.owner || x.who || '');
        if (!res.ok && res.why && !/не найден/.test(res.why)) throw new Error(res.why);
        paid = res.ok ? `−${money(due)}${res.name ? ` · ${res.name}` : ''}` : res.why;
    }
    if (up.mat && ['break', 'win', 'part', 'odd', 'boom'].includes(r.out)) { const m = matOf(up.mat); if (m && num(m.qty) > 0) m.qty = Math.max(0, num(m.qty) - 1); }
    let rec = null, harm = '';
    if (r.fx.ok) {
        rec = { id: uid(), cat: up.pid ? '' : up.id, pid: up.pid || '', name: cut(up.name, 60), d: {}, x: {}, val: num(r.fx.val), quirk: r.quirk || '', out: r.out, by: r.who || '', at: storyDay(), adds: cut(up.adds || '', 160) };
        for (const [k, v] of Object.entries(r.fx.d)) { const got = upBump(x, t, k, v); if (got) rec.d[k] = got; }
        const e = r.fx.extra || {};
        if (e.capX && x.cap) { rec.x.capFrom = x.cap; x.cap = Math.max(1, Math.round(x.cap * e.capX)); }
        if (e.rangeX && t === 'veh') { const old = num(x.stats.range, 600); x.stats.range = Math.round(old * e.rangeX); rec.x.km = x.stats.range - old; }
        if (e.charges) { const got = upBump(x, t, 'max', e.charges); if (got) rec.x.charges = got; if (x.gadget && !x.gadget.does && up.adds) x.gadget.does = up.adds; }
        if (e.lvl) { const got = upBump(x, t, 'lvl', e.lvl); if (got) rec.x.lvl = got; }
        if (e.recharge && x.gadget) { rec.x.recharge = x.gadget.recharge || ''; x.gadget.recharge = e.recharge; }
        if (e.sys && t === 'suit') { const sy = { id: uid(), name: cut(e.sys, 60), pct: 100 }; x.systems.push(sy); rec.x.sysId = sy.id; }
        if (e.selfFix && t === 'suit') { x.selfFix = true; rec.x.selfFix = true; }
        if (e.skid) rec.x.skid = e.skid;
        if (e.burn && t === 'veh') { const s = vdyn(x.id); if (s) setVdyn(x.id, { burn: Math.max(0, num(s.burn) + e.burn) }); }
        x.ups = [...arr(x.ups), rec];
        if (t === 'veh') x.mods.push({ name: rec.name, from: up.pid ? 'лаба' : 'мастерская', up: rec.id });
        else if (t === 'suit') x.upgrades.push({ name: rec.name, from: up.pid ? 'лаба' : 'мастерская', up: rec.id });
        else if (!x.mods.includes(rec.name)) x.mods.push(rec.name);
        if (up.pid) { const p = projById(up.pid); if (p) { if (!p.released.includes(x.id)) p.released.push(x.id); projLog(p, `Поставлено на «${x.name}»${r.out === 'break' ? ' — лучше расчёта' : ''}`, 'stage'); } }
    } else if (r.out === 'boom') harm = upBoom(x, t);
    const line = `${up.name} → ${x.name}: ${r.name.toLowerCase()}${r.fx.ok ? ` (${fxLine(r.fx, t)})` : ''}${harm ? ` — ${harm}` : ''}`;
    logFeed(`Мастерская: ${line}`, 'lab');
    if (scene) arm('up', `[Мастерская (Ангар · кубик): ${r.who ? `${short(r.who)} ставит` : 'ставят'} «${up.name}» на «${x.name}» — ${r.name.toLowerCase()}: ${r.flavor}${r.quirk ? `; с тех пор ${r.quirk}` : ''}${harm ? `; ${harm}` : ''}. Покажи это делом, звуком и реакцией людей. Исход решён кубиком, не меняй его; цифр и кубиков не называй.]`, { key: x.id });
    touch();
    return { rec, paid, harm };
}
/** Снять апгрейд: характеристики возвращаются, ценность падает, изобретение снова свободно. */
export function removeUp(x, recId) {
    const t = upType(x);
    const rec = arr(x?.ups).find(u => u.id === recId);
    if (!rec) return false;
    for (const [k, v] of Object.entries(rec.d || {})) upUnbump(x, t, k, v);
    const e = rec.x || {};
    if (e.capFrom != null) x.cap = e.capFrom;
    if (e.km) x.stats.range = Math.max(0, num(x.stats.range) - e.km);
    if (e.charges) upUnbump(x, t, 'max', e.charges);
    if (e.lvl) upUnbump(x, t, 'lvl', e.lvl);
    if (e.recharge != null && x.gadget) x.gadget.recharge = e.recharge;
    if (e.sysId) x.systems = x.systems.filter(y => y.id !== e.sysId);
    x.ups = arr(x.ups).filter(u => u.id !== recId);
    if (e.selfFix) x.selfFix = x.ups.some(u => u.x?.selfFix);
    if (t === 'veh') x.mods = x.mods.filter(m => m.up !== recId);
    else if (t === 'suit') x.upgrades = x.upgrades.filter(m => m.up !== recId);
    else { const i = x.mods.indexOf(rec.name); if (i >= 0) x.mods.splice(i, 1); }
    if (rec.pid) { const p = projById(rec.pid); if (p) p.released = p.released.filter(id => id !== x.id); }
    touch();
    return true;
}
/** Что реально дал поставленный апгрейд (для листа вещи). */
export function recLine(u, t) {
    const d = u?.d || {}, e = u?.x || {};
    const bits = Object.entries(d).filter(([, v]) => v).map(([k, v]) => (t === 'veh' && k === 'range' ? `запас хода ${v > 0 ? '+' : '−'}${Math.abs(v)} км` : `${v > 0 ? '+' : '−'}${Math.abs(v)} ${fxWord(k, t)}`));
    if (e.capFrom != null) bits.push(`ёмкость с ${e.capFrom}`);
    if (e.km) bits.push(`запас хода +${e.km} км`);
    if (e.charges) bits.push(`+${e.charges} зар.`);
    if (e.lvl) bits.push(`класс брони +${e.lvl}`);
    if (e.recharge != null) bits.push('быстрая подзарядка');
    if (e.sysId) bits.push('своя система');
    if (e.selfFix) bits.push('самопочинка');
    if (e.skid) bits.push(`занос +${e.skid}`);
    return bits.join(', ');
}
/** Апгрейды с тем, что должна знать модель: «Глок 19: глушитель — хлопок вместо грохота». */
export function upNotes(x, n = 3) {
    return arr(x?.ups).filter(u => u.adds || u.quirk).slice(0, n).map(u => `${u.name}${u.adds ? ` — ${u.adds}` : ''}${u.quirk ? `; странность: ${u.quirk}` : ''}`);
}

// ───────────── разовые заметки модели (на один ответ) ─────────────

export function arm(kind, text, extra = {}) {
    const m = M();
    m.shots = m.shots.filter(s => s.kind !== kind || s.key !== extra.key);
    m.shots.push({ kind, text, after: lastIndex(), at: Date.now(), ...extra });
    save();
    try { A?.updatePrompt?.(); } catch { /* */ }
}
export function disarm(at) { const m = M(); m.shots = m.shots.filter(s => String(s.at) !== String(at)); save(); try { A?.updatePrompt?.(); } catch { /* */ } }
export function spendShots(i) {
    const m = M();
    const before = m.shots.length;
    m.shots = m.shots.filter(s => !(Number(i) > (s.after ?? -1)));
    if (m.shots.length !== before) save();
}

// ───────────── кубики «сами»: перед ответом модели ─────────────

function recentEv(n = 3) {
    const c = chat();
    const out = [];
    for (let i = c.length - 1, k = 0; i >= 0 && k < n; i--) {
        const m = c[i];
        if (!m || m.extra?.type === 'comment') continue;
        k++;
        const ev = eventsAt(i);
        if (ev) out.push(...ev);
    }
    return out;
}
// 0.7: бой и погоня — по словам последних постов (data.js → fightIn, chaseIn), но не в постели: там «выстрел» — всегда сравнение
const intimate = () => { try { return !!globalThis.LifeBridge?.api?.senses?.mood?.()?.intimOn; } catch { return false; } };
/** Хвосты двух последних постов: что происходит сейчас. */
function tails(n = 2) {
    const c = chat(), out = [];
    for (let i = c.length - 1; i >= 0 && out.length < n; i--) if (c[i] && c[i].extra?.type !== 'comment') out.push(plain(c[i].mes).slice(-2500));
    return out.join('\n');
}
export function fighting() {
    const ev = recentEv(3);
    if (ev.some(e => ['fire', 'draw', 'jam'].includes(e.t))) return true;
    if (M().items.some(it => dyn(it.id)?.hands && D.isGun(it.kind))) return true;
    return !intimate() && D.fightIn(tails());
}
export const chasing = () => !intimate() && D.chaseIn(tails());
/** Кубик на ответ: один бросок на (что, номер будущего ответа) — свайп того же ответа видит тот же исход. */
function rollOnce(key, fn) {
    const m = M();
    if (m.rolls[key] !== undefined) return m.rolls[key];
    const v = fn();
    m.rolls[key] = v;
    const keys = Object.keys(m.rolls);
    if (keys.length > 120) for (const k of keys.slice(0, keys.length - 120)) delete m.rolls[k];
    save();
    return v;
}
function autoDice(type) {
    if (!cfg().dice) return [];
    const target = ['swipe', 'regenerate', 'continue'].includes(type) ? lastIndex() : lastIndex() + 1;
    const out = [];
    const here = inScene();
    if (fighting()) {
        for (const it of M().items) {
            const s = dyn(it.id);
            if (!s || !here.some(n => same(n, s.holder))) continue;
            if (D.isGun(it.kind) && s.hands && s.state === 'ok' && s.inMag > 0) {
                const at = D.JAM_AT(s.cond);
                if (!at) continue;
                const r = rollOnce(`jam:${it.id}:${target}`, d20);
                if (r <= at) out.push(`у ${short(s.holder)} клинит ${it.name} (${D.condWord(s.cond)}): жмёт на спуск — выстрела нет; чтобы стрелять дальше, передёрнуть затвор или сменить ствол`);
            }
            if (it.gadget?.proto && !['lost', 'broken'].includes(s.state) && s.charges !== 0) {
                const r = rollOnce(`proto:${it.id}:${target}`, () => protoTest(it));
                if (r.out !== 'ok') out.push(`если ${short(s.holder)} пустит в ход прототип «${it.name}» — он ${r.text}`);
            }
        }
    }
    if (chasing()) {
        for (const v of M().vehicles) {
            const s = vdyn(v.id);
            if (!s || !s.driver || !here.some(n => same(n, s.driver))) continue;
            const r = rollOnce(`skid:${v.id}:${target}`, () => skidRoll(v, s));
            if (r.crash) out.push(`${v.name} под ${short(s.driver)} срывается в занос и бьётся — без жертв, но погоня для этой машины, скорее всего, кончена`);
            else if (!r.ok) out.push(`${v.name} заносит на вираже: ${short(s.driver)} теряет пару секунд и дистанцию`);
        }
    }
    return out;
}

// ───────────── заметка модели ─────────────

const holderOf = (it) => dyn(it.id)?.holder || it.owner;
function personLine(who, calm = false) {
    const W = world();
    // 0.6: сначала то, что в руках и на теле, потом сумки и что в них (в сумке — не под рукой)
    const rank = (it) => { const x = W.items.get(it.id); return x?.hands ? 0 : x?.in ? 3 : isBag(it) ? 2 : D.isGun(it.kind) ? 1 : 1.5; };
    // 0.7: в мирной сцене — только то, чем можно воспользоваться: оружие, заряженное, в руках, сумки. Подошвы ботинок и
    // кольцо с маячком в душе не нужны — они вернутся с первым выстрелом.
    const list = carried(who).filter(it => !calm || !(it.gadget && !it.gadget.max && !W.items.get(it.id)?.hands && !D.isGun(it.kind))).sort((a, b) => rank(a) - rank(b));
    if (!list.length) return '';
    const parts = list.slice(0, 10).map(it => {
        const s = W.items.get(it.id);
        const sl = D.slotById(s.slot);
        const bits = [];
        if (isBag(it)) {
            const n = bagItems(it).length;
            return `${it.name}${it.model ? ` (${it.model})` : ''} — ${D.bagType(it.bag.type).on}${n ? `, внутри ${n}` : ', пустая'}`;
        }
        const inB = s.in ? itemById(s.in) : null;
        if (D.isGun(it.kind) && it.cap) bits.push(s.inMag <= 0 ? 'ПУСТО' : `${s.inMag}/${it.cap}`);
        if (D.isGun(it.kind) && s.mags.length) bits.push(`+${s.mags.length} маг.`);
        if (it.gadget?.max) bits.push(s.charges <= 0 ? 'зарядов нет' : `${s.charges} зар.`);
        if (['throw', 'explosive'].includes(it.kind)) bits.push(`×${s.qty}`);
        if (s.state === 'jammed') bits.push('ЗАКЛИНИЛ');
        if (s.hands) bits.push('в руках');
        else if (inB) bits.push(`${D.bagType(inB.bag?.type).word} «${inB.name}» — не под рукой`);
        else if (sl && !sl.hand) bits.push(sl.short);
        if (it.mods.length) bits.push(it.mods.slice(0, 2).join(', '));
        if (it.kind === 'armor' && it.armor) bits.push(D.ARMOR_STOPS[it.armor.level]);
        if (it.legend) bits.push(`паспорт на «${it.legend.alias || '?'}»${it.legend.burned ? ' — СГОРЕЛ' : ''}`);
        return `${it.name}${it.caliber ? ` (${it.caliber})` : ''}${bits.length ? ` — ${bits.join(', ')}` : ''}`;
    });
    return `${short(who)}: ${parts.join('; ')}${list.length > 10 ? `; и ещё ${list.length - 10}` : ''}`;
}
function gadgetLines(who) {
    return carried(who).filter(it => it.gadget && (it.gadget.does || it.gadget.limit)).slice(0, 3)
        .map(it => `«${it.name}» у ${short(who)}: ${it.gadget.does}${it.gadget.limit ? `; предел — ${it.gadget.limit}` : ''}${it.gadget.side ? `; побочка — ${it.gadget.side}` : ''}${it.gadget.proto ? '; это прототип' : ''}`);
}
function vehLine() {
    const k = clock();
    const here = inScene();
    const l = norm(k.loc);
    const out = [];
    for (const v of M().vehicles) {
        const s = vdyn(v.id);
        if (!s || ['lost'].includes(s.state)) continue;
        const near = (s.driver && here.some(n => same(n, s.driver))) || (l && s.where && (l.includes(norm(s.where)) || norm(s.where).includes(l)));
        if (!near) continue;
        const dmg = D.zonesOf(v.kind).filter(([z]) => (s.dmg[z] || 0) >= 25).map(([z, t]) => `${t} ${s.dmg[z] >= 70 ? 'разбит' : 'побит'}`);
        const un = upNotes(v, 3);
        out.push(`${v.name}${v.model ? ` (${v.model})` : ''}${s.driver ? `, за рулём ${short(s.driver)}` : ''}: ${D.FUEL[v.fuelType] || 'бак'} ${s.fuel}% (≈${kmLeft(v, s)} км)${dmg.length ? `, ${dmg.join(', ')}` : ''}${s.burn >= 50 ? ', засвечена — её ищут' : ''}${un.length ? `; тюнинг: ${un.join('; ')}` : v.mods.length ? `; тюнинг: ${v.mods.slice(0, 3).map(x => x.name).join(', ')}` : ''}`);
        if (out.length >= 2) break;
    }
    return out;
}
function suitLines() {
    const here = inScene();
    const out = [];
    for (const s of M().suits) {
        const d = sdyn(s.id);
        if (!d || !suitWorn(s) || !here.some(n => same(n, s.who))) continue;
        const dz = D.SZONES.filter(([z]) => (d.dmg[z] || 0) >= 25).map(([z, t]) => `${t} ${d.dmg[z] >= 70 ? 'разбит' : 'повреждён'}`);
        const sys = s.systems.filter(y => num(y.pct, 100) < 60).map(y => `${y.name} ${y.pct}%`);
        const st = suitStats(s);
        const un = upNotes(s, 3);
        const fine = [st.mob >= 4 ? 'подвижный' : st.mob <= 1 ? 'тяжёлый, неповоротливый' : '', st.stealth >= 4 ? 'почти незаметный' : ''].filter(Boolean);
        out.push(`${short(s.who)} в костюме «${s.name}» (броня ${s.armor}/5 — ${D.ARMOR_STOPS[Math.max(1, Math.min(5, num(s.armor, 3)))]}${fine.length ? `; ${fine.join(', ')}` : ''})${dz.length ? `: ${dz.join(', ')}` : ''}${sys.length ? `; системы: ${sys.join(', ')}` : ''}${un.length ? `; апгрейды: ${un.join('; ')}` : ''}`);
    }
    return out;
}
export function promptNote(type) {
    const c = cfg();
    if (!c.on || c.prompt === 'off' || !hasChat()) return '';
    if (type === 'quiet' || type === 'impersonate') return '';
    const parts = [];
    const here = inScene();
    const fight = fighting();
    const quiet = !fight && c.prompt !== 'always';
    const intim = quiet && intimate();
    const lines = intim ? [] : here.map(w => personLine(w, quiet)).filter(Boolean);
    const veh = intim ? [] : vehLine();
    const suits = suitLines();
    const dice = autoDice(type);
    if (lines.length) {
        parts.push(`[Боекомплект (Ангар) — что у кого с собой прямо сейчас:\n${lines.join('\n')}${fight ? `\n${D.RULES}` : ''}]`);
        if (fight) {
            const g = here.flatMap(gadgetLines);
            if (g.length) parts.push(`[Гаджеты: ${g.join(' | ')}]`);
            const ups = here.flatMap(w => carried(w).filter(it => arr(it.ups).length).slice(0, 3).map(it => `«${it.name}» (${short(w)}): ${upNotes(it, 2).join('; ') || it.ups.map(u => u.name).join(', ')}`));
            if (ups.length) parts.push(`[Апгрейды: ${ups.slice(0, 4).join(' | ')}]`);
            const kinds = [...new Set(here.flatMap(w => carried(w)).filter(it => D.WOUND[it.kind] && (dyn(it.id)?.hands || D.isGun(it.kind))).map(it => it.kind))];
            if (kinds.length) parts.push(`[Если попали — ${kinds.slice(0, 4).map(k => D.WOUND[k]).join('; ')}. Бронежилет не делает неуязвимым: синяк, треснувшее ребро, сбитое дыхание.]`);
        }
    }
    try { const sl = c.stashNote !== 'off' && (fight || c.stashNote === 'always') ? stashLine() : ''; if (sl) parts.push(sl); } catch (e) { console.warn('[Ангар] тайники', e); }
    if (veh.length) parts.push(`[Техника рядом: ${veh.join(' | ')}. Бензин и урон считаются, машина сама не чинится.]`);
    if (suits.length) parts.push(`[Костюмы: ${suits.join(' | ')}]`);
    if (dice.length) parts.push(`[Ангар · кубик на этот ответ: ${dice.join('; ')}. Исход решён, не меняй его и не называй кубиков.]`);
    for (const s of M().shots) parts.push(s.text);
    return parts.join('\n');
}

// ───────────── Летописец ─────────────

const CHRON_RULE = `

ang — оружие, патроны, техника, костюмы и лаборатория в ЭТОМ посте (строка «АНГАР» во входе, у вещей — id). Только то, что правда случилось в посте; ничего — {}. Пустые поля не пиши.
{"fire":[{"id":"","n":1}],"reload":[""],"draw":[""],"holster":[""],"give":[{"id":"","to":""}],"take":[{"id":"","who":""}],"drop":[{"id":"","where":""}],"dirty":[""],"clean":[""],"jam":[""],"break":[""],"use":[{"id":"","n":1}],"veh":[{"id":"","fuel":0,"dmg":{},"where":"","driver":"","burn":0}],"suit":[{"id":"","dmg":{},"worn":true,"where":"","st":""}],"lab":[{"id":"","note":""}],"newlab":"","seen":[{"kind":"","name":"","who":""}]}
fire — выстрелы из ствола (id из списка): «выстрелил» — 1, «дважды» — 2, «очередь» — 5–10, «опустошил магазин» — сколько там было; брошенная граната или выстрел из гаджета — тоже fire. reload — перезарядил. draw / holster — достал / убрал. give — отдал кому; take — взял, подобрал; drop — бросил, потерял, отобрали (where — где осталось). dirty — ствол в грязи, воде, песке; clean — почистил; jam — заклинило по тексту; break — сломалось. use — гаджет потратил заряды (n). veh — машина, мотоцикл, катер, джет, корабль: fuel — сколько бака ушло, отрицательное число в % (по городу −3…−8, за город −15…−30, полёт −10…−40), dmg — урон по зонам 0–100 (перед, зад, left, right, roof, glass, tires, engine; у корабля hull, engines, warp, life, shields, systems), where — где теперь стоит, driver — кто за рулём, burn — засветка +10…+40 (камеры, погоня, номера видели). suit — костюм: dmg по зонам (head, torso, arms, legs, systems), worn true/false — надели/сняли, where — где лежит, st — intact|damaged|repair|lost. lab — по каким проектам работали (id), note 4–12 слов. newlab — название нового изобретения, если его начали. seen — оружие, гаджеты, броня или техника, которых НЕТ в списке, но они появились у кого-то в посте: kind (pistol|revolver|smg|rifle|sniper|shotgun|knife|melee|throw|explosive|nonlethal|gadget|armor|car|bike|truck|boat|jet|ship), name — как в тексте, who — у кого.`;

const VEH_RE = /машин|тачк|авто|руль|рулём|газ[уа]?\b|тормоз|мотоцикл|байк|джип|фургон|грузовик|катер|лодк|джет|квинджет|корабл|скиталец|скитальц|бак(?![а-яёa-z0-9])|бензин|заправ|гараж|парковк|колес|шин[аыу]|фар[аыу]|car|bike|jet|ship/i;
const SUIT_RE = /костюм|броня|бронекостюм|маск[аеуи]|шлем|скафандр|снаряжени|экипировк|солярис|suit|armou?r|helmet/i;
const LAB_RE = /лаборатор|лаб[аеуы](?![а-яёa-z0-9])|прототип|изобрет|чертёж|чертеж|паяльн|схем[аеуы]|опыт|эксперимент|разработк|мастерск|прибор|верстак|lab\b/i;
export function chronHook(i = lastIndex()) {
    const c = cfg();
    if (!c.on || !c.chron || !hasChat()) return null;
    const W = world();
    const here = inScene();
    const text = plain(chat()[i]?.mes || '');
    const recent = (s) => s?.last != null && s.last >= lastIndex() - 6;
    const lines = [];
    const items = M().items.filter(it => {
        const s = W.items.get(it.id);
        if (!s || ['lost', 'broken'].includes(s.state) || it.kind === 'ammo' || it.kind === 'legend') return false;
        return s.hands || (!s.where && here.some(n => same(n, s.holder))) || (s.last != null && s.last >= lastIndex() - 6);
    }).slice(0, 16);
    if (items.length) lines.push(`вещи — ${items.map(it => { const s = W.items.get(it.id); return `${it.id} ${short(s.holder || it.owner) || '—'}: ${it.name}${D.isGun(it.kind) && it.cap ? ` [${s.inMag}/${it.cap}]` : it.gadget?.max ? ` [${s.charges} зар.]` : ''}${s.hands ? ' (в руках)' : ''}`; }).join('; ')}`);
    const k = clock();
    const l = norm(k.loc);
    const vehWords = VEH_RE.test(text);
    const veh = M().vehicles.filter(v => { const s = W.veh.get(v.id); if (!s || s.state === 'lost') return false; return (s.driver && here.some(n => same(n, s.driver))) || recent(s) || (l && s.where && (l.includes(norm(s.where)) || norm(s.where).includes(l))) || (vehWords && here.some(n => same(n, v.owner))) || norm(text).includes(norm(v.name).replace(/[«»]/g, '')); }).slice(0, 5);
    if (veh.length) lines.push(`техника — ${veh.map(v => `${v.id} ${v.name} (${short(v.owner) || '—'}, бак ${W.veh.get(v.id).fuel}%)`).join('; ')}`);
    const suitWords = SUIT_RE.test(text);
    const suits = M().suits.filter(s => { const d = W.suits.get(s.id); return here.some(n => same(n, s.who)) && (suitWorn(s) || recent(d) || suitWords); }).slice(0, 5);
    if (suits.length) lines.push(`костюмы — ${suits.map(s => `${s.id} ${short(s.who)}: ${s.name}${suitWorn(s) ? ' (надет)' : ''}`).join('; ')}`);
    const pl = LAB_RE.test(text) ? projectsNow().filter(p => !p.dead && (W.proj.get(p.id)?.stage ?? 0) < D.STAGES.length - 1).slice(0, 6) : [];
    if (pl.length) lines.push(`проекты лабы — ${pl.map(p => `${p.id} ${p.name} (${D.STAGES[W.proj.get(p.id)?.stage ?? 0]})`).join('; ')}`);
    return { key: '"ang": {}', rule: CHRON_RULE, input: `АНГАР: ${lines.join('. ') || 'в списке пусто — смотри только seen и newlab'}.`, tokens: 300 };
}

const ID_OK = (list) => (id) => list.some(x => x.id === id);
/** Ответ Летописца → записи поста (только с id, которые есть). */
export function normEvents(a) {
    if (!a || typeof a !== 'object') return [];
    const m = M();
    const isItem = ID_OK(m.items), isVeh = ID_OK(m.vehicles), isSuit = ID_OK(m.suits), isProj = ID_OK(m.projects);
    const out = [];
    const ids = (v) => arr(v).map(x => (typeof x === 'string' ? x : str(x?.id))).map(str).filter(Boolean);
    for (const x of arr(a.fire)) { const id = str(x?.id ?? x); if (isItem(id)) out.push({ t: 'fire', id, n: Math.max(1, Math.min(200, Math.round(num(x?.n, 1)))) }); }
    for (const t of ['reload', 'draw', 'holster', 'dirty', 'clean', 'jam', 'break']) for (const id of ids(a[t])) if (isItem(id)) out.push({ t, id });
    for (const x of arr(a.give)) { const id = str(x?.id); if (isItem(id) && str(x?.to)) out.push({ t: 'give', id, to: cut(str(x.to), 60) }); }
    for (const x of arr(a.take)) { const id = str(x?.id ?? x); if (isItem(id)) out.push({ t: 'take', id, who: cut(str(x?.who), 60) }); }
    for (const x of arr(a.drop)) { const id = str(x?.id ?? x); if (isItem(id)) out.push({ t: 'drop', id, where: cut(str(x?.where), 80) }); }
    for (const x of arr(a.use)) { const id = str(x?.id ?? x); if (isItem(id)) out.push({ t: 'use', id, n: Math.max(1, Math.min(50, Math.round(num(x?.n, 1)))) }); }
    for (const x of arr(a.veh)) {
        const id = str(x?.id); if (!isVeh(id)) continue;
        const dmg = {};
        for (const [z, v] of Object.entries(x?.dmg && typeof x.dmg === 'object' ? x.dmg : {})) { const n = clamp(v); if (n) dmg[str(z)] = n; }
        const e = { t: 'veh', id, fuel: Math.max(-100, Math.min(100, Math.round(num(x?.fuel, 0)))), dmg, where: cut(str(x?.where), 80), driver: cut(str(x?.driver), 60), burn: clamp(x?.burn ?? 0), state: str(x?.state) };
        if (e.fuel || Object.keys(dmg).length || e.where || e.driver || e.burn || e.state) out.push(e);
    }
    for (const x of arr(a.suit)) {
        const id = str(x?.id); if (!isSuit(id)) continue;
        const dmg = {};
        for (const [z, v] of Object.entries(x?.dmg && typeof x.dmg === 'object' ? x.dmg : {})) { const n = clamp(v); if (n) dmg[str(z)] = n; }
        const e = { t: 'suit', id, dmg, where: cut(str(x?.where), 80), st: D.SUIT_ST[str(x?.st)] ? str(x.st) : '' };
        if (typeof x?.worn === 'boolean') e.worn = x.worn;
        if (Object.keys(dmg).length || e.where || e.st || typeof e.worn === 'boolean') out.push(e);
    }
    for (const x of arr(a.lab)) { const id = str(x?.id ?? x); if (isProj(id)) out.push({ t: 'lab', id, note: cut(str(x?.note), 120) }); }
    if (str(a.newlab)) out.push({ t: 'newlab', name: cut(str(a.newlab), 90) });
    for (const x of arr(a.seen)) { if (str(x?.name)) out.push({ t: 'seen', kind: cut(str(x.kind), 20), name: cut(str(x.name), 80), who: cut(str(x.who), 60) }); }
    return out.slice(0, 60);
}

/** После Летописца: запись поста, тосты, прототипы. Возвращает строки для тоста. */
export function afterPost(i, j, msg) {
    if (!cfg().on) return [];
    const c = chat();
    const m = msg || c[i];
    if (!m) return [];
    const ev = normEvents(j?.ang);
    const key = keyOf(m);
    const store = M().posts;
    if (ev.length) store[key] = { i, ev, at: Date.now() };
    else if (store[key]) delete store[key];
    trimPosts();
    touch();
    const out = [];
    const W = world();
    for (const e of ev) {
        const it = e.id ? itemById(e.id) : null;
        const s = it ? W.items.get(it.id) : null;
        if (e.t === 'fire' && it && s && D.isGun(it.kind) && it.cap) out.push(s.inMag <= 0 ? `${short(s.holder)}: ${it.name} пуст` : `${short(s.holder)} · ${it.name}: ${s.inMag}/${it.cap}`);
        if (e.t === 'reload' && it && s && (s.noMag || s.noAmmo)) out.push(`${short(s.holder)}: перезаряжать ${it.name} нечем`);
        if (e.t === 'drop' && it) out.push(`${it.name} остался: ${e.where || 'на месте'}`);
        if (e.t === 'use' && it?.gadget?.proto) {
            const r = protoTest(it);
            if (r.out !== 'ok') arm('proto', `[Ангар · прототип «${it.name}»: в прошлый раз он ${r.text}. Если им пользуются снова — так же; это железо, а не каприз.]`, { key: it.id });
        }
    }
    const seen = ev.filter(e => e.t === 'seen' && !isKnown(e));
    if (seen.length) out.push(`Новое в посте: ${seen.slice(0, 3).map(e => e.name).join(', ')} — можно добавить в Ангаре`);
    const nl = ev.find(e => e.t === 'newlab');
    if (nl && !M().projects.some(p => norm(p.name) === norm(nl.name))) out.push(`Новое изобретение: ${nl.name} — в лабе`);
    return out;
}
function trimPosts() {
    const store = M().posts;
    const keys = Object.keys(store);
    if (keys.length < 500) return;
    const live = new Set(chat().map(keyOf));
    const dead = keys.filter(k => !live.has(k)).sort((a, b) => (store[a].at || 0) - (store[b].at || 0));
    for (const k of dead.slice(0, Math.max(0, keys.length - 400))) delete store[k];
}
/** Предложения из постов: «появилось, а в Ангаре нет». */
export function isKnown(e) {
    const n = norm(e.name);
    if (M().hide.includes(n)) return true;
    return [...M().items, ...M().vehicles].some(x => norm(x.name) === n || (n.length > 4 && (norm(x.name).includes(n) || n.includes(norm(x.name)))));
}
export function suggestions() {
    const W = world();
    const out = [];
    for (const e of W.seen) if (!isKnown(e) && !out.some(x => norm(x.name) === norm(e.name))) out.push(e);
    for (const e of W.newlab) if (!M().projects.some(p => norm(p.name) === norm(e.name)) && !M().hide.includes(norm(e.name)) && !out.some(x => norm(x.name) === norm(e.name))) out.push({ ...e, kind: 'lab' });
    return out.slice(-12).reverse();
}
export function hideSuggestion(name) { const m = M(); m.hide = [...new Set([...m.hide, norm(name)])].slice(-200); touch(); }

// ───────────── деньги: счета людей в Life (LifeMoney, Life 0.71+), иначе — банк Телефона (Phone-ST) ─────────────

const LM = () => { try { return globalThis.LifeMoney?.ready?.() ? globalThis.LifeMoney : null; } catch { return null; } };
/** Чем можно платить (Life): сперва счета того, для кого покупка, потом её, потом остальных. */
export function payers(who = '') { const lm = LM(); try { return lm ? lm.payers(who) : []; } catch { return []; } }
export function defaultPayer(who = '') { const lm = LM(); try { return lm ? lm.defaultPayer('angar', who) : ''; } catch { return ''; } }
let bankMod = null;
export async function bank() {
    if (bankMod !== null) return bankMod;
    try { const b = await import('/scripts/extensions/third-party/Phone-ST/bank.js'); bankMod = typeof b.getBank === 'function' ? b : false; } catch { bankMod = false; }
    return bankMod;
}
export function balance(acc = '') {
    const lm = LM();
    if (lm) { try { const b = lm.balance(acc || lm.defaultPayer('angar', '')); if (b) return { v: b.v, text: `${b.text} · ${b.name}` }; } catch { /* */ } }
    if (!bankMod) return null;
    try { const bk = bankMod.getBank(); return { v: num(bk.balance), text: bankMod.fmtMoney(bk.balance) }; } catch { return null; }
}
export function money(n) { try { const lm = LM(); if (lm) return lm.fmt(n); return bankMod?.fmtMoney ? bankMod.fmtMoney(n) : `$${Math.round(n).toLocaleString('ru-RU')}`; } catch { return `$${n}`; } }
export const priceNum = (p) => { const s = String(p ?? '').replace(/\s/g, '').replace(',', '.'); const m = s.match(/-?\d+(\.\d+)?/); if (!m) return 0; let v = Number(m[0]); if (/k|тыс/i.test(s)) v *= 1000; if (/m|млн/i.test(s)) v *= 1e6; return Math.round(v); };
export async function pay(amount, label, category = 'оружие', acc = '', who = '') {
    const lm = LM();
    if (lm && amount > 0) {
        const r = await lm.pay({ acc, who, amount, label: cut(label, 80), category, src: 'angar' });
        return r.ok ? { ok: true, acc: r.acc, name: r.name } : { ok: false, why: r.why || 'не вышло' };
    }
    const b = await bank();
    if (!b || !(amount > 0)) return { ok: false, why: b ? '' : 'банк Телефона не найден — без списания' };
    try {
        const bal = num(b.getBank().balance);
        if (bal < amount) return { ok: false, why: `на счету ${b.fmtMoney(bal)} — не хватает` };
        b.addTransaction({ amount: -amount, label: cut(label, 80), category });
        return { ok: true };
    } catch (e) { return { ok: false, why: String(e?.message || e) }; }
}

// ───────────── запросы к умной модели ─────────────

const chatNow = () => { try { const c = ctx(); return String(c.getCurrentChatId?.() || c.chatId || ''); } catch { return ''; } };
/** Пока модель думала, открыли другой чат — чужой ответ сюда не пишем (раньше вещи одной истории ложились в другую). */
async function stay(p) {
    const was = chatNow();
    const r = await p;
    if (chatNow() !== was) throw new Error('Пока модель думала, открылся другой чат — сюда не записала. Вернись и нажми ещё раз');
    return r;
}
const askJson = (...a) => stay(askJsonRaw(...a));
async function askJsonRaw(system, user, tokens, what, check, story = null) {
    const msgs = [{ role: 'system', content: system }, { role: 'user', content: user }];
    const o = { what: `Ангар: ${what}`, check };
    if (story && A?.askFillJson && cfg().model === 'deep') return A.askFillJson(msgs, tokens, o, story);
    if (cfg().model === 'deep' && A?.askDeepJson) return A.askDeepJson(msgs, tokens, o);
    if (A?.askJson) return A.askJson(msgs, tokens, o);
    throw new Error('Нужен Life: Ангар говорит через его модели (Мир → ⚙)');
}
const ERA_LINE = () => {
    const e = era();
    const k = clock();
    return `Эпоха: ${e.name} (${e.title}), дата истории: ${[k.date || storyDay(), k.time].filter(Boolean).join(', ') || 'неизвестна'}${k.loc ? `, место: ${k.loc}` : ''}.`;
};
const STYLE = 'Мир — ролевая God Complex (AU по MCU), по-русски. Держи канон и эпоху: никаких анахронизмов (в 1940-х — оружие 1940-х, в 2014 — 2014-го). Цены — в долларах США эпохи. Характеристики — честные, как у настоящих образцов; без инструкций по изготовлению и переделке.';
const ITEM_SCHEMA = '{"kind":"pistol|revolver|smg|rifle|sniper|shotgun|heavy|knife|melee|throw|explosive|nonlethal|gadget|armor|legend|disguise|ammo|gear|other","name":"короткое имя","model":"реальная модель или «своя разработка»","caliber":"","cap":0,"feed":"mag|cyl|tube|clip|single|belt|charge|none","mags":2,"ammo":"fmj|hp|sub|ap|tracer|rubber|tranq|emp|shock|vib","stats":{"dmg":3,"acc":3,"range":3,"conceal":3,"noise":3,"reliab":4,"weight":"0,7 кг","eff":"50 м","rate":"полуавтомат"},"price":0,"desc":"2–4 предложения: что это, каково в руке, где хорошо и чем плохо","mods":[],"slot":"","qty":1,"gadget":{"does":"","max":3,"recharge":"","side":"","limit":"","reliab":4,"proto":false},"armor":{"level":3,"covers":""},"legend":{"alias":"","nation":"","docs":"","cover":""}}';

/** Магазин: ассортимент от умной модели. forWho — витрина под человека: по его досье (стиль боя, навыки, характер). */
const shopKey = (shop, cat, forWho = '') => `${era().id}:${shop.id}:${cat}${forWho ? `:${norm(canon(forWho))}` : ''}`;
export async function shopGen(shop, cat, ask = '', more = false, forWho = '') {
    const e = era();
    const key = shopKey(shop, cat, forWho);
    const fw = forWho ? canon(forWho) : '';
    const dos = fw ? dossierOf(fw) : null;
    let about = '';
    if (fw && !dos) { try { about = cut(str(A?.lore?.card?.(fw, 1400)), 1400); } catch { /* */ } }
    const fit = fw ? ',"fit":"одна фраза: чем подойдёт именно ему (или чем не подойдёт)"' : '';
    const m = M();
    const have = m.shop[key]?.list || [];
    const n = Math.max(4, Math.min(16, num(cfg().shopN, 10)));
    const catTxt = cat === 'all' ? 'всего понемногу: пистолеты, длинноствольное, ножи, нелетальное, броня, шпионские гаджеты, патроны' : (D.SHOP_CATS.find(c => c[0] === cat)?.[1] || cat);
    const isVeh = cat === 'vehicle';
    const sys = isVeh ? `Ты — ${shop.name}: продавец техники в ролевой истории. ${shop.desc} ${STYLE}
Собери предложение: ${Math.min(n, 8)} позиций — машины, мотоциклы, фургоны${['aim', 'ship', 'shield'].includes(e.id) ? ', катера, может быть джет' : ''}. Честные характеристики и описание живым языком: что за машина, как едет, чем хороша для шпиона и чем плоха.${shop.id === 'black' ? ' Чёрный рынок: перебитые номера, тёмное прошлое — в описании.' : ''}
Ответ — только JSON: {"items":[{"kind":"car|bike|truck|boat|jet","name":"","model":"","color":"","price":0,"desc":"2–4 предложения","fuelType":"gas|diesel|charge|jet","stats":{"speed":3,"handling":3,"armor":1,"seats":5,"range":600},"mods":[]${fit}}]}` : `Ты — ${shop.name}: продавец в ролевой истории. ${shop.desc} ${STYLE}
Собери ассортимент: ${n} позиций, раздел — ${catTxt}. У каждой — честная характеристика и описание живым языком, как у хорошего продавца: что это, каково в руке, для чего и чем плохо. Разные ценовые уровни, есть что-то неожиданное.${shop.id === 'black' ? ' Чёрный рынок: у части товара тёмное прошлое — номера спилены, «засветилось» где-то; это в описании.' : ''}${shop.pay !== 'money' ? ' Тут не платят деньгами — price ставь 0, а в desc скажи, чего это будет стоить (подпись, услуга, вопрос Джека).' : ''}
Ответ — только JSON: {"items":[${fit ? ITEM_SCHEMA.replace(/\}$/, `${fit}}`) : ITEM_SCHEMA}]}. Пустые поля не пиши. Для ammo: caliber, qty (сколько патронов в упаковке), price за упаковку.`;
    if (isVeh) { /* схема техники уже в sys */ }
    const forLine = fw ? `\nВитрина под одного покупателя: ${fw}. ${dos ? `Его досье: ${dossierLine(dos)}.` : `О нём: ${about || 'карточки нет — по канону и истории'}.`}\nПодбери под его стиль боя, навыки, тело и характер — не шаблон «для агента»; того, что у него уже есть, не предлагай (${ownedLine(fw) || 'ничего нет'}).` : '';
    const usr = `${ERA_LINE()}\nКто покупает: ${fw || cast().join(', ')}.${forLine}${ask ? `\nПросьба покупателя: ${ask}` : ''}${more && have.length ? `\nУже на витрине (не повторяй): ${have.map(x => x.name).join(', ')}` : ''}`;
    const j = await askJson(sys, usr, 4200, 'магазин', (x) => Array.isArray(x?.items) && x.items.length);
    const list = arr(j.items).filter(x => str(x?.name)).slice(0, 16).map(x => ({ ...x, fit: cut(str(x.fit), 200), _id: uid(), _veh: isVeh, _for: fw }));
    m.shop[key] = { at: Date.now(), list: more ? [...have, ...list] : list, ask, for: fw };
    touch();
    return m.shop[key].list;
}
export const shopList = (shop, cat, forWho = '') => M().shop[shopKey(shop, cat, forWho)]?.list || [];
export async function buy(shop, x, owner, acc = '') {
    const why = x.fit && same(x._for, owner) ? x.fit : '';
    if (x._veh) {
        const v = normVeh({ ...x, why }, { owner, src: 'shop' });
        if (!v.base.where) v.base.where = shop.id === 'aim' ? 'гараж А.И.М.' : 'гараж';
        const price = priceNum(x.price);
        let paid = D.PAY_WORD[shop.pay] || '';
        if (shop.pay === 'money' && price > 0) {
            const r = await pay(price, `${shop.name}: ${v.name}`, 'транспорт', acc, owner);
            if (!r.ok && r.why && !/не найден/.test(r.why)) throw new Error(r.why);
            paid = r.ok ? `−${money(price)}${r.name ? ` · ${r.name}` : ''}` : r.why;
        }
        addVeh(v);
        logFeed(`${shop.name}: ${v.name} → ${short(owner)}${paid ? ` (${paid})` : ''}`, 'shop');
        return { it: v, paid, veh: true };
    }
    const it = normItem({ ...x, why }, { owner, src: 'shop', from: shop.name });
    if (!it.where) { it.where = shop.pay === 'req' && /А\.И\.М|Щ\.И\.Т|Гидр|С\.Н\.Р/.test(shop.name) ? `склад: ${shop.name.replace(/^(Склад|Арсенал|Квартирмейстер)\s*/i, '')}` : 'дома'; it.base.where = it.where; it.base.holder = owner; }
    const price = priceNum(x.price);
    let paid = '';
    if (shop.pay === 'money' && price > 0) {
        const r = await pay(price, `${shop.name}: ${it.name}`, 'оружие', acc, owner);
        if (!r.ok && r.why && !/не найден/.test(r.why)) throw new Error(r.why);
        paid = r.ok ? `−${money(price)}${r.name ? ` · ${r.name}` : ''}` : r.why;
    } else paid = D.PAY_WORD[shop.pay] || '';
    addItem(it);
    logFeed(`${shop.name}: ${it.name} → ${short(owner)}${paid ? ` (${paid})` : ''}`, 'shop');
    return { it, paid };
}

// ───────────── квартирмейстер: досье бойца и набор по логике ─────────────
// Набор собирается не из того, что уже мелькало, а из того, кто он: стиль боя, навыки, тело, характер, привычки.
// Сначала досье (одно на человека и эпоху; правится руками и держит все наборы в одной логике), потом набор
// под сценарий. Каждая вещь — с «почему ему»; что из истории — помечено, основа — логика.

const dosKey = (who) => `${norm(canon(who))}:${era().id}`;
export function dossierOf(who) { return M().dossier[dosKey(who)] || null; }
export function normDossier(p) {
    if (!p || typeof p !== 'object') return null;
    const list = (v, n, len) => arr(v).map(x => cut(str(x), len)).filter(Boolean).slice(0, n);
    const d = {
        style: cut(str(p.style), 280), role: cut(str(p.role), 60),
        skills: list(p.skills, 7, 50), weak: list(p.weak, 4, 100),
        temper: cut(str(p.temper), 280), rules: list(p.rules, 4, 150),
    };
    return d.style || d.skills.length || d.temper ? d : null;
}
export function setDossier(who, patch, edited = false) {
    const cur = dossierOf(who) || {};
    const d = normDossier({ ...cur, ...patch });
    const m = M();
    if (!d) { delete m.dossier[dosKey(who)]; touch(); return null; }
    m.dossier[dosKey(who)] = { ...d, who: canon(who), era: era().id, at: storyDay() || '', edited: !!(edited || cur.edited) };
    touch();
    return m.dossier[dosKey(who)];
}
export function dropDossier(who) { delete M().dossier[dosKey(who)]; touch(); }
export const dossierLine = (d) => (d ? [
    d.role && `роль: ${d.role}`, d.style && `стиль боя: ${d.style}`, d.skills?.length && `навыки: ${d.skills.join(', ')}`,
    d.weak?.length && `слабые места: ${d.weak.join('; ')}`, d.temper && `характер в снаряжении: ${d.temper}`, d.rules?.length && `его правила: ${d.rules.join('; ')}`,
].filter(Boolean).join('. ') : '');

/** Способности из Life (Персонаж → способности с пределами). */
export function powersOf(who) {
    try {
        const by = A?.chatMeta?.()?.powers?.by || {};
        const k = Object.keys(by).find(n => same(n, who));
        return k ? arr(by[k]).filter(x => x && str(x.name)) : [];
    } catch { return []; }
}
function heroOf(who) {
    try { const list = A?.settings?.()?.hero?.list || {}; const k = Object.keys(list).find(n => same(n, who)); return k ? list[k] : null; } catch { return null; }
}
const SKILL_RE = /оруж|бо[йюяеё]|драк|стрел|снайпер|винтов|пистолет|револьвер|автомат|нож|клин[оу]к|лезви|рукопаш|единоборств|тренир|навык|умеет|умени|спецназ|агент|шпион|разведк|убий|убийц|киллер|наёмн|наемн|солдат|сержант|арми|войн|фронт|бионик|протез|сыворот|способн|мутант|энерги|боев|тактик|мисси|задани|операци|прикрыти|легенд|маскир|взрыв|гранат|брон|костюм|гаджет|изобрет|пилот|вожд|паранои|параноик|кошмар|триггер|охран|тайник|привычк|травм|страх|тревог|бдительн|контрол|защит|weapon|sniper|knife|fight|combat|assassin|soldier|spy|agent|skill|arm\b/i;

/** Материалы на досье: карточка, ядро характера, способности, лор о бое и навыках, герой. */
export async function dossierText(who) {
    const name = canon(who);
    const parts = [];
    try { const t = A?.lore?.card?.(name, 3500); if (str(t)) parts.push(`## Карточка\n${t}`); } catch { /* */ }
    try { const t = A?.lore?.core?.(name); if (str(t)) parts.push(`## Ядро характера\n${cut(t, 1600)}`); } catch { /* */ }
    const pw = powersOf(name);
    if (pw.length) parts.push(`## Способности (с пределами)\n${pw.slice(0, 10).map(x => `- ${str(x.name)}${x.can ? `: ${str(x.can)}` : ''}${x.limit ? `; предел: ${str(x.limit)}` : ''}${x.cost ? `; цена: ${str(x.cost)}` : ''}`).join('\n')}`);
    if (!(cfg().model === 'deep' && A?.askFillJson)) {   // в умном запросе свод о нём придёт сам
        try {
            const p = A?.story?.person?.(name);
            if (p) {
                const bits = [p.who, p.arc, ...[['черты', p.traits], ['привычки', p.habits], ['страхи', p.fears], ['раны', p.wounds]].filter(([, v]) => arr(v).length).map(([l, v]) => `${l}: ${arr(v).join(', ')}`), p.now && `сейчас: ${p.now}`];
                parts.push(`## Свод истории о нём\n${bits.filter(Boolean).join('\n')}`);
            }
        } catch { /* */ }
    }
    try { const t = await A?.lore?.about?.(name, { re: SKILL_RE, max: 7000 }); if (str(t)) parts.push(`## Лор о нём: бой, навыки, привычки\n${t}`); } catch { /* */ }
    const h = heroOf(name);
    if (h && (h.alias || h.suitLook)) parts.push(`## Герой\n${[h.alias && `имя героя: ${h.alias}`, h.suitLook && `костюм: ${cut(h.suitLook, 300)}`].filter(Boolean).join('; ')}`);
    return parts.join('\n\n');
}
/** Тело сейчас: раны, действующие вещества, беременность — то, что режет снаряжение. */
export async function bodyNow(who) {
    const out = [];
    try { const h = A?.senses?.hurt?.(who); if (num(h?.lvl) >= 1) out.push(`ранен: тяжесть ${h.lvl} из 4${num(h.n) > 1 ? `, ран ${h.n}` : ''}`); } catch { /* */ }
    try { const fx = arr(A?.senses?.fx?.(who)); if (fx.length) out.push(`действует: ${fx.map(x => str(x?.what)).filter(Boolean).join(', ')}`); } catch { /* */ }
    if (same(who, userName())) { await loadZ(); const z = pregnant(); if (z) out.push(`беременна, ${z.text} — без отдачи в живот, тяжёлого, бега и прыжков${z.week >= 20 ? '; ремни и броня на живот не садятся' : ''}`); }
    return out.join('; ');
}
function sceneText(scen) {
    const k = clock();
    const lines = [`Место: ${k.loc || 'неизвестно'}${k.cast.length ? `; в сцене: ${k.cast.join(', ')}` : ''}.`];
    if (scen === 'now') {
        const c = chat();
        const posts = [];
        for (let i = c.length - 1; i >= 0 && posts.length < 3; i--) {
            const m = c[i];
            if (!m || m.extra?.type === 'comment') continue;
            posts.unshift(`[#${i}] ${m.name}: ${cut(plain(m.mes), 900)}`);
        }
        if (posts.length) lines.push(`Последние посты:\n${posts.join('\n\n')}`);
    }
    return lines.join('\n');
}
const ownedLine = (who) => {
    const W = world();
    const it = M().items.filter(x => same(x.owner, who)).map(x => { const s = W.items.get(x.id) || {}; return `${x.name}${s.where ? ` (${s.where})` : s.slot ? ` (${D.slotById(s.slot)?.short || 'при себе'})` : ''}`; });
    const vs = M().vehicles.filter(x => same(x.owner, who)).map(x => x.name);
    const ss = M().suits.filter(x => same(x.who, who)).map(x => `костюм «${x.name}»`);
    return [...it, ...vs, ...ss].slice(0, 40).join(', ');
};
const SRC_WORD = { logic: 'логика', story: 'из истории' };
const KIT_EXTRA = '"why":"почему именно ему — одной фразой, через его навык, тело, характер или привычку","src":"logic|story"';
function normKitList(list, n, rooms = null) {
    return arr(list).filter(x => x && str(x.name)).slice(0, n).map(x => {
        const o = {
            ...x, name: cut(str(x.name), 80), why: cut(str(x.why), 240), src: x.src === 'story' ? 'story' : 'logic',
            slot: D.slotById(str(x.slot)) ? str(x.slot) : '', where: cut(str(x.where), 80),
        };
        if (rooms) {   // тайники дома: не на теле, комната — из списка Дома, место — коротко
            o.slot = '';
            o.room = rooms.some(r => r.id === str(x.room)) ? str(x.room) : (rooms.find(r => norm(r.name) === norm(str(x.room)))?.id || '');
            o.stash = cut(str(x.stash), 60);
            o.homemade = !!x.homemade;
        }
        return o;
    });
}

/** Набор от квартирмейстера: досье бойца → набор под сценарий. fresh — досье заново; alt — другой вариант. */
export async function kitGen(who, { scen = 'now', ask = '', fresh = false, alt = null } = {}) {
    who = canon(who);
    const S = D.kitScen(scen);
    const dos = fresh ? null : dossierOf(who);
    const e = era();
    const lab = projectsNow().filter(p => !p.dead && projStage(p) >= D.STAGES.length - 1 && ['gadget', 'weapon', 'ammo', 'armor', 'med', 'other'].includes(p.out)).map(p => p.name);
    const max = S.id === 'war' ? 14 : S.id === 'cover' ? 9 : S.home ? 10 : 12;
    const home = S.home ? domHome() : null;
    const inventor = same(who, userName()) || /хеди|hedy/i.test(who) || /инжен|изобрет|гени/i.test(dos ? dossierLine(dos) : '');
    const homeRule = !S.home ? '' : `
Сценарий «Тайники дома». Всё — НЕ на теле (slot ""): каждая вещь лежит в тайнике ${home ? 'в одной из комнат их дома: room — id комнаты из списка ниже' : 'дома: where — где именно'}, stash — где именно в комнате, 2–6 слов, конкретно и по-бытовому (под подушкой дивана, в морозилке за пельменями, приклеен под столешницей, в коробке с ёлочными игрушками, за вентиляционной решёткой). Тайники — по его характеру и навыкам: где он бывает, откуда успеет дотянуться, куда никто не полезет; разнеси по комнатам, не всё в одну. Уже заведённые тайники можно занимать.${inventor ? `
Она — инженер и гений: кроме стволов и ножей — её безумные технические приблуды. Можно готовые изобретения из лаборатории (список ниже) и мелкие самоделки для дома, которых в лабе нет (шокер в банке с печеньем, дрон-муха в люстре, ЭМИ в тостере, сеть-ловушка в карнизе) — самоделкам homemade:true, kind "gadget" или "nonlethal", в desc — что делает и как срабатывает, в gadget.does — коротко. Самоделок — не больше половины.` : ''}`;
    const sys = `Ты — квартирмейстер и инструктор ролевой истории God Complex (шпионы, агенты, герои). Собери набор персонажа «${who}» — НЕ список того, что уже мелькало в истории, а то, что такой человек с его стилем боя, навыками, телом, характером и привычками реально взял бы ${S.ask}.${homeRule}
Сначала досье бойца. Если досье дано — держись его, не переписывай; если нет — составь по материалам: стиль боя (как он дерётся и убивает или как избегает драки), роль, сильные навыки, слабые места и ограничения, характер в снаряжении (как характер решает, что и как он носит: паранойя — второй нож в ботинке и ствол в каждой комнате; сентиментальность — старый ствол, который давно пора сменить; брезгует шумом — глушитель и нож), его личные правила ношения.
Потом набор. Правила:
— Каждая вещь вытекает из досье: в why — почему именно ему, одной фразой. Никаких «на всякий случай» и шаблонного «как у всех агентов».
— Основа — логика (src:"logic"). Канонное и любимое из истории можно (src:"story"), но логических больше половины.
— Реализм ремесла: что прячется под одеждой эпохи и сезона, что звенит на рамке и светится на досмотре, что выдаёт легенду; вес и сколько рук свободно; патронов — разумно, под его стволы.
— Изобретения Хеди — только настоящие, из её лаборатории (список ниже); новых не выдумывай — для нового есть лаба.
— Учитывай тело: раны, беременность, бионику, сыворотку, силы — что они дают и что запрещают.
— Не больше ${max} вещей; техника и костюмы — только если сценарий их правда требует (не больше 2 и 2).
${STYLE}
Ответ — только JSON: {"profile":{"style":"1–2 предложения","role":"2–4 слова","skills":["до 7 коротких"],"weak":["до 4"],"temper":"1–2 предложения","rules":["до 4 коротких"]},"items":[${ITEM_SCHEMA.replace(/\}$/, `,${KIT_EXTRA}${S.home ? ',"room":"id комнаты","stash":"где именно в комнате","homemade":false' : ''}}`)}],"vehicles":[{"kind":"car|bike|truck|boat|jet|ship","name":"","model":"","color":"","plate":"","desc":"","stats":{"speed":3,"handling":3,"armor":1,"seats":5,"range":600},"where":"",${KIT_EXTRA}}],"suits":[{"name":"","kind":"hero|tactical|armor|uniform|stealth|space","look":"как выглядит, для картинок, 1–3 предложения","note":"","systems":[],"armor":3,${KIT_EXTRA}}],"why":"одно предложение: логика набора в целом"}.
У каждой вещи slot — куда на теле: ${D.SLOTS.map(s => s.id).join('|')}; "" — не на теле, тогда where: где лежит (дома, в машине, тайник, сейф).`;
    const body = await bodyNow(who);
    const usr = [
        ERA_LINE(),
        `Персонаж: ${who}. Сценарий: «${S.name}» — ${S.ask}.${str(ask) ? `\nУточнение: ${cut(str(ask), 300)}` : ''}`,
        dos ? `Досье (уже собрано${dos.edited ? ', поправлено руками' : ''} — держись его, profile верни таким же): ${dossierLine(dos)}.` : 'Досье ещё нет — составь его по материалам ниже.',
        body ? `Тело сейчас: ${body}.` : '',
        `Уже есть у него в Ангаре (это его вещи; не повторяй, но опирайся — патроны под его стволы, ножны под его нож): ${ownedLine(who) || 'ничего'}.`,
        lab.length ? `Готовые изобретения из лаборатории Хеди (можно выдать): ${lab.join(', ')}.` : '',
        home ? `Комнаты их дома (${home.place}): ${home.rooms.map(r => `${r.id} — ${r.name}`).join('; ')}.` : '',
        home && M().stashes.some(s => s.home === home.id) ? `Уже заведённые тайники в доме: ${M().stashes.filter(s => s.home === home.id).map(s => s.name).slice(0, 30).join('; ')}.` : '',
        alt?.length ? `Предыдущий вариант набора был: ${alt.join(', ')}. Дай ДРУГОЙ вариант по тому же досье — другой подход к сценарию, не повторяя этих вещей.` : '',
        `## Сцена\n${sceneText(S.id)}`,
        `## Материалы на досье\n${await dossierText(who) || 'карточки и лора о нём не нашлось — опирайся на свод истории и канон MCU'}`,
    ].filter(Boolean).join('\n');
    const j = await askJson(sys, usr, 6400, `квартирмейстер: ${short(who)}`, (x) => x && Array.isArray(x.items) && x.items.length, { who, world: true, pairs: false });
    if (!dos) setDossier(who, normDossier(j.profile) || {});
    const res = {
        who, scen: S.id, era: e.id, at: Date.now(), ask: cut(str(ask), 300), why: cut(str(j.why), 300),
        items: normKitList(j.items, max, home ? home.rooms : null), vehicles: S.home ? [] : normKitList(j.vehicles, 2), suits: S.home ? [] : normKitList(j.suits, 2),
    };
    if (home) res.home = home.id;
    M().kits[norm(who)] = res;
    touch();
    return res;
}
export const lastKit = (who) => { const k = M().kits[norm(canon(who))]; return k && k.era === era().id ? k : null; };
export const srcWord = (s) => SRC_WORD[s] || SRC_WORD.logic;

/** Из истории: что уже было в чате и лоре — оружие, техника, изобретения, костюмы. */
export async function fromStory(kind) {
    const what = {
        arm: 'оружие, ножи, гаджеты, броню, документы-легенды и патроны, которые были у персонажей в истории; у кого что; где лежит',
        gar: 'машины, мотоциклы, катера, джеты и корабли, которые были в истории: чьи, где стоят, в каком состоянии',
        lab: 'изобретения и разработки Хеди (и совместные), которые были в истории и лоре: что, когда (год её жизни), в каком состоянии; что взорвалось или брошено',
        suit: 'костюмы героев и тактическое снаряжение: чей, как выглядит, в каком состоянии, где лежит',
    }[kind];
    const have = {
        arm: M().items.map(x => x.name), gar: M().vehicles.map(x => x.name), lab: M().projects.map(x => x.name), suit: M().suits.map(x => `${x.who}: ${x.name}`),
    }[kind] || [];
    const schema = {
        arm: `{"items":[${ITEM_SCHEMA.replace('"kind"', '"owner":"чьё","where":"где лежит, если не при себе","kind"')}]}`,
        gar: '{"vehicles":[{"kind":"car|bike|truck|boat|jet|ship","name":"","model":"","color":"","plate":"","owner":"","where":"","desc":"","stats":{"speed":3,"handling":3,"armor":1,"seats":5,"range":600}}]}',
        lab: '{"projects":[{"name":"","field":"energy|bio|tech|weapon|cyber|chem|space|other","out":"gadget|weapon|ammo|mod|armor|suit|vehicle|med|soft|other","stage":4,"ty":2014,"note":"1–3 предложения: что и чем кончилось","team":[],"dead":false,"deadWhy":""}]}',
        suit: '{"suits":[{"who":"","name":"","kind":"hero|tactical|armor|uniform|stealth|space","look":"для картинок","note":"","where":"","systems":[],"armor":3}]}',
    }[kind];
    const sys = `Ты — архивист ролевой истории God Complex. Прочитай свод истории, лор и последние события и выпиши ${what}. Только то, что действительно есть в истории или лоре; не выдумывай. ${STYLE}
Ответ — только JSON: ${schema}. Не больше 20 позиций.`;
    const usr = `${ERA_LINE()}\nУже есть (не повторяй): ${have.join('; ') || 'ничего'}.\n\n${await historyText()}`;
    const check = (x) => x && (Array.isArray(x.items) || Array.isArray(x.vehicles) || Array.isArray(x.projects) || Array.isArray(x.suits));
    return askJson(sys, usr, 5200, `из истории (${kind})`, check, { world: true, pairs: false });
}

/** Свод для «из истории»: события Horae, лорбуки по теме, последние посты. */
const LORE_RE = /изобр|разработ|прототип|прибор|устройств|гаджет|костюм|броня|оружи|пистолет|винтовк|нож|корабл|скиталец|джет|квинджет|машин|мотоцикл|лаборатор|варп|сыворот|двигател/i;
async function historyText() {
    const parts = [];
    try {
        const ev = (A?.horaeEvents?.() || []).slice(-80).map(e => `${e.timestamp?.story_date || ''} — ${e.event?.summary || ''}`.trim()).filter(l => l.length > 6).join('\n');
        if (ev) parts.push(`## События (Horae)\n${cut(ev, 6000)}`);
    } catch { /* */ }
    try {
        const wi = await import('/scripts/world-info.js');
        const names = [...(wi.world_names || [])];
        const bits = [];
        let len = 0;
        for (const b of names) {
            let data = null;
            try { data = await (ctx().loadWorldInfo ? ctx().loadWorldInfo(b) : wi.loadWorldInfo(b)); } catch { /* */ }
            // только то, что видно из этой эпохи (ядро «Священный таймлайн»): книги чужих эпох и будущее по дате — мимо
            let list = Object.values(data?.entries || {});
            try { if (typeof window.SacredTimeline?.visible === 'function') list = await window.SacredTimeline.visible(list, b); } catch { /* без ядра — всё */ }
            for (const e of list) {
                if (!e || e.disable || !str(e.content) || !LORE_RE.test(`${e.comment} ${e.content}`)) continue;
                const piece = `### ${b}: ${str(e.comment)}\n${cut(str(e.content), 1500)}`;
                if (len + piece.length > 12000) break;
                bits.push(piece); len += piece.length;
            }
            if (len > 12000) break;
        }
        if (bits.length) parts.push(`## Лор по теме\n${bits.join('\n\n')}`);
    } catch { /* */ }
    const c = chat();
    const posts = [];
    let pl = 0;
    for (let i = c.length - 1; i >= 0 && pl < 36000; i--) {
        const m = c[i];
        if (!m || m.extra?.type === 'comment') continue;
        const t = `[#${i}] ${m.name}: ${mid(plain(m.mes), posts.length < 2 ? 14000 : 3000)}`;
        posts.unshift(t); pl += t.length;
    }
    if (posts.length) parts.push(`## Последние посты\n${posts.join('\n\n')}`);
    return parts.join('\n\n');
}

// ───────────── заделы автора: её сюрпризы не трогать (как в Доме) ─────────────

let planMemo = { at: 0, v: { titles: [], re: null } };
/** Записи лорбуков «Задел: …» — их ключи (видеоигры и т.п.) не пускают идеи инсайтов и сплава. */
export async function planKeys() {
    if (Date.now() - planMemo.at < 60000) return planMemo.v;
    const titles = [], keys = [];
    try {
        const wi = await import('/scripts/world-info.js');
        for (const b of [...(wi.world_names || [])]) {
            let data = null;
            try { data = await (ctx().loadWorldInfo ? ctx().loadWorldInfo(b) : wi.loadWorldInfo(b)); } catch { continue; }
            let list = Object.values(data?.entries || {});
            try { if (typeof window.SacredTimeline?.visible === 'function') list = await window.SacredTimeline.visible(list, b); } catch { /* без ядра — всё */ }
            for (const e of list) {
                if (!e || e.disable || !/задел/i.test(String(e.comment || ''))) continue;
                titles.push(cut(str(e.comment), 80));
                for (const k of arr(e.key)) { const q = str(k).replace(/[.*+?^${}()|[\]\\]/g, '\\$&'); if (q.length >= 3) keys.push(q); }
            }
        }
    } catch { /* без лорбуков */ }
    planMemo = { at: Date.now(), v: { titles: titles.slice(0, 12), re: keys.length ? new RegExp(keys.join('|'), 'i') : null } };
    return planMemo.v;
}
export function _setPlanKeys(v) { planMemo = { at: Date.now(), v: { titles: v?.titles || [], re: v?.re || null } }; }
const planHit = (pk, ...t) => !!pk?.re && pk.re.test(t.filter(Boolean).join(' '));

/** Кубик инсайтов: d20 → жанр → короткий брейншторм умной модели. p — проект (инсайт к нему), x — вещь/техника/костюм. */
export function insightAsk(g) {
    const e = era();
    if (e.id === 'ssr' && g.ask40) return g.ask40;
    if (e.id === 'aim' && g.aim) return g.aim;
    return g.ask;
}
export async function insights(roll, { p = null, x = null, ask = '' } = {}) {
    const g = D.insightOf(roll);
    const pk = await planKeys();
    const ps = projectsNow().filter(q => !q.dead).slice(0, 16).map(q => `${q.name} (${D.STAGES[projStage(q)]}, ${D.fieldName(q.field)})`);
    const mats = M().materials.slice(0, 10).map(m => `${m.name} ×${m.qty}`);
    const gear = [...M().items.filter(it => it.kind !== 'ammo').slice(0, 12).map(it => `${it.name}${it.mods?.length ? ` [${it.mods.slice(0, 2).join(', ')}]` : ''}`), ...M().vehicles.slice(0, 4).map(v => v.name), ...M().suits.slice(0, 4).map(s => s.name)];
    const focus = p ? `Инсайт к проекту «${p.name}» (${D.fieldName(p.field)}, ${D.STAGES[projStage(p)]}): ${p.note || '—'}${blockedBy(p).length ? `; ждёт: ${blockedBy(p).map(q => q.name).join(', ')}` : ''}.` : x ? `Инсайт к «${x.name}»: что с ним можно сделать в лабе — апгрейд, мод, неожиданное применение, с чем его сплавить.` : '';
    const sys = `Ты — внутренний голос Хеди Барлоу в лаборатории: гениальный инженер, мутант с трансмутацией энергии${era().id === 'aim' ? ', дочь Тони Старка, директор А.И.М.' : ''}. Брейншторм: 4 идеи. Каждая — не «улучшить X», а конкретная вещь с фишкой: что делает, на какой неочевидной хитрости стоит, как это выглядит в сцене и чем за неё платишь (предел, риск, побочка). Опирайся на то, что у неё реально есть: называй её проекты, материалы и железо. Одна из четырёх — неожиданная: такая, чтобы она засмеялась или сказала «хм». Жанр броска — «${g.name}»: ${insightAsk(g)}. ${STYLE} Без лекций и воды, можно смешно.${pk.titles.length ? ` Заделы автора — НЕ трогать даже намёком: ${pk.titles.join('; ')}.` : ''}
Ответ — только JSON: {"ideas":[{"title":"до 6 слов","text":"что делает и в чём фишка — 1–2 предложения","scene":"как это выглядит в сцене — одна фраза","cost":"чем платишь — коротко","base":"на чём стоит: её проект или вещь, или пусто","field":"energy|bio|tech|weapon|cyber|chem|space|other","out":"gadget|weapon|ammo|mod|armor|suit|vehicle|med|soft|other"}]}`;
    const usr = `${ERA_LINE()}\n${focus}\nПроекты: ${ps.join('; ') || 'нет'}.\nМатериалы: ${mats.join(', ') || 'нет'}.\nЖелезо: ${gear.join(', ') || 'нет'}.${ask ? `\nОна думает о: ${ask}` : ''}`;
    const j = await askJson(sys, usr, 2200, 'инсайт', (y) => Array.isArray(y?.ideas) && y.ideas.length);
    const ideas = arr(j.ideas).filter(y => (str(y?.title) || str(y?.text)) && !planHit(pk, y.title, y.text, y.scene, y.base)).slice(0, 5)
        .map(y => ({ id: uid(), title: cut(str(y.title), 60), text: cut(str(y.text), 300), scene: cut(str(y.scene), 200), cost: cut(str(y.cost), 140), base: cut(str(y.base), 80), field: str(y.field), out: str(y.out) }));
    const m = M();
    m.insights.unshift({ id: uid(), at: clock().date || storyDay(), roll, kind: g.id, for: p?.name || x?.name || '', ideas });
    m.insights = m.insights.slice(0, 30);
    touch();
    return { g, ideas };
}

// ───────────── сплав: две-три идеи в одну крутую вещь (0.4) ─────────────
// Части — проекты, идеи из инсайтов, вещи, техника, костюмы. d20 + поправки → исход; умная модель сводит части
// в одно изобретение под этот исход. Прорыв и успех — сразу прототип; провал — урок; бабах — авария в лабе.

const FIELD_OF_T = { gun: 'weapon', blade: 'weapon', gadget: 'tech', armor: 'tech', veh: 'space', suit: 'tech' };
/** Ссылка на часть → {kind, id, set, name, text, field, ready, raw}. */
// ───────────── черновик сплава (0.4.3): живёт в чате ─────────────
// Части, кто помогает, «чего хочет» и отложенное (её сплавы, сдвинутые рецептом). Раньше черновик жил только на экране:
// перезагрузка, обновление и тап по рецепту его теряли. src — рецепт, которым заполнено (сброс — как только правит сама).
const FUSE_KINDS = ['proj', 'idea', 'item', 'veh', 'suit'];
const fuseRefs = (l) => arr(l).filter(q => q && FUSE_KINDS.includes(str(q.kind)) && str(q.id)).slice(0, 3).map(q => ({ kind: str(q.kind), id: str(q.id), set: str(q.set) }));
const fuseSnap = (d) => ({ parts: fuseRefs(d?.parts), ask: cut(str(d?.ask), 1200) });
export function fuseDraft() {
    const d = M().fuseDraft || {};
    return { ...fuseSnap(d), helpers: arr(d.helpers).map(str).filter(Boolean).slice(0, 8), src: str(d.src), mine: arr(d.mine).map(fuseSnap).filter(x => x.parts.length || x.ask.trim()).slice(-5) };
}
export function setFuseDraft(f) {
    if (!hasChat()) return;
    M().fuseDraft = { ...fuseSnap(f), helpers: arr(f?.helpers).map(str).filter(Boolean).slice(0, 8), src: str(f?.src), mine: arr(f?.mine).map(fuseSnap).filter(x => x.parts.length || x.ask.trim()).slice(-5) };
    save();
}
/** Её собственный черновик (не заполненный рецептом и не пустой) — его рецепт не затирает, а откладывает. */
export const fuseOwn = (f) => !str(f?.src) && (arr(f?.parts).length > 0 || !!str(f?.ask).trim());

// ───────────── рецепты сплавов (0.4.2) ─────────────

/** Часть рецепта → ссылка сплава: «suit:ключ» — костюм, «veh:ключ» — техника, голый ключ — вещь с этим ключом, а нет — проект. */
export function recipeRef(spec) {
    const m = M();
    const s = str(spec);
    const i = s.indexOf(':');
    const k = i > 0 ? s.slice(0, i) : '', key = i > 0 ? s.slice(i + 1) : s;
    if (k === 'suit') { const x = m.suits.find(q => q.key === key); return x ? { kind: 'suit', id: x.id } : null; }
    if (k === 'veh') { const x = m.vehicles.find(q => q.key === key); return x ? { kind: 'veh', id: x.id } : null; }
    const it = m.items.find(q => q.key === key);
    if (it) return { kind: 'item', id: it.id };
    const p = projectsNow().find(q => q.key === key && !q.dead);
    return p ? { kind: 'proj', id: p.id } : null;
}
const refKey = (q) => `${q?.kind}:${q?.id}`;
/** Рецепты, которые уже можно сплавить: дата дошла до ty, все части на месте. done — по нему уже сплавляли. */
export function recipesNow() {
    const ty = hedyYear() + 0.001;
    const out = [];
    for (const r of D.RECIPES) {
        if (num(r.ty, 0) > ty) continue;
        const refs = r.parts.map(recipeRef);
        const parts = refs.map(q => (q ? fusePart(q) : null));
        if (!parts.every(Boolean)) continue;
        out.push({ ...r, refs, names: parts.map(q => q.name), done: M().projects.some(p => p.recipe === r.key) });
    }
    return out;
}
/** Части в сплаве ровно как в рецепте (порядок неважен) → рецепт. */
export function recipeOf(refs) {
    const want = new Set(arr(refs).map(refKey));
    return recipesNow().find(r => r.refs.length === want.size && r.refs.every(q => want.has(refKey(q)))) || null;
}

export function fusePart(ref) {
    if (!ref) return null;
    if (ref.kind === 'proj') { const p = projById(ref.id); return p && !p.dead ? { kind: 'proj', id: p.id, name: p.name, text: p.spec || p.note || '', field: p.field, ready: projStage(p) >= D.STAGES.length - 1, raw: projStage(p) === 0 } : null; }
    if (ref.kind === 'idea') { const set = M().insights.find(q => q.id === ref.set); const y = set?.ideas.find(q => q.id === ref.id); return y ? { kind: 'idea', id: y.id, set: set.id, name: y.title || cut(y.text, 40), text: y.text, field: D.FIELDS.some(f => f[0] === y.field) ? y.field : 'other', ready: false, raw: true } : null; }
    const x = targetById(ref.id);
    if (!x) return null;
    const t = upType(x);
    return { kind: vehById(x.id) ? 'veh' : suitById(x.id) ? 'suit' : 'item', id: x.id, name: x.name, text: x.desc || x.look || x.note || x.gadget?.does || '', field: FIELD_OF_T[t] || 'other', ready: true, raw: false };
}
export function fuseMods(parts, helpers = []) {
    const out = [];
    const add = (key, label, v, on = true) => out.push({ key, label, v, on });
    const g = D.LAB_GEAR[era().id] ?? 0;
    if (g) add('gear', g > 0 ? 'оборудование базы' : 'лаба на коленке', g);
    if (parts.length && parts.every(q => q.ready)) add('ready', 'всё уже работает', 2);
    else if (parts.some(q => q.raw)) add('raw', 'сырьё: голая идея', -1);
    const fields = new Set(parts.map(q => q.field || 'other'));
    if (parts.length >= 2 && fields.size === 1) add('same', 'одна область', 1);
    if (fields.size >= 3) add('wide', 'три области сразу', -1);
    if (parts.length >= 3) add('three', 'три в одно — сложнее', -1);
    for (const h of helpers) { const f = D.FUSE_HELP.find(q => q.re.test(h)); if (f && !out.some(o => o.label === f.label)) add(f.risky ? 'oberin' : 'help', f.label, f.v); }
    const k = clock();
    if (k.hour != null && k.hour >= 1 && k.hour < 6) add('night', 'глубокая ночь, недосып', -2);
    try { const st = A?.senses?.stones?.(); if (st && num(st.lvl) >= 2) add('stones', 'Камни неспокойны', -2); } catch { /* */ }
    const risky = parts.some(q => D.RISKY.includes(q.field));
    if (pregnant()) add('preg', risky ? 'беременность: Амара против' : 'осторожность (беременность)', risky ? -2 : -1);
    add('focus', 'полная сосредоточенность', 2, false);
    add('rush', 'спешка', -2, false);
    return out;
}
export function rollFuse(parts, mods, o = {}) {
    const e = era();
    const roll = o.roll ?? d20();
    const on = mods.filter(x => x.on);
    const modSum = Math.max(-MOD_CAP, Math.min(MOD_CAP, on.reduce((a, x) => a + x.v, 0)));
    const sum = roll + modSum;
    const risky = parts.some(q => D.RISKY.includes(q.field)) || on.some(x => x.key === 'oberin');
    let out = D.OUTCOMES.find(r => sum >= r.min) || D.OUTCOMES[D.OUTCOMES.length - 1];
    if (roll === 20) out = D.OUTCOMES[0];
    if (roll === 1) out = risky ? D.OUTCOMES[D.OUTCOMES.length - 1] : D.OUTCOMES.find(r => r.id === 'fail');
    if (out.id === 'boom' && !risky) out = D.OUTCOMES.find(r => r.id === 'fail');
    if (on.some(x => x.key === 'oberin') && roll <= 4 && out.id !== 'boom') out = D.OUTCOMES[D.OUTCOMES.length - 1];
    const fl = (e.id === 'ssr' && D.FLAVOR_40S[out.id]) || D.FLAVOR[out.id] || [''];
    return { parts: parts.map(q => ({ ...q })), roll, mods: on.map(x => ({ label: x.label, v: x.v })), modSum, sum, out: out.id, name: out.name, flavor: rnd(fl) };
}
const KIND_RU = { proj: 'проект', idea: 'идея', item: 'вещь', veh: 'техника', suit: 'костюм' };
const andList = (l) => (l.length > 1 ? `${l.slice(0, -1).join(', ')} и ${l[l.length - 1]}` : l[0] || '');
const dot = (t) => { t = str(t); return t && !/[.!?…»]$/.test(t) ? `${t}.` : t; };
/** Сплав по броску: новый проект (или урок, или авария). */
export async function fuse(r, { ask = '', helpers = [], scene = false, recipe = '' } = {}) {
    const parts = r.parts;
    const rc = recipe ? D.RECIPES.find(x => x.key === recipe) || null : null;
    const pk = await planKeys();
    const counts = {};
    for (const q of parts) counts[q.field || 'other'] = (counts[q.field || 'other'] || 0) + 1;
    const field = Object.entries(counts).sort((a, b) => b[1] - a[1])[0]?.[0] || 'other';
    const names = parts.map(q => q.name);
    let j = null;
    if (r.out !== 'boom') {
        const sys = `Ты — Хеди Барлоу в лаборатории: гениальный инженер, мутант с трансмутацией энергии${era().id === 'aim' ? ', дочь Тони Старка, директор А.И.М.' : ''}. Сплав: из частей ниже собери ОДНО новое изобретение — не «два в одном», а одну вещь с новой сутью, которой не было ни у одной части. Исход кубика — «${r.name}»: ${D.FUSE_ASK[r.out] || D.FUSE_ASK.win}. ${STYLE} Коротко и конкретно, можно смешно.${pk.titles.length ? ` Заделы автора — НЕ трогать даже намёком: ${pk.titles.join('; ')}.` : ''}
Ответ — только JSON: {"name":"до 5 слов","note":"2–3 предложения: что это и как работает","spec":"что делает готовое — ровно, с пределом","field":"energy|bio|tech|weapon|cyber|chem|space|other","out":"gadget|weapon|ammo|mod|armor|suit|vehicle|med|soft|other","quirk":"","scene":"одна фраза — как это выглядит в сцене"}`;
        const usr = `${ERA_LINE()}\nЧасти:\n${parts.map((q, i) => `${i + 1}. ${q.name} (${KIND_RU[q.kind] || q.kind}, ${D.fieldName(q.field)}${q.ready ? ', уже работает' : ''}): ${cut(q.text, 320) || '—'}`).join('\n')}${helpers.length ? `\nПомогают: ${helpers.join(', ')}` : ''}${ask ? `\nОна хочет: ${ask}` : ''}`;
        try { j = await askJson(sys, usr, 1600, 'сплав', (y) => y && str(y.name)); } catch (e) { console.warn('[Ангар] сплав', e); j = null; }
        if (j && planHit(pk, j.name, j.note, j.spec, j.quirk, j.scene)) j = null;
    }
    const fall = { name: names.join(' × '), note: rc && r.out !== 'fail' ? rc.ask.replace(/^Назови «[^»]+»\.\s*/, '') : `Сплав: ${names.join(' + ')}.`, spec: '', field, out: 'gadget', quirk: r.out === 'odd' ? rnd(D.QUIRKS.gadget) : '', scene: '' };
    const res = { ...fall, ...Object.fromEntries(Object.entries(j || {}).filter(([, v]) => str(v))) };
    const logLine = `Сплав (d20 ${r.roll} → ${r.sum}, ${r.name.toLowerCase()}): ${names.join(' + ')}`;
    const m = M();
    const markIdeas = () => { for (const q of parts) if (q.kind === 'idea') { const y = m.insights.find(z => z.id === q.set)?.ideas.find(z => z.id === q.id); if (y) y.used = true; } };
    if (r.out === 'fail') {
        const lesson = { id: uid(), title: cut(str(res.name) || 'Урок', 60), text: cut(str(res.note), 300), field: res.field, out: res.out };
        m.insights.unshift({ id: uid(), at: clock().date || storyDay(), roll: r.roll, kind: 'fuse', for: names.join(' + '), ideas: [lesson] });
        m.insights = m.insights.slice(0, 30);
        logFeed(`${logLine} — не срослось`, 'lab');
        touch();
        return { lesson };
    }
    if (r.out === 'boom') {
        const hurt = [];
        for (const q of parts) {
            if (q.kind === 'proj') { const p = projById(q.id); if (p && projStage(p) < D.STAGES.length - 1) { bumpProject(p, -10, 'авария при сплаве'); hurt.push(p.name); } }
            else if (q.kind === 'item') { const s = dyn(q.id); if (s) { setDyn(q.id, { cond: Math.max(0, num(s.cond, 100) - 20) }); hurt.push(q.name); } }
        }
        const text = rnd((era().id === 'ssr' && D.FLAVOR_40S.boom) || D.FLAVOR.boom);
        logFeed(`${logLine} — бабах: ${text}`, 'lab');
        if (scene) arm('lab', `[Лаборатория: попытка сплавить ${andList(names)} кончается так — бабах: ${text}. Покажи это действиями, звуком и реакцией людей. Исход решён кубиком; цифр и кубиков не называй.]`, { key: 'fuse' });
        touch();
        return { boom: text, hurt };
    }
    const ready = parts.every(q => q.ready);
    const st = (D.FUSE_STAGE[r.out] || [1, 1])[ready ? 0 : 1];
    const out = D.OUT_TYPES.some(o => o[0] === res.out) ? res.out : 'gadget';
    const p = addProject({ name: cut(rc?.name || str(res.name), 90), field: D.FIELDS.some(f => f[0] === res.field) ? res.field : field, out, note: [str(res.note), res.quirk ? `Странность: ${str(res.quirk)}` : ''].filter(Boolean).join(' '), spec: str(res.spec), team: helpers, ty: hedyYear(), stage: st }, { src: 'fusion' });
    p.fused = names;
    if (rc) p.recipe = rc.key;
    p.needs = parts.filter(q => q.kind === 'proj' && !q.ready).map(q => q.id);
    const mats = new Map();
    for (const q of parts) if (q.kind === 'proj') for (const x of arr(projById(q.id)?.mats)) mats.set(x.id, Math.max(mats.get(x.id) || 0, x.n));
    p.mats = [...mats.entries()].map(([id, n]) => ({ id, n }));
    if (res.scene) p.scene = cut(str(res.scene), 200);
    projLog(p, logLine, r.out, { roll: r.roll, sum: r.sum });
    markIdeas();
    logFeed(`${logLine} → «${p.name}» (${D.STAGES[st]})`, 'lab');
    if (scene) arm('lab', `[Лаборатория: Хеди сплавляет ${andList(names)} в одно — «${p.name}». Исход — ${r.name.toLowerCase()}: ${r.flavor}.${res.scene ? ` ${dot(res.scene)}` : ''} Покажи это действиями и реакцией людей. Исход решён кубиком; цифр и кубиков не называй.]`, { key: p.id });
    touch();
    return { p };
}

/** Заполнить вещь по названию: «Глок 19 с глушителем» → характеристика и описание. */
export async function describe(it) {
    const sys = `Ты — оружейник ролевой истории. По названию и тому, что уже заполнено, дай честную характеристику и описание живым языком. ${STYLE}\nОтвет — только JSON: ${ITEM_SCHEMA}`;
    const usr = `${ERA_LINE()}\nВещь: ${it.name}${it.model ? ` (${it.model})` : ''}, вид: ${D.kindName(it.kind)}${it.owner ? `, чья: ${it.owner}` : ''}.${it.desc ? `\nУже написано: ${it.desc}` : ''}`;
    const j = await askJson(sys, usr, 1600, 'описание вещи', (x) => x && str(x.name));
    const n = normItem({ ...j, kind: D.KINDS.some(k => k[0] === str(j.kind)) ? j.kind : it.kind });
    for (const k of ['model', 'desc', 'caliber', 'feed', 'ammo', 'price']) if (!str(it[k]) && n[k]) it[k] = n[k];
    if (!it.cap && n.cap) { it.cap = n.cap; setDyn(it.id, { inMag: n.cap, mags: Array.from({ length: Math.max(1, (n.base.mags || []).length) }, () => n.cap) }); }
    it.stats = { ...n.stats, ...it.stats };
    if (n.gadget && !it.gadget) it.gadget = n.gadget;
    if (n.armor && !it.armor) it.armor = n.armor;
    if (!it.mods.length && n.mods.length) it.mods = n.mods;
    touch();
    return it;
}

// ───────────── картинки (через Life → Гардероб) ─────────────

export async function draw(kind, x) {
    if (!A?.drawPicture) throw new Error('Рисую через Life → Гардероб, а их нет. Можно загрузить свою картинку.');
    const e = era();
    const old = e.id === 'ssr';
    let prompt = '', aspect = '4:3', who = null;
    if (kind === 'item') prompt = `${old ? '1940s ' : ''}Product photo of ${x.model || x.name} (${D.kindName(x.kind)}${x.caliber ? `, ${x.caliber}` : ''})${x.mods?.length ? ` with ${x.mods.join(', ')}` : ''}, lying on a dark worn workbench, moody single side light, shallow depth of field, realistic metal and wear, ${old ? 'black-and-white wartime photograph, film grain' : 'cinematic, 35mm film look'}, no people, no text.`;
    else if (kind === 'veh') { prompt = `${old ? '1940s ' : ''}${x.color || ''} ${x.model || x.name} (${D.vkindOf(x.kind)[1]}) parked ${x.base?.where ? `at ${x.base.where}` : 'in a dim industrial hangar'}, three-quarter view, realistic, cinematic light, ${old ? 'wartime photograph, film grain' : '35mm film look'}, no people, no text, no license plate text.`; aspect = '16:9'; }
    else if (kind === 'suit') { prompt = `Full-body character sheet of ${short(x.who)} wearing ${x.name}: ${x.look || x.note}. Standing pose, front view, plain dark studio background, soft light, detailed materials, no text.`; aspect = '3:4'; who = [x.who]; }
    else if (kind === 'proj') { prompt = old ? `1940s engineering drawing on yellowed drafting paper: ${x.name}. ${x.note || ''} Pencil and ink linework, exploded view, measurement lines, paper texture, no readable text.` : `Holographic blueprint of ${x.name}. ${cut(x.note || x.spec || '', 220)} Glowing amber and white wireframe schematic over a dark graphite lab table, exploded view, fine technical linework, no readable text, no people.`; aspect = '16:9'; }
    const url = await A.drawPicture(prompt, { aspect, max: 1400, prefix: `angar_${kind}`, who });
    x.img = url;
    touch();
    return url;
}

// ───────────── старт чата: лор и переезд лабы Арта ─────────────

/** Изобретения, техника и костюмы из лора — по её году жизни. Техника и костюмы — раз на чат. Изобретения — по ключу,
 *  каждое один раз: новые (0.4) досеваются и в старые чаты, будущее появляется, когда история до него дойдёт,
 *  а удалённое руками не возвращается. У части изобретений сразу есть вещь (часы, кольцо). */
export function seed() {
    const m = M();
    const ty = hedyYear() + 0.001;
    const y = storyYear();
    const e = era();
    let n = 0, changed = false;
    if (!Array.isArray(m.seedKeys)) {
        // чаты до 0.4: что первый засев уже предлагал, считаем предложенным
        m.seedKeys = m.seeded >= 1 ? [...new Set([...D.INVENTIONS.filter(inv => !inv.v && inv.ty <= ty).map(inv => inv.key), ...m.projects.map(p => p.key).filter(Boolean)])] : [];
        changed = true;
    }
    for (const inv of D.INVENTIONS) {
        if (inv.ty > ty || m.seedKeys.includes(inv.key)) continue;
        m.seedKeys.push(inv.key);
        changed = true;
        if (m.projects.some(p => p.key === inv.key)) continue;
        const p = normProject({ ...inv, stage: inv.stage ?? 4 }, { src: inv.idea ? 'idea' : 'lore' });
        p.key = inv.key;
        p.base.at = -1;
        if (inv.idea) p.idea = true;
        if (inv.item && !m.items.some(it => it.key === inv.key)) {
            const it = normItem(inv.item, { src: 'lab', from: 'лаба' });
            it.key = inv.key;
            it.base.at = -1;
            m.items.push(it);
            p.released.push(it.id);
        }
        m.projects.push(p);
        n++;
    }
    if (!(m.seeded >= 1)) {
        for (const v of D.SEED_VEHICLES) {
            if (v.from > y + 0.01 || (v.to != null && v.to + 1 <= y) || m.vehicles.some(x => x.key === v.key)) continue;
            const x = normVeh({ ...v, where: v.whereBy?.[e.id] || v.where }, { src: 'lore' });
            x.key = v.key; x.base.at = -1; x.desc = v.desc;
            m.vehicles.push(x);
            n++;
        }
        const mainOf = new Set(m.suits.filter(x => x.main).map(x => norm(x.who)));
        for (const s of D.SEED_SUITS) {
            if ((s.era && s.era !== e.id) || (s.notEra || []).includes(e.id)) continue;
            const yy = s.who === 'Хеди' ? hedyYear() : y;
            if (s.from > yy + 0.01 || (s.to != null && s.to + 1 <= yy) || m.suits.some(x => x.key === s.key)) continue;
            const x = normSuit({ ...s, main: !mainOf.has(norm(s.who)), where: s.whereBy?.[e.id] || s.where }, { src: 'lore' });
            mainOf.add(norm(s.who));
            x.base.at = -1;
            m.suits.push(x);
            n++;
        }
        changed = true;
    }
    if (m.seeded !== 2) { m.seeded = 2; changed = true; }
    if (n) logFeed(`Из лора: ${n} — изобретения, техника, костюмы`, 'sys');
    if (changed || n) touch();
    return n;
}
/** Лаба Арта переезжает сюда (раз на чат). Арт дальше открывает эту лабу и не ведёт свою. */
export function migrateArtur() {
    try {
        const md = ctx().chatMetadata;
        const ar = md?.artur;
        if (!ar || !Array.isArray(ar.projects) || ar.labMoved) return 0;
        let n = 0;
        for (const p of ar.projects) {
            if (!p || M().projects.some(x => x.artur === p.id || norm(x.name) === norm(p.name))) continue;
            const q = normProject({ name: p.name, field: p.field, note: p.note, team: p.team, bans: p.bans, img: p.img, stage: p.stage, pct: p.pct, artur: p.id }, { src: 'artur' });
            q.log = arr(p.log).slice(0, 40).map(l => ({ t: str(l.t), kind: str(l.kind) || 'note', at: str(l.at), mes: l.mes }));
            q.created = str(p.created);
            M().projects.unshift(q);
            n++;
        }
        ar.labMoved = true;
        touch();
        if (n) logFeed(`Из лабы Арта переехало проектов: ${n}`, 'lab');
        return n;
    } catch (e) { console.warn('[Ангар] переезд лабы Арта', e); return 0; }
}

// ───────────── сводки для Life ─────────────

/** Короткая строка «кто чем вооружён» для Сцены Life и трекера. */
export function armedSummary() {
    const out = [];
    for (const who of inScene()) {
        const list = carried(who).filter(it => D.isGun(it.kind) || ['knife', 'gadget', 'nonlethal', 'throw'].includes(it.kind));
        if (!list.length) continue;
        out.push({ who, list: list.slice(0, 5).map(it => ({ it, line: ammoLine(it), empty: empty(it), jam: dyn(it.id)?.state === 'jammed', hands: dyn(it.id)?.hands })) });
    }
    return out;
}

// ───────────── тренировочный зал (3 этаж дома): спарринг ─────────────
// Кубик d20 + поправки (навык из досье, суперсолдат, наработанные тренировки, беременность), потолок ±6 — как у лабы.
// Тренировки копятся по человеку и приёму; на 5, 10 и 20 навык сам уходит в досье квартирмейстера.

export const SPAR_DRILLS = [
    ['box', 'Бокс', /бокс|удар|рукопаш|кулак/i], ['knife', 'Ножевой бой', /нож|клин|лезви/i], ['grap', 'Рукопашный', /рукопаш|захват|борьб|самбо|дзюдо|бросок/i],
    ['dodge', 'Уклонение', /уклон|ловк|скорост|реакц/i], ['arm', 'Против бионики', /бионик|железн|вибраниев|рук[аи]/i],
];
export const SPAR_LVL = [['light', 'Лёгкая'], ['norm', 'Обычная'], ['hard', 'Жёсткая']];
const drillOf = (id) => SPAR_DRILLS.find(d => d[0] === id) || SPAR_DRILLS[0];
export function trainOf(who) { const m = M(); if (!m.train || typeof m.train !== 'object') m.train = {}; const k = norm(canon(who)); return (m.train[k] ||= {}); }
export function sparMods(who, drill) {
    const [, , re] = drillOf(drill);
    const why = [];
    let mod = 0;
    const d = dossierOf(who);
    if (d?.skills?.some(x => re.test(x))) { mod += 3; why.push('навык из досье'); }
    if (/баки|bucky|барнс/i.test(who)) { mod += 3; why.push('суперсолдат'); }
    const n = trainOf(who)[drill] || 0;
    const t = Math.min(4, Math.floor(n / 5));
    if (t) { mod += t; why.push(`тренировки ×${n}`); }
    if (same(who, userName()) && pregnant()) { mod -= 2; why.push('беременность'); }
    return { mod: Math.max(-6, Math.min(6, mod)), why };
}
const SPAR_FLAV = [
    [0, 'Ничья: оба на матах, дышат как после марафона и смеются.'],
    [1, 'На волосок — победа скорее на упрямстве, чем на технике.'],
    [4, 'Уверенно: один раз открылся — и всё.'],
    [8, 'Чисто: проигравший даже не понял, откуда прилетело.'],
];
/** Раунд спарринга. a — тренер, b — ученик. При беременности — только лёгкий и без бросков. */
export function sparRound(a, b, drill = 'box', lvl = 'norm') {
    const preg = pregnant() && [a, b].some(n => same(n, userName()));
    let note = '';
    if (preg && (lvl !== 'light' || drill === 'grap')) { lvl = 'light'; if (drill === 'grap') drill = 'dodge'; note = 'беременность: только лёгкая, без бросков и ударов в корпус'; }
    const ma = sparMods(a, drill), mb = sparMods(b, drill);
    const ra = d20(), rb = d20();
    const sa = ra + ma.mod, sb = rb + mb.mod;
    const win = sa === sb ? '' : sa > sb ? a : b;
    const margin = Math.abs(sa - sb);
    let flav = SPAR_FLAV[0][1];
    for (const [k, t] of SPAR_FLAV) if (margin >= k) flav = t;
    const bruiseP = preg ? 0 : lvl === 'hard' ? 0.5 : lvl === 'norm' ? 0.2 : 0.04;
    const bruise = Math.random() < bruiseP ? (win ? (same(win, a) ? b : a) : b) : '';
    const grew = [];
    for (const w of [a, b]) {
        const t = trainOf(w);
        t[drill] = (t[drill] || 0) + 1;
        if ([5, 10, 20].includes(t[drill])) {
            const other = same(w, a) ? b : a;
            const label = `${drillOf(drill)[1].toLowerCase()} — ${t[drill]} тренировок${same(w, b) ? ` у ${short(other)}` : ''}`;
            const cur = dossierOf(w) || {};
            const skills = [...arr(cur.skills).filter(x => !norm(x).startsWith(norm(drillOf(drill)[1]))), label].slice(-7);
            setDossier(w, { ...cur, skills });
            grew.push(`${short(w)}: ${label}`);
        }
    }
    const r = { id: uid(), at: clock().date || storyDay(), a, b, drill, lvl, ra, rb, ma: ma.mod, mb: mb.mod, wa: ma.why, wb: mb.why, sa, sb, win, bruise, flav, note, grew };
    const m = M();
    m.spar = [r, ...arr(m.spar)].slice(0, 30);
    touch();
    return r;
}
export function sparScene(r) {
    const [, dn] = drillOf(r.drill);
    const lv = SPAR_LVL.find(x => x[0] === r.lvl)?.[1].toLowerCase() || '';
    arm('spar', `[Тренировочный зал (3 этаж): спарринг ${short(r.a)} × ${short(r.b)} — ${dn.toLowerCase()}, ${lv}. Исход решён кубиком: ${r.win ? `сильнее ${short(r.win)}` : 'ничья'} — ${r.flav}${r.bruise ? ` ${short(r.bruise)} заработал(а) синяк.` : ''}${r.note ? ` (${r.note})` : ''} Покажи это действиями, дыханием, подколками; цифр и кубиков не называй.]`, { key: 'spar' });
}

