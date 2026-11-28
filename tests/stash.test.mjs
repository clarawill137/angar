// 0.5 — тайники по дому: тайник в комнате Дома, вещи в нём, квартирмейстер «Тайники дома» (Баки и Хеди), строка модели.
import assert from 'node:assert/strict';

const ctx = { chat: [], chatMetadata: {}, extensionSettings: {}, name1: 'Хеди', saveMetadataDebounced() {}, saveSettingsDebounced() {} };
globalThis.SillyTavern = { getContext: () => ctx };
let loc = 'Дом над лавкой Марко · Гостиная';
let reply = null, asked = null;
const norm = (s) => String(s || '').toLowerCase().replace(/ё/g, 'е').trim();
const api = {
    worldState: () => ({ timestamp: { story_date: '21.11.2024', story_time: '23:10' }, scene: { location: loc, characters_present: ['Баки'] } }),
    parseDate: (s) => { const m = String(s).match(/(\d{1,2})\.(\d{1,2})\.(\d{4})/); return m ? new Date(+m[3], +m[2] - 1, +m[1]) : null; },
    hash: (s) => { let h = 5381; for (let i = 0; i < s.length; i++) h = ((h << 5) + h + s.charCodeAt(i)) | 0; return (h >>> 0).toString(36); },
    canonName: (n) => String(n || '').trim(), sameName: (a, b) => norm(a) === norm(b), shortName: (n) => String(n).split(' ')[0],
    groupMembers: () => ['Баки'], updatePrompt() {}, settings: () => ctx.extensionSettings.life ||= {}, saveSettings() {},
    askDeepJson: async (msgs) => { asked = msgs; return JSON.parse(JSON.stringify(reply)); },
    askFillJson: async (msgs) => { asked = msgs; return JSON.parse(JSON.stringify(reply)); },
    askJson: async (msgs) => { asked = msgs; return JSON.parse(JSON.stringify(reply)); },
};
const C = await import('../core.js');
const D = await import('../data.js');
C.setApi(api);

// без Дома — тайники как раньше, тайника комнаты нет
assert.equal(C.domHome(), null);
assert.equal(C.homeStash('living', 'под подушкой'), null);
assert.deepEqual(C.stashesIn('living'), []);
assert.equal(C.stashLine(), '');

globalThis.Dom = {
    home: () => ({ id: '2024', place: 'Дом над лавкой Марко', rooms: [{ id: 'kitchen', name: 'Кухня' }, { id: 'living', name: 'Гостиная' }, { id: 'bedroom', name: 'Спальня' }] }),
    roomOf: (l) => (/гостин/i.test(l) ? 'living' : /кухн/i.test(l) ? 'kitchen' : /спальн/i.test(l) ? 'bedroom' : ''),
};

// 1. тайник в комнате: имя с комнатой, повторно — тот же, в другой комнате «под подушкой» — свой
const s1 = C.homeStash('living', 'под подушкой дивана', { note: 'знает только Баки' });
assert.equal(s1.name, 'Гостиная: под подушкой дивана');
assert.equal(s1.room, 'living'); assert.equal(s1.home, '2024'); assert.equal(s1.place, 'Дом над лавкой Марко · Гостиная'); assert.ok(s1.secret);
assert.equal(C.homeStash('living', 'Под подушкой дивана').id, s1.id, 'тот же тайник');
assert.equal(C.homeStash('living', 'Гостиная: под подушкой дивана').id, s1.id, 'имя с комнатой — тоже он');
const s2 = C.homeStash('bedroom', 'под подушкой дивана');
assert.notEqual(s2.id, s1.id);
assert.equal(C.homeStash('nowhere', 'x'), null);

// 2. вещь в тайнике видна в комнате; в руках — нет
const g = C.addItem({ name: 'Глок 19', kind: 'pistol', owner: 'Баки', where: s1.name, cap: 15 });
let list = C.stashesIn('living');
assert.equal(list.length, 1);
assert.equal(list[0].spot, 'под подушкой дивана');
assert.deepEqual(list[0].items.map(x => [x.name, x.kind, x.owner]), [['Глок 19', 'pistol', 'Баки']]);
assert.equal(C.stashesIn('bedroom')[0].items.length, 0);

// 3. строка модели: по умолчанию — только когда дерутся; «всегда» — если сцена в этой комнате
assert.equal(C.cfg().stashNote, 'fight');
assert.match(C.stashLine(), /Тайники в этой комнате.*под подушкой дивана — Глок 19 \(Баки\)/);
assert.doesNotMatch(C.promptNote('normal'), /Тайники/, 'не дерутся — модели не говорим');
C.cfg().stashNote = 'always';
assert.match(C.promptNote('normal'), /Тайники в этой комнате/);
loc = 'Бруклин · бар';
assert.equal(C.stashLine(), '', 'сцена не дома — тайников нет');
C.cfg().stashNote = 'off'; loc = 'Дом над лавкой Марко · Гостиная';
assert.equal(C.stashLine(), '');
C.cfg().stashNote = 'fight';

// 4. квартирмейстер «Тайники дома»: у Хеди — самоделки можно, комнаты из списка, всё не на теле
reply = {
    profile: { style: 'инженер, бьёт первой из засады', role: 'гений и агент', skills: ['электроника'], weak: ['не боец в ближнем'], temper: 'всё под рукой', rules: ['в детской — ничего острого'] },
    items: [
        { kind: 'pistol', name: 'Зиг P365', model: 'SIG P365', slot: 'thigh_r', room: 'kitchen', stash: 'в банке с мукой', why: 'на кухне она чаще всего', src: 'logic' },
        { kind: 'nonlethal', name: 'Шокер в банке с печеньем', room: 'Гостиная', stash: 'в банке с печеньем', homemade: true, gadget: { does: 'бьёт током того, кто полез' }, why: 'Баки вечно ворует печенье', src: 'logic' },
        { kind: 'gadget', name: 'Дрон-муха', room: 'чердак', stash: 'в люстре', homemade: true, why: 'видит всё', src: 'logic' },
    ],
    why: 'по тайнику в каждой комнате, где она бывает',
};
const kit = await C.kitGen('Хеди', { scen: 'home' });
const sys = asked.find(m => m.role === 'system')?.content || asked[0].content;
const usr = asked.find(m => m.role === 'user')?.content || asked[1].content;
assert.match(sys, /Тайники дома/);
assert.match(sys, /самоделки/, 'Хеди — инженер: самоделки разрешены');
assert.match(usr, /kitchen — Кухня; living — Гостиная; bedroom — Спальня/);
assert.match(usr, /Уже заведённые тайники в доме: Гостиная: под подушкой дивана/);
assert.equal(kit.home, '2024');
assert.deepEqual(kit.items.map(x => [x.slot, x.room, x.stash, x.homemade]), [['', 'kitchen', 'в банке с мукой', false], ['', 'living', 'в банке с печеньем', true], ['', '', 'в люстре', true]]);
assert.deepEqual(kit.vehicles, []);
// у Баки — без самоделок
await C.kitGen('Баки', { scen: 'home' });
const sysB = asked.find(m => m.role === 'system')?.content || asked[0].content;
assert.doesNotMatch(sysB, /самоделки/);
// обычные сценарии не тронуты
await C.kitGen('Баки', { scen: 'day' });
const sysD = asked.find(m => m.role === 'system')?.content || asked[0].content;
assert.doesNotMatch(sysD, /Тайники дома/);

// 5. самоделка — вещь с меткой, тайник по имени
const it = C.normItem({ name: 'Шокер в банке с печеньем', kind: 'nonlethal', homemade: true, gadget: { does: 'током' } }, { owner: 'Хеди' });
assert.ok(it.homemade && it.gadget.does === 'током');
assert.ok(D.KIT_SCEN.some(x => x.id === 'home' && x.home && !x.carry));
console.log('ангар 0.5 · тайники дома: все проверки прошли');
