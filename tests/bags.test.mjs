// 0.6 — сумки (собрать, место, что забыли, «Выхожу», скины Гардероба), «Выпустить — кому», костюм ↔ образ «Миссия»,
// инвентарь для Life.
import assert from 'node:assert/strict';

const ctx = { chat: [], chatMetadata: {}, extensionSettings: {}, name1: 'Хеди', saveMetadataDebounced() {}, saveSettingsDebounced() {} };
globalThis.SillyTavern = { getContext: () => ctx };
let time = '23:10', reply = null, asked = null, drawn = null;
const norm = (s) => String(s || '').toLowerCase().replace(/ё/g, 'е').trim();
const api = {
    worldState: () => ({ timestamp: { story_date: '28.12.2024', story_time: time }, scene: { location: 'Дом над лавкой Марко · Гостиная', characters_present: ['Баки'] } }),
    parseDate: (s) => { const m = String(s).match(/(\d{1,2})\.(\d{1,2})\.(\d{4})/); return m ? new Date(+m[3], +m[2] - 1, +m[1]) : null; },
    hash: (s) => { let h = 5381; for (let i = 0; i < s.length; i++) h = ((h << 5) + h + s.charCodeAt(i)) | 0; return (h >>> 0).toString(36); },
    canonName: (n) => String(n || '').trim(), sameName: (a, b) => norm(a) === norm(b), shortName: (n) => String(n).split(' ')[0],
    groupMembers: () => ['Баки', 'Тони'], updatePrompt() {}, settings: () => ctx.extensionSettings.life ||= {}, saveSettings() {},
    askDeepJson: async (msgs) => { asked = msgs; return JSON.parse(JSON.stringify(reply)); },
    askJson: async (msgs) => { asked = msgs; return JSON.parse(JSON.stringify(reply)); },
    drawPicture: async (prompt) => { drawn = prompt; return '/user/images/life/angar_bag_1.jpg'; },
};
const C = await import('../core.js');
const D = await import('../data.js');
C.setApi(api);
const post = (name, mes, user = false) => { ctx.chat.push({ name, mes, is_user: user, swipe_id: 0, swipes: [mes] }); return ctx.chat.length - 1; };
const chron = (i, ang) => C.afterPost(i, { ang }, ctx.chat[i]);
post('Хеди', 'Утро.', true);
C.seed();

// 1. сумки по умолчанию: у Хеди сумка, рюкзак, клатч; у Баки сумка и рюкзак — раз на чат
assert.equal(C.seedBags(), 5);
const hb = C.bagsOf('Хеди'), bb = C.bagsOf('Баки');
assert.deepEqual(hb.map(b => b.bag.type).sort(), ['backpack', 'bag', 'clutch']);
assert.deepEqual(bb.map(b => b.bag.type).sort(), ['backpack', 'bag']);
assert.ok(hb.every(b => C.dyn(b.id).where === 'дома' && b.kind === 'gear'), 'лежат дома, вид — снаряжение');
assert.equal(C.seedBags(), 0, 'повторно не сеет');
C.delItem(bb.find(b => b.bag.type === 'bag').id);
assert.equal(C.seedBags(), 0);
assert.equal(C.bagsOf('Баки').length, 1, 'удалённая не вернулась');
const clutch = hb.find(b => b.bag.type === 'clutch');
const pack = hb.find(b => b.bag.type === 'backpack');
assert.equal(C.bagCap(clutch), 3); assert.equal(C.bagCap(pack), 20);

// 2. положить: пистолет в клатч влезает, автомат — нет; место считается
const glock = C.addItem({ name: 'Glock 43', kind: 'pistol', caliber: '9×19', cap: 6, owner: 'Хеди', mags: 0, where: 'дома' });
const rifle = C.addItem({ name: 'HK416', kind: 'rifle', caliber: '5.56', cap: 30, owner: 'Хеди', where: 'дома' });
const box = C.addItem({ name: '9×19, коробка', kind: 'ammo', caliber: '9×19', qty: 50, owner: 'Хеди', where: 'дома' });
assert.ok(C.packIn(glock.id, clutch.id).ok);
assert.equal(C.bagUsed(clutch), 2);
const no = C.packIn(rifle.id, clutch.id);
assert.ok(!no.ok && no.need === 10 && no.free === 1, `автомат не влез: нужно ${no.need}, свободно ${no.free}`);
assert.ok(!C.packIn(pack.id, clutch.id).ok, 'сумку в сумку — нет');
assert.equal(C.dyn(glock.id).in, clutch.id); assert.equal(C.dyn(glock.id).slot, 'bag');

// 3. сумка дома — и всё в ней дома; «Выхожу» — при себе; модель знает, что в клатче и не под рукой
assert.ok(!C.carried('Хеди').some(it => it.id === glock.id), 'клатч дома — пистолет не при себе');
assert.equal(C.dyn(glock.id).where, 'дома');
C.bagTake(clutch.id);
assert.ok(C.bagWith(clutch));
const on = C.carried('Хеди').map(it => it.id);
assert.ok(on.includes(clutch.id) && on.includes(glock.id), 'клатч и пистолет при себе');
assert.equal(C.dyn(clutch.id).slot, 'hand_l');
const note = C.promptNote('normal');
assert.match(note, /Клатч — в руке, внутри 1/);
assert.match(note, /Glock 43 \(9×19\) — 6\/6, в клатче «Клатч» — не под рукой/);
assert.ok(C.M().shots.some(s => s.kind === 'pack' && /берёт с собой «Клатч» — внутри: Glock 43/.test(s.text)), 'сборы — в следующий пост');
// Летописец: достала пистолет — он уже не в сумке
const i1 = post('Хеди', 'Она вытащила пистолет из клатча.', true);
chron(i1, { draw: [glock.id] });
assert.equal(C.dyn(glock.id).in, '', 'в руках — уже не в клатче');
assert.equal(C.bagItems(clutch).length, 0);
C.setDyn(glock.id, { hands: false });
assert.ok(C.packIn(glock.id, clutch.id).ok, 'убрала обратно');
// домой — и всё в ней домой
C.bagHome(clutch.id);
assert.ok(!C.bagWith(clutch) && C.dyn(glock.id).where === 'дома');
C.unpack(glock.id);
assert.equal(C.dyn(glock.id).in, ''); assert.equal(C.dyn(glock.id).where, 'дома', 'вынутое — там, где была сумка');

// 4. что забыли — по правилам
C.packIn(glock.id, pack.id);
pack.bag.scen = 'mission';
let f = C.forgotRules(pack);
assert.ok(f.some(x => /Патроны к «Glock 43»/.test(x.t) && x.add === box.id), 'ствол без запасных — патроны, и коробка в Оружейной');
assert.ok(f.some(x => /Аптечка/.test(x.t)), 'на задание — аптечка');
assert.ok(!f.some(x => x.t === 'Связь'), 'связь не просит: горошина в часах «Картье» при ней');
assert.ok(f.some(x => x.t === 'Фонарь'), '23:10 — фонарь');
C.packIn(box.id, pack.id);
f = C.forgotRules(pack);
assert.ok(!f.some(x => /Патроны/.test(x.t)), 'коробка в рюкзаке — про патроны молчит');
assert.ok(C.forgotRules(pack, 'cover').some(x => /Документы легенды/.test(x.t)), 'под прикрытием — документы');
assert.ok(!C.forgotRules(pack, 'daily').some(x => /Аптечка|Связь/.test(x.t)), 'в обычный день не зудит');
time = '14:00';
assert.ok(!C.forgotRules(pack).some(x => x.t === 'Фонарь'), 'днём фонарь не нужен');

// 5. что забыли — умной моделью: id только из того, что у неё есть
const leg = C.addItem({ name: 'Паспорт Элены Каррера', kind: 'legend', owner: 'Хеди', where: 'дома' });
reply = { forgot: [{ t: 'Документы легенды', why: 'проверка на входе', id: leg.id }, { t: 'Перчатки', why: 'отпечатки', id: 'нет-такого' }] };
const ai = await C.forgotAsk(pack, 'cover');
assert.equal(ai.length, 2);
assert.equal(ai[0].add, leg.id); assert.equal(ai[1].add, '', 'чужой id не проходит');
assert.equal(pack.bag.ai.scen, 'cover');
assert.match(asked[1].content, /Куда: Под прикрытием/);
assert.match(asked[1].content, new RegExp(`${leg.id} — Паспорт Элены Каррера`));

// 6. раскладка по сцене
await C.drawLay(pack, 'mission');
assert.equal(pack.bag.lay, '/user/images/life/angar_bag_1.jpg'); assert.equal(pack.bag.layScen, 'mission');
assert.match(drawn, /Knolling flat lay/); assert.match(drawn, /Glock 43/); assert.match(drawn, /covert field mission/);

// 7. скины из Гардероба: картинка и вид; «Выхожу» надевает скин там, «домой» — снимает
const worn = [];
let missionWorn = false;
const missions = {};
globalThis.Wardrobe = {
    item: (id) => (id === 'w1' ? { id: 'w1', name: 'чёрный кожаный рюкзак', img: '/user/images/wardrobe/w1.jpg', owner: 'Хеди' } : null),
    wearItem: (who, id, onn) => { worn.push([who, id, onn]); return true; },
    upsertMission: (o) => { missions[o.key] = o; return { setId: 'set1', itemId: 'wi1', created: true }; },
    missionOf: (key) => (missions[key] ? { setId: 'set1', worn: missionWorn, img: '/user/images/wardrobe/set1.jpg' } : null),
    wearMission: (key, onn) => { missionWorn = !!onn; return true; },
};
C.setSkin(pack.id, 'w1');
assert.equal(pack.bag.skin, 'w1'); assert.equal(pack.img, '/user/images/wardrobe/w1.jpg'); assert.equal(pack.model, 'чёрный кожаный рюкзак');
C.bagTake(pack.id);
assert.deepEqual(worn.pop(), ['Хеди', 'w1', true]);
assert.equal(C.dyn(pack.id).slot, 'back');
C.bagHome(pack.id);
assert.deepEqual(worn.pop(), ['Хеди', 'w1', false]);

// 8. «Выпустить — кому»: «… для Баки» → Баки, тактический, броня 4; образ «Миссия» в Гардеробе
assert.equal(C.ownerFromName('Тактический костюм с повышенной системой брони для Баки'), 'Баки');
assert.equal(C.ownerFromName('Тактический костюм для Хеди'), 'Хеди');
assert.equal(C.ownerFromName('Подошвы «Кошка»'), '');
assert.equal(C.suitKindOf('Тактический костюм с повышенной системой брони для Баки'), 'tactical');
const p = C.addProject({ name: 'Тактический костюм с повышенной системой брони для Баки', field: 'tech', out: 'suit', stage: 4, note: 'поглощение удара, наниты' });
const suit = C.release(p);
assert.equal(suit.who, 'Баки', 'по названию — Баки'); assert.equal(suit.kind, 'tactical'); assert.equal(suit.armor, 4);
assert.ok(p.released.includes(suit.id));
const gp = C.addProject({ name: 'Глушилка', field: 'cyber', out: 'gadget', stage: 4 });
assert.equal(C.release(gp, '', { who: 'Тони' }).owner, 'Тони', 'выбранный руками');
reply = { prompt: 'full-body matte black tactical suit with segmented ballistic plates' };
const r = await C.toWardrobe(suit);
assert.equal(r.setId, 'set1');
const m = missions[`angar:${suit.id}`];
assert.equal(m.owner, 'Баки'); assert.equal(m.name, suit.name); assert.match(m.prompt, /matte black tactical/);
assert.match(m.desc, /поглощение удара/);
assert.deepEqual(suit.wd, { set: 'set1', worn: false });
// «Надеть» в Гардеробе — подхватывается; снять в Ангаре — снимается и там
assert.equal(C.suitWorn(suit), false);
missionWorn = true;
assert.equal(C.suitWorn(suit), true, 'надели в Гардеробе — надет и тут');
assert.equal(C.sdyn(suit.id).worn, true);
C.setWorn(suit, false);
assert.equal(missionWorn, false, 'сняли в Ангаре — сняли и там');
assert.equal(C.suitWorn(suit), false);
// Летописец снял в Ангаре — Гардероб, где он ещё «надет», не возвращает его обратно (кто последний, тот прав)
C.setWorn(suit, true);
const i2 = post('Баки', 'Он стянул костюм.');
chron(i2, { suit: [{ id: suit.id, worn: false }] });
assert.equal(C.suitWorn(suit), false, 'по посту снят');
assert.match(C.promptNote('normal'), /Баки/);

// 9. инвентарь для Life
const inv = C.inventory('Хеди');
const it = (id) => inv.items.find(x => x.id === id);
assert.equal(it(pack.id).kind, 'bag'); assert.equal(it(pack.id).bag.n, 2); assert.equal(it(pack.id).on, false);
assert.equal(it(glock.id).inBag, 'Рюкзак'); assert.equal(it(glock.id).where, 'дома');
C.bagTake(pack.id);
const inv2 = C.inventory('Хеди');
assert.equal(inv2.items.find(x => x.id === glock.id).on, true);
assert.equal(inv2.items.find(x => x.id === glock.id).where, 'в рюкзаке «Рюкзак»');
assert.equal(inv2.items.find(x => x.id === pack.id).where, 'за спиной');
const ib = C.inventory('Баки');
const sx = ib.items.find(x => x.id === suit.id);
assert.equal(sx.kind, 'suit'); assert.equal(sx.img, '/user/images/wardrobe/set1.jpg', 'картинка образа — плитке Life');
assert.ok(ib.items.some(x => x.kind === 'bag'));
assert.ok(C.inventory('').items.length === 0);

console.log('ангар 0.6 · сумки, «кому», костюм ↔ Гардероб, инвентарь: все проверки прошли');
