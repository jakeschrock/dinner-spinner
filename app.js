'use strict';

const APP_VERSION = 52; // keep in step with CACHE in sw.js

/* ================= Helpers ================= */
const $ = (sel, el = document) => el.querySelector(sel);
const $$ = (sel, el = document) => [...el.querySelectorAll(sel)];
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => (
  { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]
));
const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
const TAU = Math.PI * 2;

const dayKey = (d) =>
  `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;

function nextDays(n = 7) {
  const out = [];
  const d = new Date();
  d.setHours(12, 0, 0, 0);
  for (let i = 0; i < n; i++) {
    out.push(new Date(d));
    d.setDate(d.getDate() + 1);
  }
  return out;
}

// Open dialogs, topmost last. A modal dialog covers and blocks everything outside it, so the
// toast moves into the topmost one; otherwise its message is hidden and Undo can't be tapped.
const openDialogs = [];
function placeToast() {
  const t = $('#toast');
  const host = openDialogs[openDialogs.length - 1] || document.body;
  if (t.parentNode !== host) host.appendChild(t);
  if (host === document.body || !t.showPopover) { t.removeAttribute('popover'); return; }
  // iPhones clip anything inside a scrolling sheet to the sheet, so show it as a popover,
  // which is drawn above everything.
  t.setAttribute('popover', 'manual');
  if (t.matches(':popover-open')) t.hidePopover();
  t.showPopover();
}
const dialogWatch = new MutationObserver((changes) => {
  for (const { target } of changes) {
    const i = openDialogs.indexOf(target);
    if (i >= 0) openDialogs.splice(i, 1);
    if (target.open) openDialogs.push(target);
  }
  placeToast();
});
$$('dialog').forEach((d) => dialogWatch.observe(d, { attributes: true, attributeFilter: ['open'] }));

let toastTimer;
// Optional action button, e.g. toast('Deleted', 'Undo', restoreFn).
function toast(msg, actionLabel, onAction) {
  const t = $('#toast');
  t.innerHTML = `<span class="toast-msg">${esc(msg)}</span>`;
  if (actionLabel) {
    const b = document.createElement('button');
    b.className = 'toast-action';
    b.textContent = actionLabel;
    b.addEventListener('click', () => { t.hidden = true; onAction(); });
    t.appendChild(b);
  }
  placeToast();
  t.hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => { t.hidden = true; }, actionLabel ? 5000 : 2000);
}

/* ================= State ================= */
const STORE_KEY = 'dinnerSpinner.v1';

function defaults() {
  return {
    restaurants: ['Pizza', 'Tacos', 'Sushi', 'Burgers', 'Thai', 'Chinese', 'BBQ', 'Italian']
      .map((name) => ({ id: uid(), name, on: true })),
    places: [],        // your restaurants: { id, name, cats: [wheel slice ids] }
    meals: [
      { id: uid(), name: 'Spaghetti & Meatballs', ingredients: 'Spaghetti\nGround beef\nMarinara sauce\nParmesan', notes: '' },
      { id: uid(), name: 'Chicken Stir Fry', ingredients: 'Chicken breast\nBroccoli\nBell pepper\nSoy sauce\nRice', notes: '' },
      { id: uid(), name: 'Taco Night', ingredients: 'Ground beef\nTortillas\nShredded cheese\nLettuce\nSalsa', notes: '' },
    ],
    plan: {},          // { 'YYYY-MM-DD': mealId | '__out' }
    sides: {},         // { 'YYYY-MM-DD': [sideRef] } sides for that day's main
    pairs: {},         // { mainId: { sideRef: times paired } } to suggest them again
    hiddenSides: [],   // starter side ids ("s:...") deleted from the Sides tab
    shopChecked: {},   // { lowercased ingredient: true }
    sound: true,
    wheelMode: 'home', // 'out' | 'home'
    mealSort: 'az',    // My Meals order: 'az' | 'cuisine' | 'new'
    sideSort: 'az',    // Sides tab order: 'az' | 'cuisine' | 'type' | 'mine'
    findFilters: { site: '', diet: '', method: '' },
  };
}

function load() {
  try {
    const s = JSON.parse(localStorage.getItem(STORE_KEY));
    if (s && typeof s === 'object') return Object.assign(defaults(), s);
  } catch (e) { /* fall through */ }
  return defaults();
}

const state = load();
let afterSave = () => {}; // household sync hooks in here (see Household sync below)
const save = () => {
  localStorage.setItem(STORE_KEY, JSON.stringify(state));
  afterSave();
};
const mealById = (id) => state.meals.find((m) => m.id === id);

/* Sides: a meal with kind 'side', or a starter side (id "s:...", see sides.js). */
const isSide = (m) => m && m.kind === 'side';
const mains = () => state.meals.filter((m) => !isSide(m));
const sideByRef = (ref) => (String(ref).startsWith('s:')
  ? STARTER_SIDES.find((x) => x.id === ref)
  : mealById(ref));
// Starter sides you haven't deleted or saved under the same name.
function starterSides() {
  const mine = state.meals.filter(isSide);
  const names = new Set(mine.map((m) => m.name.trim().toLowerCase()));
  const saved = new Set(mine.map((m) => m.from)); // starters you saved (and maybe renamed)
  return STARTER_SIDES.filter((x) => !state.hiddenSides.includes(x.id) && !saved.has(x.id)
    && !names.has(x.name.toLowerCase()));
}
// Your saved sides, plus the starter sides.
const allSides = () => state.meals.filter(isSide).concat(starterSides());
const daySides = (key) => (state.sides[key] || []).map(sideByRef).filter(Boolean);

// Drop plan entries for days that have passed.
function prunePlan() {
  const today = dayKey(new Date());
  for (const k of Object.keys(state.plan)) if (k < today) delete state.plan[k];
  for (const k of Object.keys(state.sides)) if (k < today || !state.sides[k].length) delete state.sides[k];
}
prunePlan();
save();

/* ================= Tabs ================= */
const TAB_TITLES = { spin: 'Dinner spinner', week: 'this week', library: 'my meals', sides: 'sides' };
function showTab(tab) {
  document.body.dataset.tab = tab;
  $('#topTitle').textContent = TAB_TITLES[tab] || '';
  $$('.view').forEach((v) => { v.hidden = v.id !== `view-${tab}`; });
  $$('.tabbar button').forEach((b) => b.setAttribute('aria-selected', b.dataset.tab === tab));
  if (tab === 'spin') { renderSpinFilters(); drawWheel(); }
  if (tab === 'week' || tab === 'library' || tab === 'sides') renderMeals();
  window.scrollTo(0, 0);
}
$$('.tabbar button').forEach((b) => b.addEventListener('click', () => showTab(b.dataset.tab)));

/* ================= Sound ================= */
let audioCtx = null;
function unlockAudio() {
  if (!audioCtx) {
    const AC = window.AudioContext || window.webkitAudioContext;
    if (AC) audioCtx = new AC();
  }
  if (audioCtx && audioCtx.state === 'suspended') audioCtx.resume();
}
// One soft note that fades in and out: `a` seconds in, `d` seconds out.
function softNote(freq, volume, a, d) {
  const t = audioCtx.currentTime;
  const o = audioCtx.createOscillator();
  const g = audioCtx.createGain();
  o.frequency.value = freq;
  g.gain.setValueAtTime(0.0001, t);
  g.gain.exponentialRampToValueAtTime(volume, t + a);
  g.gain.exponentialRampToValueAtTime(0.0001, t + a + d);
  o.connect(g).connect(audioCtx.destination);
  o.start(t);
  o.stop(t + a + d + 0.02);
}
const CHIME = 523.25;    // C5, the one note the whole spin uses
const SPIN_CHIMES = 7;   // most times it repeats while the knob turns, however many choices there are
// Called on every light (i of steps); plays on every second, third, ... one, so the notes are evenly spaced.
function spinSound(i, steps) {
  if (!state.sound || !audioCtx) return;
  if (i / steps > 0.92) return; // leave room for the landing chime
  if ((i - 1) % Math.ceil(steps / SPIN_CHIMES) === 0) softNote(CHIME, 0.035, 0.015, 0.45);
}
function landSound() {
  if (!state.sound || !audioCtx) return;
  softNote(CHIME, 0.07, 0.02, 1.3);
  softNote(CHIME * 1.5, 0.02, 0.03, 0.9); // a faint fifth above, for warmth
}
const SPEAKER = '<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 9.5h3.5L12 5.5v13l-4.5-4H4z"/>';
function renderSoundBtn() {
  $('#soundBtn').innerHTML = SPEAKER + (state.sound ? '<path d="M15.5 9a4 4 0 0 1 0 6M18 6.5a7.5 7.5 0 0 1 0 11"/></svg>' : '<path d="M16 9.5l4 5M20 9.5l-4 5"/></svg>');
  $('#soundBtn').setAttribute('aria-pressed', state.sound);
}
$('#soundBtn').addEventListener('click', () => {
  state.sound = !state.sound;
  save();
  renderSoundBtn();
  unlockAudio();
});

/* ================= Wheel ================= */
// A knob in a ring of red lights. Up to RING_MAX choices get one light each, with the name under it.
// With more choices the ring has RING_MAX unnamed lights that don't belong to any choice: every spin
// shuffles all the choices and stops on a random light. The knob steps through the shuffled choices
// like a radio tuner, showing each name in the Result box as it passes.
const RING_MAX = 12;
const RING_R = 118 / 300;    // light distance from the center, as a share of the ring's width
const SPIN_SECONDS = 2.5;
const SPIN_TURNS = 3;        // full turns of the knob per spin, the same for Cook and Go out
const HINT = 'Tap the knob to spin';
let spinning = false;
let landed = false;   // stopped on a winner, so its light stays lit
let litIndex = -1;    // the choice whose light is on while spinning or after landing
let litLight = -1;    // with unnamed lights: which light is on (it isn't tied to a choice)
let knobDeg = 0;      // the knob's pointer angle, clockwise from the top
let spinTimer = 0;
let lastIndex = -1;   // last light passed, for the tick sound

/* --- Wheel filters (Cook at Home): main protein and cuisine. Plain rules, no AI. --- */
const PROTEINS = {
  beef: { label: 'Beef', re: /\b(beef|steaks?|brisket|short ribs?|sirloin|rib[- ]?eye|flank|chuck|ground round|veal|burgers?|cheeseburgers?|meatloaf|bulgogi|barbacoa|birria|pot roast|carne asada|cheesesteaks?|bolognese|sloppy joes?)\b/i },
  chicken: { label: 'Chicken', re: /\b(chicken|hens?|poultry)\b/i },
  pork: { label: 'Pork', re: /\b(pork|bacon|hams?|prosciutto|pancetta|guanciale|sausages?|chorizo|salami|pepperoni|carnitas|al pastor|spare ?ribs?|baby back)\b/i },
  turkey: { label: 'Turkey', re: /\bturkey\b/i },
  lamb: { label: 'Lamb', re: /\b(lamb|mutton|goat)\b/i },
  seafood: { label: 'Seafood', re: /\b(fish|salmon|tuna|cod|halibut|trout|sardines?|mackerel|tilapia|snapper|haddock|swordfish|mahi|sea bass|branzino|anchov(y|ies)|shrimps?|prawns?|crab|lobsters?|scallops?|clams?|mussels?|oysters?|squid|calamari|octopus|seafood)\b/i },
  veg: { label: 'Vegetarian' },
};
// Broth, stock and the like flavor a dish but aren't its protein ("beef stew" with chicken stock).
const NOT_PROTEIN = /\b(chicken|beef|pork|turkey|fish|vegetable|veggie)\s+(broth|stock|bouillon|base|fat|drippings)\b|\b(fish|oyster)\s+sauce\b|\bbacon fat\b/gi;

// Dishes that are meat unless something says otherwise ("Meatloaf" vs "Lentil Meatloaf").
const MEAT_DISH = /\b(burgers?|cheeseburgers?|meatloaf|bulgogi|barbacoa|birria|pot roast|carne asada|cheesesteaks?|bolognese|sloppy joes?|carnitas|al pastor|spare ?ribs?)\b/i;
const PLANT_MAIN = /\b(vegetarian|vegan|veggies?|meatless|plant[- ]based|impossible|beyond|lentils?|chickpeas?|falafel|tofu|tempeh|seitan|jackfruit|portobellos?|(black|white|kidney|pinto|cannellini)[- ]beans?)\b/i;
const PLANT_NAME = /\b(vegetables?|beans?|mushrooms?|eggplant|cauliflower|quinoa|beets?|walnuts?|zucchini|sweet potato(es)?)\b/i;
const isMeatDish = (meal) => MEAT_DISH.test(meal.name || '') && !PLANT_NAME.test(meal.name)
  && !PLANT_MAIN.test(`${meal.name}\n${meal.ingredients || ''}`);

function guessProteins(meal) {
  const clean = (s) => (s || '').replace(VEG_SWAPS, ' ').replace(NOT_PROTEIN, ' ');
  const name = clean(meal.name);
  const ing = clean(meal.ingredients);
  if (!isMeatDish(meal) && passesDiet('vegetarian', `${name}\n${ing}`)) return ['veg'];
  const keys = Object.keys(PROTEINS).filter((k) => k !== 'veg');
  // The name says what the dish is about; the ingredients only count if it doesn't.
  const inName = keys.filter((k) => PROTEINS[k].re.test(name));
  if (inName.length) return inName;
  return keys.filter((k) => PROTEINS[k].re.test(ing));
}
// A protein set in Edit wins over the guess.
const proteinsOf = (meal) => (meal.protein && PROTEINS[meal.protein] ? [meal.protein] : guessProteins(meal));

const spinFilter = { protein: '', cuisine: '' }; // not saved: each visit starts with every meal

function filteredMains() {
  return mains().filter((m) => (!spinFilter.protein || proteinsOf(m).includes(spinFilter.protein))
    && (!spinFilter.cuisine || cuisineOf(m) === spinFilter.cuisine));
}

// Chips only for proteins and cuisines you actually have, so none of them leads to an empty wheel.
function renderSpinFilters() {
  const all = mains();
  const have = { protein: new Set(all.flatMap(proteinsOf)), cuisine: new Set(all.map(cuisineOf)) };
  const groups = [
    ['protein', 'Protein', Object.keys(PROTEINS).map((k) => [k, PROTEINS[k].label])],
    ['cuisine', 'Cuisine', Object.keys(CUISINES).filter((k) => k !== 'general').map((k) => [k, CUISINES[k]])],
  ];
  $('#spinFilters').innerHTML = groups.map(([group, title, opts]) => {
    const shown = opts.filter(([id]) => have[group].has(id) || spinFilter[group] === id);
    if (!shown.length) return '';
    return `<div class="filter-row"><span class="filter-title">${title}</span>
      ${shown.map(([id, label]) => `<button type="button" class="chip" data-group="${group}" data-id="${id}"
        aria-pressed="${spinFilter[group] === id}">${esc(label)}</button>`).join('')}
    </div>`;
  }).join('');
  const n = filteredMains().length;
  const on = spinFilter.protein || spinFilter.cuisine;
  $('#spinCount').innerHTML = !all.length ? ''
    : on ? `${n} of ${all.length} meals on the wheel · <button type="button" class="link-btn" id="spinClear">Show all</button>`
      : `All ${all.length} meals on the wheel. Tap a filter to narrow it down.`;
}

$('#spinFilters').addEventListener('click', (e) => {
  const b = e.target.closest('.chip');
  if (!b || spinning) return;
  const g = b.dataset.group;
  spinFilter[g] = spinFilter[g] === b.dataset.id ? '' : b.dataset.id;
  renderSpinFilters();
  landed = false;
  lastIndex = -1;
  drawWheel();
});
$('#spinCount').addEventListener('click', (e) => {
  if (!e.target.closest('#spinClear') || spinning) return;
  spinFilter.protein = '';
  spinFilter.cuisine = '';
  renderSpinFilters();
  landed = false;
  lastIndex = -1;
  drawWheel();
});

function wheelItems() {
  if (state.wheelMode === 'home') return filteredMains().map((m) => ({ id: m.id, name: m.name }));
  return state.restaurants.filter((r) => r.on).map((r) => ({ id: r.id, name: r.name }));
}

const ringSize = (n) => (n > RING_MAX ? RING_MAX : n);
const lightNow = (n) => (n > RING_MAX ? litLight : litIndex); // the light that's on, out of n choices
const randomBelow = (n) => Math.floor(Math.random() * n);
function shuffled(list) {
  const a = [...list];
  for (let i = a.length - 1; i > 0; i--) {
    const j = randomBelow(i + 1);
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}
const shortName = (s) => (s.length > 10 ? s.slice(0, 9) + '…' : s);
const reduceMotion = () => window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;

function drawWheel() {
  const items = wheelItems();
  const n = items.length;
  const ring = $('#dialRing');
  $('#knobLabel').textContent = spinning ? '…' : 'Spin';
  if (!n) {
    ring.innerHTML = `<p class="dial-empty">${state.wheelMode !== 'home' ? 'Add some restaurants'
      : mains().length ? 'No meals match' : 'Add meals first'}</p>`;
    return;
  }
  const m = ringSize(n);
  const named = n <= RING_MAX; // a short list prints each name around the knob
  const on = spinning || landed ? lightNow(n) : -1;
  let html = '';
  for (let i = 0; i < m; i++) {
    const a = (i / m) * TAU;
    const x = 50 + RING_R * 100 * Math.sin(a);
    const y = 50 - RING_R * 100 * Math.cos(a);
    html += `<div class="dial-spot${i === on ? ' on' : ''}" style="left:${x.toFixed(2)}%;top:${y.toFixed(2)}%">
      <span class="led${i === on ? ' on' : ''}"></span>${!named ? '' : `<span class="dial-name">${esc(shortName(items[i].name))}</span>`}</div>`;
  }
  ring.innerHTML = html;
}

// After meals or restaurants change (here or from the other phone): keep the last result and its
// light if that choice still exists, or clear them if it was deleted.
function refreshWheel() {
  if (spinning) return; // finishSpin calls this when the knob stops
  if (lastResult) {
    const now = (state.wheelMode === 'home' ? mains() : state.restaurants).find((x) => x.id === lastResult.id);
    if (!now) {
      setReadout(null);
      landed = false;
    } else {
      if (now.name !== lastResult.name) setReadout({ id: now.id, name: now.name }, '');
      litIndex = wheelItems().findIndex((x) => x.id === now.id);
      if (litIndex < 0) landed = false; // still yours, just not on the wheel right now
    }
  }
  drawWheel();
}

function setKnob(deg, seconds, easing) {
  const rotor = $('#knobRotor');
  rotor.style.transition = seconds ? `transform ${seconds}s ${easing}` : 'none';
  rotor.style.transform = `rotate(${deg}deg)`;
  knobDeg = deg;
}

// The knob's angle right now, part way through its turn, for the tick sound.
function knobNow() {
  const t = getComputedStyle($('#knobRotor')).transform;
  if (!t || t === 'none') return 0;
  const mx = new DOMMatrix(t);
  return (Math.atan2(mx.b, mx.a) * 180) / Math.PI;
}

function startSpin() {
  const items = wheelItems();
  const n = items.length;
  if (!n || spinning) return;
  const winner = randomBelow(n);
  const m = ringSize(n);
  const goal = n > RING_MAX ? randomBelow(m) : winner; // the light to stop on
  const step = 360 / m;
  spinning = true;
  landed = false;
  clearTimeout(spinTimer);
  setReadout(null, '', '…');
  $('#wheelHint').textContent = 'Spinning…';
  if (reduceMotion()) {
    litIndex = winner;
    litLight = goal;
    setKnob(goal * step, 0);
    spinTimer = setTimeout(() => finishSpin(items[winner]), 30);
    drawWheel();
    return;
  }
  // Step light by light, fast then slowing, and stop on the winner's light. The knob always makes
  // SPIN_TURNS full turns plus the way to the winner in about SPIN_SECONDS, so Cook and Go out turn
  // at the same speed however many choices they have. Named lights show their own name. Unnamed
  // ones show the next choice from a fresh shuffle of all of them, and the winner on the last one.
  const deck = shuffled(items.map((_, j) => j).filter((j) => j !== winner));
  const pick = (l, i) => (n > RING_MAX ? deck[i % deck.length] : l);
  const from = lightNow(n);
  let l = from >= 0 && from < m ? from : 0;
  const steps = SPIN_TURNS * m + (((goal - l) % m) + m) % m;
  const timeAt = (i) => SPIN_SECONDS * 1000 * (1 - Math.pow(1 - i / steps, 0.85));
  let turns = Math.floor(knobDeg / 360);
  let i = 0;
  const tick = () => {
    i += 1;
    l += 1;
    if (l >= m) { l = 0; turns += 1; }
    litLight = l;
    litIndex = i === steps ? winner : pick(l, i);
    const wait = i < steps ? timeAt(i + 1) - timeAt(i) : 0;
    const move = wait || timeAt(steps) - timeAt(steps - 1); // the last move takes as long as the one before
    setKnob(turns * 360 + l * step, Math.max(0.05, move / 1000), 'linear');
    setTonightName(items[litIndex].name);
    spinSound(i, steps);
    drawWheel();
    if (i < steps) spinTimer = setTimeout(tick, wait);
    else finishSpin(items[winner]);
  };
  litLight = l;
  litIndex = pick(l, 0);
  drawWheel();
  spinTimer = setTimeout(tick, timeAt(1));
}

function finishSpin(winner) {
  spinning = false;
  landed = true;
  $('#wheelHint').textContent = HINT;
  landSound();
  if (navigator.vibrate) navigator.vibrate(40);
  setReadout(winner, '');
  refreshWheel(); // the lists may have changed while it was spinning
}

$('#spinBtn').addEventListener('click', () => {
  if (!wheelItems().length) {
    toast(state.wheelMode !== 'home' ? 'Add some restaurants first'
      : mains().length ? 'No meals match those filters' : 'Add some meals first');
    return;
  }
  if (spinning) return;
  unlockAudio();
  startSpin();
});

/* ================= Result ================= */
/* The Result box under the knob shows the last result; tap it to reopen the choices.
   Under it: the hint before a spin, and two buttons after one. */
let lastResult = null;
// Put a name in the Result box on one line: 20px if it fits, smaller if it's long (not below 13px).
function setTonightName(text) {
  const el = $('#tonightName');
  el.textContent = text;
  el.style.fontSize = '';
  const room = el.clientWidth, need = el.scrollWidth;
  if (room && need > room) el.style.fontSize = Math.max(13, Math.floor(20 * room / need)) + 'px';
}
function setReadout(item, kick, name) {
  const out = state.wheelMode !== 'home';
  lastResult = item;
  $('#tonightKick').textContent = kick || '';
  setTonightName(name || (item ? item.name : ''));
  $('#tonightName').classList.toggle('done', !!item);
  $('#tonightLed').classList.toggle('on', !!item);
  $('#resMain').textContent = out ? 'See my places' : 'Plan';
  $('#resAlt').textContent = out ? 'Skip' : 'Sides';
  $('#resMain').hidden = !item;
  $('#resAlt').hidden = !item;
  $('#wheelHint').hidden = !!item;
}
$('#tonight').addEventListener('click', () => {
  if (lastResult) showResult(lastResult);
  else $('#spinBtn').click();
});
// Plan / See my places: the choices popup. Sides: the Sides tab. Skip: spin again.
$('#resMain').addEventListener('click', () => { if (lastResult) showResult(lastResult); });
$('#resAlt').addEventListener('click', () => {
  if (state.wheelMode === 'home') showTab('sides');
  else $('#spinBtn').click();
});

function showResult(item) {
  const dlg = $('#resultDialog');
  $('#resultName').textContent = item.name;
  const actions = [];
  if (state.wheelMode === 'home') {
    actions.push('<button class="primary" data-res="plan">Plan it for tonight</button>');
    actions.push('<button data-res="days">📅 Plan for another day</button>');
    actions.push('<button data-res="view">📖 View recipe</button>');
  } else {
    actions.push(placeResultsHtml(item));
    actions.push(`<a class="btn" href="${mapsUrl(item.name)}" target="_blank" rel="noopener">🔍 Find ${esc(item.name)} nearby</a>`);
  }
  actions.push('<button data-res="again">Spin again</button>');
  actions.push('<button data-res="close">Done</button>');
  $('#resultActions').innerHTML = actions.join('');
  $('.result-label').textContent = 'Tonight it’s…';
  dlg.dataset.id = item.id;
  dlg.dataset.item = JSON.stringify(item);
  dlg.showModal();
  // Don't pop up the keyboard for the "Add one" box until it's tapped.
  if (document.activeElement && document.activeElement.id === 'resultPlaceInput') document.activeElement.blur();
}

// Swap the result buttons for a list of the coming days, showing what each already has.
function showResultDays() {
  $('.result-label').textContent = 'Plan it for…';
  $('#resultActions').innerHTML = nextDays(7).map((d, i) => {
    const k = dayKey(d);
    const v = state.plan[k];
    const m = v && v !== '__out' ? mealById(v) : null;
    const now = v === '__out' ? 'Eating out' : m ? m.name : '';
    return `<button class="day-choice" data-day="${k}">
      <span>${dayLabel(d, i)} <small>${d.toLocaleDateString(undefined, { month: 'short', day: 'numeric' })}</small></span>
      <small class="day-now">${now ? `Replaces ${esc(now)}` : 'Open'}</small>
    </button>`;
  }).join('') + '<button data-res="back">‹ Back</button>';
}

$('#resultActions').addEventListener('click', (e) => {
  const b = e.target.closest('[data-res]');
  const dlg = $('#resultDialog');
  const day = e.target.closest('[data-day]');
  if (day) {
    dlg.close();
    const key = day.dataset.day;
    setMain(key, dlg.dataset.id);
    renderWeek();
    toast(`Added to ${dayTitle(key)}`);
    openPicker(key, 'sides'); // pick sides to go with it
    return;
  }
  if (!b) return;
  if (b.dataset.res === 'days') { showResultDays(); return; }
  if (b.dataset.res === 'back') { showResult(JSON.parse(dlg.dataset.item)); return; }
  dlg.close();
  if (b.dataset.res === 'plan') {
    const key = dayKey(new Date());
    setMain(key, dlg.dataset.id);
    renderWeek();
    toast('Added to tonight');
    openPicker(key, 'sides'); // pick sides to go with it
  }
  if (b.dataset.res === 'again') $('#spinBtn').click();
  if (b.dataset.res === 'view') openRecipe(dlg.dataset.id);
});

// No saved spots for this cuisine yet: add one right from the popup.
$('#resultActions').addEventListener('submit', (e) => {
  if (e.target.id !== 'resultPlaceForm') return;
  e.preventDefault();
  const dlg = $('#resultDialog');
  if (addPlace($('#resultPlaceInput').value, dlg.dataset.id)) showResult(JSON.parse(dlg.dataset.item));
});

/* ================= Mode switch & restaurants ================= */
let customTab = 'rest'; // Customize wheel, Eat Out: 'rest' (cuisines) or 'places' (restaurants)
function renderModePanels() {
  const out = state.wheelMode === 'out';
  $$('#modeSwitch button').forEach((b) => b.setAttribute('aria-selected', b.dataset.mode === state.wheelMode));
  $('#customTabs').hidden = !out;
  $$('#customTabs button').forEach((b) => b.setAttribute('aria-selected', b.dataset.ctab === customTab));
  $('#restPanel').hidden = !(out && customTab === 'rest');
  $('#placePanel').hidden = !(out && customTab === 'places');
  $('#homePanel').hidden = out;
  $('#spinFilterBox').hidden = out;
}
// Switching between Cook and Go out starts over with no result.
function renderMode() {
  renderModePanels();
  setReadout(null);
  renderSpinFilters();
  landed = false;
  lastIndex = -1;
  drawWheel();
}
$('#modeSwitch').addEventListener('click', (e) => {
  const b = e.target.closest('button[data-mode]');
  if (!b || spinning) return;
  state.wheelMode = b.dataset.mode;
  save();
  renderMode();
});
$('#customTabs').addEventListener('click', (e) => {
  const b = e.target.closest('button[data-ctab]');
  if (!b) return;
  customTab = b.dataset.ctab;
  renderModePanels();
});
$('#customBtn').addEventListener('click', () => {
  $('#customDialog').showModal();
  document.activeElement?.blur(); // don't pop the keyboard up
});
$('#customDialog').addEventListener('close', () => { lastIndex = -1; drawWheel(); });

function renderRestaurants() {
  renderPlaceCatSelect();
  renderPlaces();
  $('#restList').innerHTML = state.restaurants.map((r) => `
    <li data-id="${r.id}">
      <label class="check">
        <input type="checkbox" ${r.on ? 'checked' : ''}>
        <span>${esc(r.name)}</span>
      </label>
      <button class="icon-btn rest-edit-only" data-del aria-label="Remove ${esc(r.name)}">✕</button>
    </li>`).join('') || '<li class="empty">No restaurants yet. Add one above.</li>';
}

// Adding and removing cuisines stays tucked away behind Edit, so a stray tap can't delete one.
$('#restEditBtn').addEventListener('click', () => {
  const on = $('#restPanel').classList.toggle('editing');
  const btn = $('#restEditBtn');
  btn.textContent = on ? 'Done' : 'Edit';
  btn.setAttribute('aria-pressed', on);
});

$('#restForm').addEventListener('submit', (e) => {
  e.preventDefault();
  const input = $('#restInput');
  const name = input.value.trim();
  if (!name) return;
  if (state.restaurants.some((r) => r.name.toLowerCase() === name.toLowerCase())) {
    toast('Already on the list');
    return;
  }
  state.restaurants.push({ id: uid(), name, on: true });
  input.value = '';
  save();
  renderRestaurants();
  refreshWheel();
});

$('#restList').addEventListener('change', (e) => {
  const li = e.target.closest('li[data-id]');
  const r = li && state.restaurants.find((x) => x.id === li.dataset.id);
  if (!r) return;
  r.on = e.target.checked;
  landed = false;
  save();
  drawWheel();
});

$('#restList').addEventListener('click', (e) => {
  if (!e.target.closest('[data-del]')) return;
  const li = e.target.closest('li[data-id]');
  const id = li.dataset.id;
  const i = state.restaurants.findIndex((x) => x.id === id);
  const [gone] = state.restaurants.splice(i, 1);
  const tagged = state.places.filter((p) => p.cats.includes(id));
  for (const p of tagged) p.cats = p.cats.filter((c) => c !== id);
  save();
  renderRestaurants();
  refreshWheel();
  toast(`Removed ${gone.name}`, 'Undo', () => {
    state.restaurants.splice(i, 0, gone);
    for (const p of tagged) if (!p.cats.includes(id)) p.cats.push(id);
    save();
    renderRestaurants();
    refreshWheel();
  });
});

/* --- My restaurants: real places, each tagged with the wheel slices it fits --- */
const mapsUrl = (q) => `https://maps.apple.com/?q=${encodeURIComponent(q)}`;
const catName = (id) => (state.restaurants.find((r) => r.id === id) || {}).name;
const placesFor = (catId) => state.places.filter((p) => p.cats.includes(catId))
  .sort((a, b) => a.name.localeCompare(b.name));

function placeResultsHtml(item) {
  const list = placesFor(item.id);
  if (!list.length) {
    return `<p class="footnote place-none">No ${esc(item.name)} restaurants saved yet.</p>
      <form id="resultPlaceForm" class="add-row">
        <input id="resultPlaceInput" placeholder="Add one" maxlength="50" autocomplete="off" enterkeyhint="done">
        <button class="primary" type="submit">Add</button>
      </form>`;
  }
  return `<p class="pick-head place-head">Your ${esc(item.name)} spots</p>
    ${list.map((p) => `<a class="btn place-go" href="${mapsUrl(p.name)}" target="_blank" rel="noopener">📍 ${esc(p.name)}</a>`).join('')}`;
}

function renderPlaceCatSelect() {
  const sel = $('#placeCat');
  const keep = sel.value;
  sel.innerHTML = '<option value="">Cuisine…</option>'
    + state.restaurants.map((r) => `<option value="${r.id}">${esc(r.name)}</option>`).join('');
  if (state.restaurants.some((r) => r.id === keep)) sel.value = keep;
}

function renderPlaces() {
  const list = [...state.places].sort((a, b) => a.name.localeCompare(b.name));
  $('#placeList').innerHTML = list.map((p) => {
    const cats = p.cats.map(catName).filter(Boolean);
    return `<li><button class="place-row" data-place="${p.id}">
      <span class="place-name">${esc(p.name)}</span>
      <small class="${cats.length ? '' : 'place-untagged'}">${cats.length ? esc(cats.join(', ')) : 'No cuisine yet'}</small>
    </button></li>`;
  }).join('') || '<li class="empty">No restaurants yet. Add your favorites above.</li>';
}

// Adds a restaurant under one wheel slice. Returns true if it was added.
function addPlace(rawName, catId) {
  const name = rawName.trim();
  if (!name) return false;
  const same = state.places.find((p) => p.name.toLowerCase() === name.toLowerCase());
  if (same) {
    if (!catId || same.cats.includes(catId)) { toast('Already on your list'); return false; }
    same.cats.push(catId); // same place, another cuisine
  } else {
    state.places.push({ id: uid(), name, cats: catId ? [catId] : [] });
  }
  save();
  renderPlaces();
  toast(catId ? `Added to ${catName(catId)}` : 'Added');
  return true;
}

$('#placeForm').addEventListener('submit', (e) => {
  e.preventDefault();
  if (!$('#placeInput').value.trim()) return;
  if (!$('#placeCat').value) { toast('Pick a cuisine for it'); $('#placeCat').focus(); return; }
  if (addPlace($('#placeInput').value, $('#placeCat').value)) $('#placeInput').value = '';
});

$('#placeList').addEventListener('click', (e) => {
  const b = e.target.closest('[data-place]');
  if (b) openPlaceEditor(b.dataset.place);
});

function openPlaceEditor(id) {
  const p = state.places.find((x) => x.id === id);
  if (!p) return;
  const dlg = $('#placeDialog');
  dlg.dataset.id = id;
  $('#placeEditForm').elements.name.value = p.name;
  $('#placeCats').innerHTML = state.restaurants.map((r) =>
    `<button type="button" class="chip" data-cat="${r.id}" aria-pressed="${p.cats.includes(r.id)}">${esc(r.name)}</button>`).join('');
  dlg.showModal();
}

$('#placeCats').addEventListener('click', (e) => {
  const c = e.target.closest('[data-cat]');
  if (c) c.setAttribute('aria-pressed', c.getAttribute('aria-pressed') !== 'true');
});

$('#placeEditForm').addEventListener('submit', (e) => {
  e.preventDefault();
  const dlg = $('#placeDialog');
  const p = state.places.find((x) => x.id === dlg.dataset.id);
  const name = e.target.elements.name.value.trim();
  if (!p || !name) return;
  if (state.places.some((x) => x !== p && x.name.toLowerCase() === name.toLowerCase())) {
    toast('Already on your list');
    return;
  }
  p.name = name;
  p.cats = $$('#placeCats [data-cat][aria-pressed="true"]').map((c) => c.dataset.cat);
  save();
  renderPlaces();
  dlg.close();
});

$('#placeDelete').addEventListener('click', () => {
  const dlg = $('#placeDialog');
  const i = state.places.findIndex((x) => x.id === dlg.dataset.id);
  if (i < 0) return;
  const [gone] = state.places.splice(i, 1);
  save();
  renderPlaces();
  dlg.close();
  toast(`Deleted ${gone.name}`, 'Undo', () => {
    state.places.splice(i, 0, gone);
    save();
    renderPlaces();
  });
});

/* ================= Meals: week plan ================= */
function renderMeals() {
  renderSpinFilters();
  renderWeek();
  renderMealList();
  renderSideList();
}

function dayLabel(d, i) {
  if (i === 0) return 'Today';
  if (i === 1) return 'Tomorrow';
  return d.toLocaleDateString(undefined, { weekday: 'long' });
}

function renderWeek() {
  const days = nextDays(7);
  const fmt = (d, o) => d.toLocaleDateString(undefined, o);
  const last = days[days.length - 1];
  $('#weekList').dataset.legend = `${fmt(days[0], { month: 'short', day: 'numeric' })} – ${days[0].getMonth() === last.getMonth()
    ? last.getDate() : fmt(last, { month: 'short', day: 'numeric' })}`;
  $('#weekList').innerHTML = days.map((d, i) => {
    const k = dayKey(d);
    const v = state.plan[k];
    let label = 'Nothing planned';
    let cls = 'muted';
    let empty = true;
    if (v === '__out') { label = 'Eating out'; cls = ''; empty = false; }
    else if (v) {
      const m = mealById(v);
      if (m) {
        label = esc(m.name);
        cls = '';
        empty = false;
        const sides = daySides(k);
        if (sides.length) label += `<small class="day-sides">+ ${sides.map((x) => esc(x.name)).join(', ')}</small>`;
      }
    }
    const right = empty ? '<span class="pick-pill">Pick</span>' : i === 0 ? '<span class="led on"></span>' : '';
    return `<li><button class="day ${i === 0 ? 'today' : ''}" data-key="${k}" data-i="${i}" aria-label="${esc(dayLabel(d, i))}, ${fmt(d, { month: 'long', day: 'numeric' })}">
      <span class="day-box"><b>${fmt(d, { weekday: 'short' })}</b><i>${d.getDate()}</i></span>
      <span class="day-body"><span class="day-meal ${cls}">${label}</span></span>
      ${right}
    </button></li>`;
  }).join('');
}

$('#weekList').addEventListener('click', (e) => {
  const b = e.target.closest('button.day');
  if (b) openPicker(b.dataset.key);
});

function dayTitle(key) {
  const [y, mo, da] = key.split('-').map(Number);
  const d = new Date(y, mo - 1, da);
  const i = nextDays(7).findIndex((x) => dayKey(x) === key);
  return `${dayLabel(d, i)}, ${d.toLocaleDateString(undefined, { month: 'short', day: 'numeric' })}`;
}

// The day sheet has two views: choosing the main ('main') and choosing its sides ('sides').
function openPicker(key, view = 'main') {
  const dlg = $('#pickDialog');
  dlg.dataset.key = key;
  dlg.dataset.screen = view;
  if (view === 'sides') renderSidePicker(key);
  else renderMainPicker(key);
  if (!dlg.open) dlg.showModal();
  dlg.scrollTop = 0;
}

function renderMainPicker(key) {
  const current = state.plan[key];
  const main = mealById(current);
  $('#pickTitle').textContent = dayTitle(key);
  const list = mains();
  const mealsHtml = list.length
    ? list.map((m) => `<button data-pick="${m.id}" class="${current === m.id ? 'current' : ''}">${esc(m.name)}</button>`).join('')
    : '<p class="footnote">No saved meals yet. Add some in “My Meals”.</p>';
  const sides = main ? daySides(key) : [];
  const summary = main ? `
    <div class="pick-summary">
      <button data-view="${main.id}">📖 ${esc(main.name)}</button>
      ${sides.map((x) => `<button data-view="${esc(x.id)}" class="side-view">${SIDE_TYPES[sideTypeOf(x)].icon} ${esc(x.name)}</button>`).join('')}
      <button data-pick="__sides" class="secondary">${sides.length ? '🥗 Change sides' : '🥗 + Add a side'}</button>
    </div>
    <h4 class="pick-head">Change the main</h4>` : '';
  $('#pickBody').innerHTML = `
    ${summary}
    <div class="pick-list">${mealsHtml}</div>
    <div class="pick-actions">
      <button data-pick="__random" class="secondary">🎲 Surprise me</button>
      <button data-pick="__out" class="${current === '__out' ? 'current' : ''}">🍽️ Eating out</button>
      <button data-pick="__clear">Clear</button>
      <button data-pick="__cancel">Cancel</button>
    </div>`;
}

function sideRowHtml(item, key) {
  const on = (state.sides[key] || []).includes(item.side.id);
  return `<button class="side-row${on ? ' on' : ''}" data-side="${esc(item.side.id)}" aria-pressed="${on}">
    <span class="side-ico">${SIDE_TYPES[item.type].icon}</span>
    <span class="side-text"><strong>${esc(item.side.name)}</strong>${item.reason ? `<small>${esc(item.reason)}</small>` : ''}</span>
    <span class="side-check">${on ? '✓' : '+'}</span>
  </button>`;
}

function renderSidePicker(key) {
  const main = mealById(state.plan[key]);
  if (!main) { renderMainPicker(key); return; }
  const wasOpen = $('#pickBody details')?.open;
  const { info, suggested, other } = rankSides(main, allSides(), state.pairs[main.id]);
  const chosen = daySides(key);
  $('#pickTitle').textContent = `Sides for ${main.name}`;
  $('#pickBody').innerHTML = `
    <p class="footnote pick-sub">${esc(dayTitle(key))} · ${esc(describeMain(info))}</p>
    ${info.cuisine === 'general' && !main.cuisine ? '<p class="footnote pick-sub">Tip: set a cuisine on this meal (Edit) for closer matches.</p>' : ''}
    ${chosen.length ? `<div class="side-chosen">${chosen.map((x) => `<button class="chip" data-side="${esc(x.id)}" aria-pressed="true">${esc(x.name)} ✕</button>`).join('')}</div>` : ''}
    <h4 class="pick-head">Suggested</h4>
    <div class="side-list">${suggested.map((x) => sideRowHtml(x, key)).join('') || '<p class="footnote">No close matches. Look through the other sides below.</p>'}</div>
    ${other.length ? `<details class="side-more"${wasOpen ? ' open' : ''}><summary>Other sides (${other.length})</summary>
      <div class="side-list">${other.map((x) => sideRowHtml(x, key)).join('')}</div></details>` : ''}
    <button data-pick="__findside" class="wide-btn">🔍 Find ${info.cuisine === 'general' ? 'a side' : `${CUISINES[info.cuisine] === 'Asian' ? 'an' : 'a'} ${CUISINES[info.cuisine]} side`} online</button>
    <div class="row">
      <button data-pick="__back">‹ Back</button>
      <span class="spacer"></span>
      <button data-pick="__done" class="primary">Done</button>
    </div>`;
}

// Add or remove a side for a day, and remember the pairing for next time.
function toggleSide(key, ref) {
  const mainId = state.plan[key];
  if (!mealById(mainId)) return;
  const list = state.sides[key] || [];
  const pairs = state.pairs[mainId] || (state.pairs[mainId] = {});
  if (list.includes(ref)) {
    state.sides[key] = list.filter((x) => x !== ref);
    if (!state.sides[key].length) delete state.sides[key];
    if (pairs[ref] > 1) pairs[ref]--;
    else delete pairs[ref];
    if (!Object.keys(pairs).length) delete state.pairs[mainId];
  } else {
    state.sides[key] = [...list, ref];
    pairs[ref] = (pairs[ref] || 0) + 1;
  }
  save();
}

// Set a day's main. A new main starts with its usual side, if it has one.
function setMain(key, mainId) {
  if (state.plan[key] === mainId) return;
  delete state.sides[key];
  state.plan[key] = mainId;
  const usual = Object.entries(state.pairs[mainId] || {})
    .filter(([ref]) => sideByRef(ref) && !state.hiddenSides.includes(ref))
    .sort((a, b) => b[1] - a[1])[0];
  save();
  if (usual) toggleSide(key, usual[0]);
}

function clearDay(key, value) {
  delete state.sides[key];
  if (value) state.plan[key] = value;
  else delete state.plan[key];
  save();
}

$('#pickBody').addEventListener('click', (e) => {
  const dlg = $('#pickDialog');
  const key = dlg.dataset.key;
  const view = e.target.closest('[data-view]');
  if (view) {
    const ref = view.dataset.view;
    if (ref.startsWith('s:')) openRecipe(null, sideByRef(ref), () => saveStarterSide(ref));
    else openRecipe(ref);
    return;
  }
  const side = e.target.closest('[data-side]');
  if (side) {
    toggleSide(key, side.dataset.side);
    renderSidePicker(key);
    renderWeek();
    return;
  }
  const b = e.target.closest('[data-pick]');
  if (!b) return;
  const v = b.dataset.pick;
  if (v === '__cancel' || v === '__done') { dlg.close(); return; }
  if (v === '__back') { openPicker(key, 'main'); return; }
  if (v === '__sides') { openPicker(key, 'sides'); return; }
  if (v === '__findside') {
    const info = mainSummary(mealById(state.plan[key]));
    openFind(SIDE_SEARCH[info.cuisine], { sides: true });
    return;
  }
  if (v === '__clear' || v === '__out') {
    clearDay(key, v === '__out' ? '__out' : '');
    renderWeek();
    dlg.close();
    return;
  }
  let pick = v;
  if (v === '__random') {
    const list = mains();
    if (!list.length) { toast('Add some meals first'); return; }
    // Prefer meals not already planned this week.
    const planned = new Set(Object.values(state.plan));
    const fresh = list.filter((m) => !planned.has(m.id));
    const pool = fresh.length ? fresh : list;
    pick = pool[Math.floor(Math.random() * pool.length)].id;
    toast(`🎲 ${mealById(pick).name}`);
  }
  setMain(key, pick);
  renderWeek();
  openPicker(key, 'sides'); // next: what goes with it
});

/* ================= Meals: library ================= */
const MEAL_FIELDS = ['name', 'kind', 'cuisine', 'protein', 'ingredients', 'steps', 'time', 'servings', 'url', 'notes', 'image'];
const lines = (s) => (s || '').split('\n').map((x) => x.trim()).filter(Boolean);

// Each row carries a cuisine tag for a quick glance, except in lists already
// grouped by cuisine and for dishes with no particular cuisine.
function mealRow(m, showCuisine = true) {
  const c = showCuisine ? cuisineOf(m) : 'general';
  const tag = c === 'general' ? '' : ` <span class="tag tag-${c}">${esc(CUISINES[c])}</span>`;
  let meta = '';
  let planned = '';
  if (!isSide(m) && !String(m.id).startsWith('s:')) {
    const prot = proteinsOf(m).map((p) => PROTEINS[p].label);
    meta = [prot.join(', '), m.time].filter(Boolean).join(' · ');
    const key = Object.keys(state.plan).sort().find((k) => state.plan[k] === m.id);
    if (key) {
      const [y, mo, da] = key.split('-').map(Number);
      planned = `<span class="planned"><span class="led on"></span>${new Date(y, mo - 1, da).toLocaleDateString(undefined, { weekday: 'short' })}</span>`;
    }
  }
  return `<li class="swipe-row" data-id="${esc(m.id)}">
    <button class="swipe-edit" data-edit tabindex="-1" aria-label="Edit ${esc(m.name)}">Edit</button>
    <button class="swipe-del" data-del tabindex="-1" aria-label="Delete ${esc(m.name)}">Delete</button>
    <button class="meal-btn" data-id="${esc(m.id)}" aria-label="Rename ${esc(m.name)}">
      <span class="meal-main"><strong>${esc(m.name)}${tag}</strong>${meta ? `<small>${esc(meta)}</small>` : ''}</span>${planned}
    </button>
  </li>`;
}

// Search box above a list: every word typed must appear in the name
// (ignores case and accents, so "creme" finds "Crème brûlée").
const fold = (s) => (s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
function nameFilter(input) {
  const words = fold(input.value).split(/\s+/).filter(Boolean);
  return (m) => words.every((w) => fold(m.name).includes(w));
}
const noMatch = (input, sides) => `<li class="empty">Nothing matches “${esc(input.value.trim())}”.
  <button type="button" class="link-btn" data-findq="${sides ? 'side' : 'meal'}">Search recipe sites</button></li>`;

const byName = (a, b) => a.name.localeCompare(b.name, undefined, { sensitivity: 'base' });

// My Meals list: A–Z, grouped by cuisine, or newest first (meals are added to the end).
function renderMealList() {
  const input = $('#mealFilter');
  const all = mains();
  const sort = state.mealSort || 'az';
  $$('#mealSort button').forEach((b) => b.setAttribute('aria-selected', b.dataset.sort === sort));
  const match = nameFilter(input);
  const shown = sort === 'new' ? all.filter(match).reverse() : all.filter(match).sort(byName);
  const html = sort === 'cuisine'
    ? groupedHtml(shown, cuisineOf, Object.keys(CUISINES), (k) => (k === 'general' ? 'Other' : CUISINES[k]), true)
    : shown.map((m) => mealRow(m)).join('');
  $('#mealList').innerHTML = html
    || (all.length ? noMatch(input, false) : '<li class="empty">No meals yet. Import a recipe or add one yourself.</li>');
  const n = all.filter(match).length;
  $('#mealList').dataset.legend = `${n} ${n === 1 ? 'meal' : 'meals'}`;
  openRow = null;
}

// The Sides tab list, sorted A–Z, grouped by cuisine or type, or yours first.
const SIDE_TYPE_HEADS = { starch: 'Starches', veg: 'Veggies', salad: 'Salads', bread: 'Breads' };

// byCuisine: the groups are cuisines, so headings take their cuisine's tag
// color and rows skip the (repeated) cuisine tag.
function groupedHtml(sides, keyOf, order, headOf, byCuisine = false) {
  const showCuisine = !byCuisine;
  return order.map((k) => {
    const group = sides.filter((x) => keyOf(x) === k);
    const cls = byCuisine ? ` cuisine-head tag-${k}` : '';
    return group.length ? `<li class="list-head${cls}"><span>${headOf(k)}</span></li>${group.map((x) => mealRow(x, showCuisine)).join('')}` : '';
  }).join('');
}

function renderSideList() {
  const input = $('#sideFilter');
  const match = nameFilter(input);
  const allSaved = state.meals.filter(isSide);
  const allStarters = starterSides();
  const sort = state.sideSort || 'az';
  $$('#sideSort button').forEach((b) => b.setAttribute('aria-selected', b.dataset.sort === sort));
  const shown = allSaved.concat(allStarters).filter(match).sort(byName);
  let html;
  if (sort === 'mine') {
    html = groupedHtml(shown, (x) => (x.starter ? 'starter' : 'mine'), ['mine', 'starter'],
      (k) => (k === 'mine' ? 'Your sides' : 'Starter sides'));
  } else if (sort === 'cuisine') {
    html = groupedHtml(shown, cuisineOf, Object.keys(CUISINES),
      (k) => (k === 'general' ? 'Goes with anything' : CUISINES[k]), true);
  } else if (sort === 'type') {
    html = groupedHtml(shown, sideTypeOf, Object.keys(SIDE_TYPES),
      (k) => `${SIDE_TYPES[k].icon} ${SIDE_TYPE_HEADS[k]}`);
  } else {
    html = shown.map((x) => mealRow(x)).join('');
  }
  $('#sideList').innerHTML = html
    || (allSaved.length + allStarters.length ? noMatch(input, true)
      : '<li class="empty">No sides yet. Import a recipe or add one yourself.</li>');
  $('#sideList').dataset.legend = `${shown.length} ${shown.length === 1 ? 'side' : 'sides'}`;
  const n = state.hiddenSides.length;
  $('#sidesHidden').innerHTML = n
    ? `<button id="restoreSides" class="link-btn">Bring back ${n} deleted starter side${n === 1 ? '' : 's'}</button>` : '';
  openRow = null;
}

// Sort switches above the meal and side lists.
for (const [id, key, render] of [['#mealSort', 'mealSort', renderMealList], ['#sideSort', 'sideSort', renderSideList]]) {
  $(id).addEventListener('click', (e) => {
    const b = e.target.closest('button[data-sort]');
    if (!b) return;
    state[key] = b.dataset.sort;
    save();
    render();
  });
}

$('#newMealBtn').addEventListener('click', () => openMealEditor(null));
$('#mealFilter').addEventListener('input', renderMealList);
$('#sideFilter').addEventListener('input', renderSideList);
$('#newSideBtn').addEventListener('click', () => openMealEditor(null, { kind: 'side' }));
$('#sidesHidden').addEventListener('click', (e) => {
  if (!e.target.closest('#restoreSides')) return;
  state.hiddenSides = [];
  save();
  renderMeals();
  toast('Starter sides are back');
});

// Delete a starter side: it's built in, so hide it (with undo).
function hideStarterSide(ref) {
  const side = sideByRef(ref);
  if (!side || state.hiddenSides.includes(ref)) return;
  const oldSides = JSON.parse(JSON.stringify(state.sides));
  state.hiddenSides.push(ref);
  for (const [k, refs] of Object.entries(state.sides)) {
    state.sides[k] = refs.filter((r) => r !== ref);
    if (!state.sides[k].length) delete state.sides[k];
  }
  save();
  renderMeals();
  toast(`Deleted “${side.name}”`, 'Undo', () => {
    state.hiddenSides = state.hiddenSides.filter((r) => r !== ref);
    state.sides = oldSides;
    save();
    renderMeals();
  });
}

// Delete with a few seconds to undo (instead of an "are you sure?" pop-up).
function deleteMeal(id) {
  const idx = state.meals.findIndex((m) => m.id === id);
  if (idx < 0) return;
  const [meal] = state.meals.splice(idx, 1);
  const planned = Object.entries(state.plan).filter(([, v]) => v === id);
  const oldSides = JSON.parse(JSON.stringify(state.sides));
  for (const [k] of planned) { delete state.plan[k]; delete state.sides[k]; }
  for (const [k, refs] of Object.entries(state.sides)) {
    state.sides[k] = refs.filter((r) => r !== id);
    if (!state.sides[k].length) delete state.sides[k];
  }
  save();
  renderMeals();
  refreshWheel();
  toast(`Deleted “${meal.name}”`, 'Undo', () => {
    state.meals.splice(Math.min(idx, state.meals.length), 0, meal);
    for (const [k, v] of planned) if (!state.plan[k]) state.plan[k] = v;
    for (const [k, refs] of Object.entries(oldSides)) if (state.plan[k]) state.sides[k] = refs;
    save();
    renderMeals();
    refreshWheel();
  });
}

/* --- Swipe left on a meal to reveal Delete, right to reveal Edit --- */
const SWIPE_W = 88;      // width of the Delete and Edit buttons
let openRow = null;      // the row currently showing Delete
let swipe = null;        // the swipe in progress
let swallowClick = false;

function setRowX(row, x, animate) {
  const front = row.querySelector('.meal-btn');
  front.style.transition = animate ? 'transform .22s ease' : 'none';
  front.style.transform = x ? `translateX(${x}px)` : '';
  row.dataset.x = x;
}
function closeOpenRow() {
  if (openRow) setRowX(openRow, 0, true);
  openRow = null;
}

function onSwipeDown(e) {
  const row = e.target.closest('.swipe-row');
  if (!row || e.target.closest('[data-del], [data-edit], .rename-input')) return;
  // (An open row elsewhere is closed by the document-level handler below.)
  swipe = {
    row, pointerId: e.pointerId, x0: e.clientX, y0: e.clientY,
    base: Number(row.dataset.x) || 0, active: false,
  };
}

function onSwipeMove(e) {
  if (!swipe || e.pointerId !== swipe.pointerId) return;
  const dx = e.clientX - swipe.x0;
  const dy = e.clientY - swipe.y0;
  if (!swipe.active) {
    if (Math.abs(dx) > 8 && Math.abs(dx) > Math.abs(dy) * 1.2) swipe.active = true;
    else if (Math.abs(dy) > 10) { swipe = null; return; } // it's a scroll
    else return;
  }
  let x = swipe.base + dx;
  if (x < -SWIPE_W) x = -SWIPE_W + (x + SWIPE_W) * 0.3; // rubber-band past the button
  if (x > SWIPE_W) x = SWIPE_W + (x - SWIPE_W) * 0.3;
  setRowX(swipe.row, x, false);
}

function endSwipe() {
  if (!swipe) return;
  const { row, active } = swipe;
  swipe = null;
  if (!active) return;
  swallowClick = true; // a swipe shouldn't also count as a tap
  setTimeout(() => { swallowClick = false; }, 400);
  const x = Number(row.dataset.x) || 0;
  const snap = x < -SWIPE_W / 2 ? -SWIPE_W : x > SWIPE_W / 2 ? SWIPE_W : 0;
  setRowX(row, snap, true);
  openRow = snap ? row : null;
}
function onListClick(e) {
  const del = e.target.closest('[data-del]');
  if (del) {
    const id = del.closest('.swipe-row').dataset.id;
    if (id.startsWith('s:')) hideStarterSide(id);
    else deleteMeal(id);
    return;
  }
  const edit = e.target.closest('[data-edit]');
  if (edit) {
    closeOpenRow();
    const id = edit.closest('.swipe-row').dataset.id;
    if (id.startsWith('s:')) openMealEditor(null, { ...sideByRef(id), from: id }); // saves as your copy
    else openMealEditor(id);
    return;
  }
  const b = e.target.closest('.meal-btn');
  if (!b || swallowClick) return;
  if (openRow) { closeOpenRow(); return; } // tap closes an open row first
  startRename(b.closest('.swipe-row'));
}

for (const list of [$('#mealList'), $('#sideList')]) {
  list.addEventListener('pointerdown', onSwipeDown);
  list.addEventListener('pointermove', onSwipeMove);
  list.addEventListener('pointerup', endSwipe);
  list.addEventListener('pointercancel', endSwipe);
  list.addEventListener('click', onListClick);
}

// Tapping anywhere else closes an open row, and that tap does nothing else.
document.addEventListener('pointerdown', (e) => {
  if (openRow && !openRow.contains(e.target)) {
    closeOpenRow();
    swallowClick = true;
    setTimeout(() => { swallowClick = false; }, 400);
  }
});

// Tap a name in the list to rename it right there. Enter or tapping away saves; Esc cancels.
function startRename(row) {
  const id = row.dataset.id;
  const item = sideByRef(id);
  if (!item) return;
  const input = document.createElement('input');
  input.className = 'rename-input';
  input.value = item.name;
  input.setAttribute('aria-label', `Rename ${item.name}`);
  input.enterKeyHint = 'done';
  row.classList.add('renaming');
  row.appendChild(input);
  input.focus();
  input.select();
  let done = false;
  const finish = (keep) => {
    if (done) return;
    done = true;
    const name = input.value.trim();
    if (keep && name && name !== item.name) renameItem(id, name);
    else { input.remove(); row.classList.remove('renaming'); }
    if (refreshLater) refreshViews();
  };
  input.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') { e.preventDefault(); finish(true); }
    else if (e.key === 'Escape') { e.preventDefault(); finish(false); }
  });
  input.addEventListener('blur', () => finish(true));
}

function renameItem(id, name) {
  if (id.startsWith('s:')) { saveStarterSide(id, { name }); return; } // starters become your own copy
  const m = mealById(id);
  if (!m) { renderMeals(); return; } // deleted on the other phone meanwhile
  m.name = name;
  save();
  renderMeals();
  refreshWheel();
  const pick = $('#pickDialog');
  if (pick.open) openPicker(pick.dataset.key, pick.dataset.screen);
}

let mealEdited = false; // something was changed in the open meal editor
// `draft` pre-fills a new (unsaved) meal, e.g. from an imported recipe.
function openMealEditor(id, draft = null) {
  const m = id ? mealById(id) : draft;
  const form = $('#mealForm');
  form.reset();
  form.dataset.id = id || '';
  form.dataset.from = (!id && m && m.from) || ''; // editing a starter side
  const side = isSide(m);
  $('#mealTitle').textContent = id || form.dataset.from ? (side ? 'Edit side' : 'Edit meal')
    : draft && draft.name ? 'Check & save recipe' : side ? 'New side' : 'New meal';
  for (const f of MEAL_FIELDS) form.elements[f].value = (m && m[f]) || '';
  updateAutoCuisine();
  mealEdited = !id && !!(m && m.name); // an imported recipe isn't saved yet either
  $('#mealDelete').hidden = !id;
  $('#mealDialog').showModal();
  $('#mealDialog').scrollTop = 0;
}

// The "Auto" cuisine choice shows what the app guessed from the name and ingredients.
function updateAutoCuisine() {
  const f = $('#mealForm').elements;
  const guess = guessCuisine({ name: f.name.value, ingredients: f.ingredients.value });
  f.cuisine.options[0].textContent = `Auto: ${CUISINES[guess]}`;
  const prot = guessProteins({ name: f.name.value, ingredients: f.ingredients.value });
  f.protein.options[0].textContent = `Auto: ${prot.length ? prot.map((k) => PROTEINS[k].label.replace(/^\S+ /, '')).join(', ') : 'none found'}`;
  $('#proteinField').hidden = f.kind.value === 'side'; // sides aren't on the wheel
}
$('#mealForm').addEventListener('input', (e) => {
  mealEdited = true;
  if (['name', 'ingredients', 'kind'].includes(e.target.name)) updateAutoCuisine();
});

$('#mealForm').addEventListener('submit', (e) => {
  e.preventDefault();
  const form = e.target;
  const name = form.elements.name.value.trim();
  if (!name) return;
  const data = {};
  for (const f of MEAL_FIELDS) data[f] = form.elements[f].value.trim();
  if (data.url && !/^https?:\/\//i.test(data.url)) data.url = 'https://' + data.url;
  let id = form.dataset.id;
  if (id) Object.assign(mealById(id), data);
  else if (form.dataset.from) {
    $('#mealDialog').close();
    saveStarterSide(form.dataset.from, data);
    refreshWheel();
    return;
  } else {
    id = uid();
    state.meals.push({ id, ...data });
    toast(isSide(data) ? 'Side saved' : 'Meal saved');
  }
  save();
  $('#mealDialog').close();
  renderMeals();
  refreshWheel();
  const pick = $('#pickDialog');
  if (pick.open) openPicker(pick.dataset.key, pick.dataset.screen);
});

/* ================= Recipe view ================= */
// Show a saved meal, or (with preview) a search result that isn't saved yet.
// onAdd: what "+ Add to My Meals" does for a preview.
let recipeOnAdd = null;
function openRecipe(id, preview = null, onAdd = null) {
  const m = preview || mealById(id);
  if (!m) return;
  const kind = isSide(m) ? `${SIDE_TYPES[sideTypeOf(m)].icon} Side` : 'Main';
  const cuisine = cuisineOf(m);
  const meta = [
    `${kind}${cuisine === 'general' ? '' : ` · ${CUISINES[cuisine]}`}`,
    m.time && `⏱ ${esc(m.time)}`, m.servings && `🍽 ${esc(m.servings)}`,
  ].filter(Boolean).join(' · ');
  const ing = lines(m.ingredients);
  const steps = lines(m.steps);
  let host = '';
  try { host = m.url ? new URL(m.url).hostname.replace(/^www\./, '') : ''; } catch (e) { /* bad url */ }

  const stepsHtml = [];
  let open = false;
  for (const s of steps) {
    if (s.startsWith('## ')) {
      if (open) { stepsHtml.push('</ol>'); open = false; }
      stepsHtml.push(`<h5>${esc(s.slice(3))}</h5>`);
    } else {
      if (!open) { stepsHtml.push('<ol class="steps">'); open = true; }
      stepsHtml.push(`<li>${esc(s)}</li>`);
    }
  }
  if (open) stepsHtml.push('</ol>');

  $('#recipeBody').innerHTML = `
    ${m.image ? `<img class="recipe-img" src="${esc(m.image)}" alt="" referrerpolicy="no-referrer" onerror="this.remove()">` : ''}
    <h3>${esc(m.name)}</h3>
    ${meta ? `<p class="recipe-meta">${meta}</p>` : ''}
    <h4>Ingredients</h4>
    ${ing.length ? `<ul class="ingredients">${ing.map((x) => `<li>${esc(x)}</li>`).join('')}</ul>` : '<p class="footnote">None listed.</p>'}
    ${steps.length ? `<h4>Steps</h4>${stepsHtml.join('')}` : ''}
    ${m.notes ? `<h4>Notes</h4><p class="recipe-notes">${esc(m.notes)}</p>` : ''}
    ${host ? `<p><a class="btn" href="${esc(m.url)}" target="_blank" rel="noopener">View on ${esc(host)} ↗</a></p>` : ''}`;
  $('#recipeDialog').dataset.id = id || '';
  $('#recipeEdit').hidden = !!preview;
  recipeOnAdd = onAdd;
  $('#recipeAdd').hidden = !onAdd;
  $('#recipeAdd').textContent = isSide(m) ? '+ Add to my sides' : '+ Add to My Meals';
  $('#recipeDone').textContent = preview ? 'Close' : 'Done';
  $('#recipeDone').classList.toggle('primary', !preview);
  $('#recipeDialog').showModal();
  $('#recipeDialog').scrollTop = 0;
  $('#wakeNote').hidden = !wakeLock;
  keepScreenOn();
}

$('#recipeEdit').addEventListener('click', () => {
  const id = $('#recipeDialog').dataset.id;
  $('#recipeDialog').close();
  openMealEditor(id);
});

/* ================= Find & import recipes ================= */
// The relay is a tiny free Cloudflare Worker (see relay/worker.js).
const RELAY_URL = location.hostname === 'localhost'
  ? 'http://127.0.0.1:8787'
  : 'https://dinner-spinner-relay.dinnerspinner.workers.dev';

/* --- Search favorite recipe sites (through the relay) --- */
const SEARCH_SITES = [
  { id: 'smittenkitchen', name: 'Smitten Kitchen' },
  { id: 'recipetineats', name: 'RecipeTin Eats' },
  { id: 'bonappetit', name: 'Bon Appétit' },
  { id: 'kingarthur', name: 'King Arthur' },
];

// Filters are plain rules: they read each recipe's ingredients, steps and tags.
const FILTERS = {
  site: SEARCH_SITES.map((x) => ({ id: x.id, label: x.name })),
  diet: [
    { id: 'vegetarian', label: 'Vegetarian' },
    { id: 'vegan', label: '🥕 Vegan' },
  ],
  method: [
    // query: words added to the site search. re: what the recipe must mention.
    // inSteps: also look in the steps (only for appliances you can't use by accident).
    { id: 'slowcooker', label: 'Slow cooker', query: 'slow cooker', re: /slow[- ]?cooker|crock[- ]?pot/i, inSteps: true },
    { id: 'instantpot', label: 'Instant Pot', query: 'instant pot', re: /instant[- ]?pot|pressure[- ]cook/i, inSteps: true },
    { id: 'airfryer', label: 'Air fryer', query: 'air fryer', re: /air[- ]?fr(y|ie)/i, inSteps: true },
    { id: 'sheetpan', label: 'Sheet pan', query: 'sheet pan', re: /sheet[- ]pan|tray ?bake/i },
    { id: 'onepot', label: 'One pot', query: 'one pot', re: /one[- ](pot|pan|skillet)/i },
    { id: 'grill', label: 'Grill', query: 'grilled', re: /grill/i },
  ],
};
const FILTER_GROUPS = [['site', 'Site'], ['diet', 'Diet'], ['method', 'Method']];

const MEAT_RE = /\b(chicken|beef|pork|bacon|hams?|prosciutto|pancetta|guanciale|sausages?|chorizo|salami|pepperoni|mortadella|lamb|veal|venison|turkey|duck|goose|rabbit|steaks?|brisket|short ribs?|spare ?ribs?|baby back|meatballs?|ground meat|lard|sirloin|rib[- ]?eye|flank|chuck|ground round|poultry|(cornish|game) hens?|mutton|gelatine?|bone broth|anchov(y|ies)|fish|salmon|tuna|cod|halibut|trout|sardines?|mackerel|tilapia|snapper|haddock|swordfish|mahi|sea bass|branzino|shrimps?|prawns?|crab|lobsters?|scallops?|clams?|mussels?|oysters?|squid|calamari|octopus|caviar|roe|bonito|dashi|worcestershire)\b/i;
// Meat-free versions of meaty words, removed before checking. A choice such as
// "vegetable or chicken broth" counts as meat-free, whichever way round it's written.
const VEG_SWAPS = /\b(vegetarian|vegan|plant[- ]based|meatless|veggie|imitation|vegetable|mushroom|cauliflower|tofu|beyond|impossible)\s+(\w+\s+)?(sausages?|bacon|chicken|burgers?|steaks?|meatballs?|broth|stock|fish sauce|worcestershire)\b|\b(chicken|beef|turkey|fish)\s+(or|and\/or|\/)\s*(vegetable|veggie|mushroom)\s+(broth|stock)\b/gi;
const ANIMAL_RE = /\b(milk|buttermilk|butter|ghee|cream|cr[eè]me fra[iî]che|sour cream|half-and-half|cheeses?|parmesan|parmigiano|pecorino|mozzarella|burrata|ricotta|feta|cheddar|gruy[eè]re|gouda|brie|halloumi|mascarpone|paneer|queso|cotija|yogh?urt|kefir|eggs?|yolks?|egg whites?|honey|whey|mayonnaise|mayo|aioli)\b/i;
// Plant-based versions of dairy words, removed before the vegan check.
const PLANT_OK = /\b(coconut|oat|almond|soy|cashew|rice|plant|non-?dairy|dairy-free|vegan|peanut|nut|seed|sunflower|cocoa|shea|apple)[- ](milk|butter|cream|yogh?urt|cheese|mayo(nnaise)?)\b|cream of tartar|butter (beans?|lettuce)/gi;

function passesDiet(diet, ingredients) {
  let t = ingredients.toLowerCase().replace(VEG_SWAPS, ' ');
  if (MEAT_RE.test(t)) return false;
  if (diet === 'vegan') {
    t = t.replace(PLANT_OK, ' ');
    if (ANIMAL_RE.test(t)) return false;
  }
  return true;
}

const STOP_WORDS = new Set(['and', 'with', 'the', 'for', 'recipe', 'recipes', 'easy', 'best', 'dinner', 'quick', 'simple']);
const queryWords = (q) => q.toLowerCase().split(/[^a-z0-9]+/)
  .filter((w) => w.length > 2 && !STOP_WORDS.has(w))
  .map((w) => (w.length > 4 ? w.replace(/(es|s)$/, '') : w));

// Recipe sites tag sides with a category like "Side Dish".
const SIDE_TAG_RE = /\bside dish(es)?\b|\bsides?\b/i;
let findSides = false; // searching for a side to go with a main

function recipeMatches(r, words, f) {
  const facts = r.facts || {};
  const about = `${r.name}\n${facts.tags || ''}`.toLowerCase();
  const hay = `${about}\n${r.ingredients}`.toLowerCase();
  if (findSides && !(SIDE_TAG_RE.test(facts.tags || '') || /salad|slaw/.test(r.name.toLowerCase()))) return false;
  if (!words.every((w) => hay.includes(w))) return false;
  if (f.diet && !passesDiet(f.diet, r.ingredients)) return false;
  const method = FILTERS.method.find((m) => m.id === f.method);
  if (method && !method.re.test(method.inSteps ? `${about}\n${r.steps}` : about)) return false;
  return true;
}

async function relayJson(params) {
  const res = await fetch(`${RELAY_URL}/?${new URLSearchParams(params)}`);
  const data = await res.json();
  if (!res.ok || data.error) throw new Error(data.error || 'Request failed');
  return data;
}

const recipeCache = new Map(); // url -> Promise<recipe | null>
function getRecipe(url) {
  if (!recipeCache.has(url)) {
    recipeCache.set(url, relayJson({ url }).then(recipeFromPage).catch(() => null));
  }
  return recipeCache.get(url);
}

let searchRun = 0;
let found = []; // { recipe, site } shown in the results list

function renderFilters() {
  const f = state.findFilters;
  const keep = $$('#findFilters .filter-row').map((r) => r.scrollLeft);
  $('#findFilters').innerHTML = FILTER_GROUPS.map(([group, title]) => `
    <div class="filter-row"><span class="filter-title">${title}</span>
      ${FILTERS[group].map((x) => `<button type="button" class="chip" data-group="${group}" data-id="${x.id}"
        aria-pressed="${f[group] === x.id}">${esc(x.label)}</button>`).join('')}
    </div>`).join('');
  // Keep each row where it was scrolled, and make sure the picked chip is in view.
  $$('#findFilters .filter-row').forEach((row, i) => {
    row.scrollLeft = keep[i] || 0;
    const on = $('.chip[aria-pressed="true"]', row);
    if (!on) return;
    const left = on.offsetLeft - 76; // just right of the row title
    if (on.offsetLeft + on.offsetWidth > row.scrollLeft + row.clientWidth || left < row.scrollLeft) {
      row.scrollLeft = Math.max(0, left);
    }
  });
}

$('#findFilters').addEventListener('click', (e) => {
  const b = e.target.closest('.chip');
  if (!b) return;
  const f = state.findFilters;
  f[b.dataset.group] = f[b.dataset.group] === b.dataset.id ? '' : b.dataset.id;
  save();
  renderFilters();
  runSearch(); // rerun with the new filters
});

const findStatus = (t) => { $('#findStatus').textContent = t; };

const isSaved = (url) => state.meals.some((m) => m.url && m.url === url);

function resultHtml(item, i) {
  const r = item.recipe;
  const meta = [item.site.name, r.time && `⏱ ${r.time}`].filter(Boolean).join(' · ');
  const saved = isSaved(r.url);
  return `<li data-i="${i}">
    <button class="result-main" data-preview>
      ${r.image ? `<img src="${esc(r.image)}" alt="" loading="lazy" referrerpolicy="no-referrer" onerror="this.replaceWith(Object.assign(document.createElement('span'),{className:'result-noimg',textContent:'🍽'}))">` : '<span class="result-noimg">🍽</span>'}
      <span class="result-text"><strong>${esc(r.name)}</strong><small>${esc(meta)}</small></span>
    </button>
    <button class="result-add${saved ? ' added' : ''}" data-add ${saved ? 'disabled' : ''} aria-label="Add ${esc(r.name)} to My Meals">${saved ? '✓' : '+'}</button>
  </li>`;
}

async function runSearch() {
  const run = ++searchRun;
  const q = $('#findInput2').value.trim();
  const f = state.findFilters;
  const method = FILTERS.method.find((m) => m.id === f.method);
  let query = [q, method && method.query].filter(Boolean).join(' ');
  if (!query && f.diet) query = f.diet;

  found = [];
  $('#findResults').innerHTML = '';
  const mq = encodeURIComponent(q || query);
  $('#findMilk').href = `https://www.177milkstreet.com/search?q=${mq}`;
  $('#findNyt').href = `https://cooking.nytimes.com/search?q=${mq}`;
  $('#findSerious').href = `https://www.seriouseats.com/search?q=${mq}`;
  if (!query) { findStatus('Type what you’re in the mood for, like “chicken thighs” or “soup”.'); return; }
  if (!navigator.onLine) { findStatus('You’re offline. Try again when you have a connection.'); return; }

  // One site picked: ask it for more, since it fills the whole list.
  const sites = f.site ? SEARCH_SITES.filter((x) => x.id === f.site) : SEARCH_SITES;
  findStatus(sites.length === 1 ? `Searching ${sites[0].name}…` : 'Searching your recipe sites…');
  const words = findSides ? [] : queryWords(q); // side searches match on the "side dish" tag instead
  const per = sites.length === 1 ? 25 : f.diet || f.method ? 15 : 8;
  let failed = 0;
  const lists = await Promise.all(sites.map((site) =>
    relayJson({ search: query, site: site.id, n: per })
      .then((d) => d.results.map((r) => ({ ...r, site })))
      .catch(() => { failed++; return []; })));
  if (run !== searchRun) return;

  // Take one from each site in turn so no single site crowds the list.
  const queue = [];
  const seen = new Set();
  for (let i = 0; i < per; i++) {
    for (const list of lists) {
      const c = list[i];
      if (!c || seen.has(c.url)) continue;
      seen.add(c.url);
      if (f.diet && MEAT_RE.test(c.title)) continue; // skip obvious misses without fetching
      queue.push(c);
    }
  }
  if (failed === sites.length) { findStatus('Couldn’t reach the recipe service. Check your connection and try again.'); return; }
  if (!queue.length) { findStatus('No recipes found. Try different words or fewer filters.'); return; }

  const MAX_SHOWN = 30;
  let checked = 0;
  const total = queue.length;
  const progress = () => findStatus(`Checking recipes… ${checked} of ${total}` + (found.length ? ` · ${found.length} found` : ''));
  progress();
  async function worker() {
    while (queue.length && found.length < MAX_SHOWN) {
      const c = queue.shift();
      const recipe = await getRecipe(c.url);
      if (run !== searchRun) return;
      checked++;
      if (recipe && recipeMatches(recipe, words, f)) {
        found.push({ recipe, site: c.site });
        $('#findResults').insertAdjacentHTML('beforeend', resultHtml(found[found.length - 1], found.length - 1));
      }
      progress();
    }
  }
  await Promise.all(Array.from({ length: 6 }, worker));
  if (run !== searchRun) return;
  findStatus(found.length
    ? `${found.length} recipe${found.length === 1 ? '' : 's'}. Tap one to read it, or + to add it.`
    : 'No matches. Try different words or fewer filters.');
}

function addFoundRecipe(i) {
  const item = found[i];
  if (!item || isSaved(item.recipe.url)) return;
  const meal = { id: uid() };
  for (const k of MEAL_FIELDS) meal[k] = item.recipe[k] || '';
  if (findSides) meal.kind = 'side';
  state.meals.push(meal);
  save();
  renderMeals();
  refreshWheel();
  const li = $(`#findResults li[data-i="${i}"]`);
  if (li) li.outerHTML = resultHtml(item, i);
  toast(`Added ${meal.name}`);
}

// Side searches ask the sites for side dishes.
const sideQuery = (q) => (!q || /\bsides?\b/i.test(q) ? q || 'side dish' : `${q} side dish`);

function openFind(q, opts = {}) {
  findSides = !!opts.sides;
  // Forget a saved Site filter for a site that's no longer searchable.
  if (!SEARCH_SITES.some((x) => x.id === state.findFilters.site)) state.findFilters.site = '';
  if (findSides) q = sideQuery(q);
  $('#findInput2').value = q;
  $('#findDialog').showModal();
  renderFilters(); // after opening, so chips have a size to scroll to
  $('#findDialog').scrollTop = 0;
  runSearch();
  document.activeElement?.blur(); // don't let showModal() bring the keyboard back
}

// "Find online" searches the recipe sites for what's typed in the search box above the list.
function findFromBox(sides) {
  const input = $(sides ? '#sideFilter' : '#mealFilter');
  const q = input.value.trim();
  if (!q && !sides) { input.focus(); toast('Type what you want, then tap Find online'); return; }
  input.blur();
  openFind(q, sides ? { sides: true } : {});
}
$('#findBtn').addEventListener('click', () => findFromBox(false));
$('#findSideBtn').addEventListener('click', () => findFromBox(true));
for (const id of ['#mealList', '#sideList']) {
  $(id).addEventListener('click', (e) => {
    const b = e.target.closest('[data-findq]');
    if (b) findFromBox(b.dataset.findq === 'side');
  });
}

$('#findDialog').addEventListener('close', () => {
  searchRun++;
  const pick = $('#pickDialog');
  if (pick.open) openPicker(pick.dataset.key, pick.dataset.screen); // show sides you just added
});

$('#findResults').addEventListener('click', (e) => {
  const li = e.target.closest('li[data-i]');
  if (!li) return;
  const i = Number(li.dataset.i);
  if (e.target.closest('[data-add]')) addFoundRecipe(i);
  else if (e.target.closest('[data-preview]') && found[i]) {
    openRecipe(null, found[i].recipe, isSaved(found[i].recipe.url) ? null : () => addFoundRecipe(i));
  }
});

$('#recipeAdd').addEventListener('click', () => {
  if (recipeOnAdd) recipeOnAdd();
  $('#recipeDialog').close();
});

// Save a starter side to My Meals (so you can edit it), and point plans at the saved copy.
function saveStarterSide(ref, changes = null) {
  const x = sideByRef(ref);
  if (!x) return;
  const meal = { id: uid(), sideType: x.sideType, from: ref };
  for (const k of MEAL_FIELDS) meal[k] = x[k] || '';
  meal.notes = '';
  if (changes) Object.assign(meal, changes);
  state.meals.push(meal);
  for (const refs of Object.values(state.sides)) {
    const i = refs.indexOf(ref);
    if (i >= 0) refs[i] = meal.id;
  }
  for (const counts of Object.values(state.pairs)) {
    if (counts[ref]) { counts[meal.id] = (counts[meal.id] || 0) + counts[ref]; delete counts[ref]; }
  }
  save();
  renderMeals();
  const pick = $('#pickDialog');
  if (pick.open) openPicker(pick.dataset.key, pick.dataset.screen);
  toast(`Saved ${meal.name} to your sides`);
}

// "https://site.com/recipe/123/worlds-best-lasagna/" -> "Worlds Best Lasagna"
function nameFromUrl(url) {
  try {
    const parts = new URL(url).pathname.split('/').filter((p) => p && !/^\d+$/.test(p));
    const slug = (parts.pop() || '').replace(/\.[a-z]+$/i, '').replace(/[-_]+/g, ' ').replace(/\b(recipe)\b/gi, '').trim();
    return slug.replace(/\b\w/g, (c) => c.toUpperCase());
  } catch (e) { return ''; }
}

const firstUrl = (text) => ((text || '').match(/https?:\/\/[^\s"'<>]+/i) || [])[0] || '';

let importAsSide = false; // importing from the Sides tab
function openImport(asSide) {
  importAsSide = asSide;
  $('#importForm').reset();
  $('#importStatus').textContent = '';
  setImportBusy(false);
  $('#importDialog').showModal();
}
$('#importBtn').addEventListener('click', () => openImport(false));
$('#importSideBtn').addEventListener('click', () => openImport(true));
// A draft meal from an import, marked as a side when importing from the Sides tab.
const importDraft = (d) => (importAsSide ? { ...d, kind: 'side' } : d);

$('#importPaste').addEventListener('click', async () => {
  try {
    const text = await navigator.clipboard.readText();
    const url = firstUrl(text);
    if (url) $('#importUrl').value = url;
    else $('#importStatus').textContent = 'No link found on your clipboard.';
  } catch (e) {
    $('#importStatus').textContent = 'Couldn’t read the clipboard. Long-press the box and choose Paste.';
  }
});

function setImportBusy(busy) {
  $('#importGo').disabled = busy;
  $('#importGo').textContent = busy ? 'Importing…' : 'Import';
}

$('#importForm').addEventListener('submit', async (e) => {
  e.preventDefault();
  const raw = $('#importUrl').value.trim();
  const url = firstUrl(raw) || (raw && !raw.includes(' ') ? 'https://' + raw.replace(/^\/+/, '') : '');
  if (!url) { $('#importStatus').textContent = 'Paste a recipe link first.'; return; }
  if (!navigator.onLine) { $('#importStatus').textContent = 'You’re offline. Try again when you have a connection.'; return; }

  setImportBusy(true);
  $('#importStatus').textContent = 'Fetching the recipe…';
  try {
    const res = await fetch(`${RELAY_URL}/?url=${encodeURIComponent(url)}`);
    const data = await res.json();
    if (data.blocked) {
      // Some sites refuse automated requests. Start the meal with what we know.
      $('#importDialog').close();
      openMealEditor(null, importDraft({ name: nameFromUrl(url), url }));
      toast('That site blocks importing. Add the ingredients by hand.');
      return;
    }
    if (!res.ok || data.error) throw new Error(data.error || 'Import failed.');
    const recipe = recipeFromPage(data);
    $('#importDialog').close();
    if (recipe) {
      openMealEditor(null, importDraft(recipe));
    } else {
      // No structured recipe on the page: start a meal with what we know.
      openMealEditor(null, importDraft({ name: cleanText(data.title), url: data.url, image: data.image || '' }));
      toast('No recipe data on that page. Fill it in by hand.');
    }
  } catch (err) {
    $('#importStatus').textContent = err.message === 'Failed to fetch'
      ? 'Couldn’t reach the recipe service. Check your connection and try again.'
      : err.message;
  } finally {
    setImportBusy(false);
  }
});

/* --- Reading schema.org recipe data (the standard format recipe sites publish) --- */
function cleanText(s) {
  if (s == null) return '';
  const doc = new DOMParser().parseFromString(String(s), 'text/html');
  return (doc.body.textContent || '').replace(/\s+/g, ' ').trim();
}

function findRecipeNode(node) {
  if (!node || typeof node !== 'object') return null;
  if (Array.isArray(node)) {
    for (const n of node) { const r = findRecipeNode(n); if (r) return r; }
    return null;
  }
  const types = [].concat(node['@type'] || []);
  if (types.some((t) => typeof t === 'string' && t.toLowerCase() === 'recipe')) return node;
  for (const k of ['@graph', 'mainEntity', 'mainEntityOfPage', 'itemListElement']) {
    const r = findRecipeNode(node[k]);
    if (r) return r;
  }
  return null;
}

function flattenSteps(x) {
  if (!x) return [];
  if (typeof x === 'string') return x.split(/\n+/).map(cleanText).filter(Boolean);
  if (Array.isArray(x)) return x.flatMap(flattenSteps);
  if (typeof x === 'object') {
    if (x.itemListElement) {
      const inner = flattenSteps(x.itemListElement);
      return x.name ? [`## ${cleanText(x.name)}`, ...inner] : inner;
    }
    if (x.text) return flattenSteps(x.text);
    if (x.name) return [cleanText(x.name)];
  }
  return [];
}

function isoMinutes(iso) {
  const m = /^P(?:(\d+)D)?(?:T(?:(\d+)H)?(?:(\d+)M)?)?/i.exec(String(iso || '').trim());
  if (!m) return 0;
  return ((Number(m[1]) || 0) * 24 + (Number(m[2]) || 0)) * 60 + (Number(m[3]) || 0);
}

function readDuration(iso) {
  const total = isoMinutes(iso);
  if (!total) return '';
  const h = Math.floor(total / 60);
  const min = total % 60;
  return [h && `${h} hr`, min && `${min} min`].filter(Boolean).join(' ');
}

function readYield(y) {
  const v = [].concat(y || []).map((x) => cleanText(x)).filter(Boolean);
  const words = v.find((x) => /\D/.test(x));
  const pick = words || v[0] || '';
  return /^\d+$/.test(pick) ? `Serves ${pick}` : pick;
}

function readImage(img) {
  const first = [].concat(img || [])[0];
  if (!first) return '';
  return typeof first === 'string' ? first : first.url || first.contentUrl || '';
}

function recipeFromPage(data) {
  let r = null;
  for (const block of data.jsonld || []) {
    try { r = findRecipeNode(JSON.parse(block)); } catch (e) { r = null; }
    if (r) break;
  }
  if (!r) return null;
  const time = readDuration(r.totalTime) ||
    [readDuration(r.prepTime), readDuration(r.cookTime)].filter(Boolean).join(' + ');
  const tags = [].concat(r.keywords || [], r.recipeCategory || [], r.recipeCuisine || [])
    .map(cleanText).join(', ');
  return {
    name: cleanText(r.name) || cleanText(data.title),
    kind: /\bside dish(es)?\b|^sides?$/im.test([].concat(r.recipeCategory || []).map(cleanText).join('\n')) ? 'side' : '',
    ingredients: [].concat(r.recipeIngredient || r.ingredients || []).map(cleanText).filter(Boolean).join('\n'),
    steps: flattenSteps(r.recipeInstructions).join('\n'),
    time,
    servings: readYield(r.recipeYield),
    url: data.url,
    image: readImage(r.image) || data.image || '',
    notes: '',
    // Used by search filters only; not saved with the meal.
    facts: { tags },
  };
}

$('#mealDelete').addEventListener('click', () => {
  $('#mealDialog').close();
  deleteMeal($('#mealForm').dataset.id);
});

/* ================= Shopping list ================= */
function shoppingItems() {
  const map = new Map();
  for (const d of nextDays(7)) {
    const day = dayKey(d);
    const main = mealById(state.plan[day]);
    if (!main) continue;
    for (let line of [main, ...daySides(day)].map((m) => m.ingredients || '').join('\n').split('\n')) {
      line = line.replace(/^[-•*\s]+/, '').trim();
      if (!line) continue;
      const key = line.toLowerCase().replace(/\s*,.*$/, ''); // "Soy sauce, 1 tbsp" and "Soy sauce" are one item
      const entry = map.get(key);
      if (entry) entry.count++;
      else map.set(key, { key, name: line, count: 1 });
    }
  }
  return [...map.values()];
}

// A tick only lasts while something planned still needs that item, so "olive oil" ticked
// this week isn't already ticked next week. In a household, only right after a sync:
// otherwise a meal the other phone just planned (and its ticks) could be cleared by mistake.
const SYNC_FRESH_MS = 60000;
function pruneShopChecked(items) {
  if (sync && (syncing || syncError || !sync.at || Date.now() - sync.at > SYNC_FRESH_MS)) return;
  const keep = new Set(items.map((it) => it.key));
  const stale = Object.keys(state.shopChecked).filter((k) => !keep.has(k));
  if (!stale.length) return;
  for (const k of stale) delete state.shopChecked[k];
  save();
}

function renderShop() {
  const items = shoppingItems();
  pruneShopChecked(items);
  $('#shopList').innerHTML = items.map((it) => `
    <li>
      <label class="check">
        <input type="checkbox" data-key="${esc(it.key)}" ${state.shopChecked[it.key] ? 'checked' : ''}>
        <span class="strike">${esc(it.name)}${it.count > 1 ? ` ×${it.count}` : ''}</span>
      </label>
    </li>`).join('') || '<li class="empty">Plan some meals to build a list.</li>';
}

$('#shopBtn').addEventListener('click', () => {
  renderShop();
  $('#shopDialog').showModal();
  // Get the household's latest, then redraw (which also clears old ticks).
  if (sync) syncNow().then(() => { if ($('#shopDialog').open) renderShop(); });
});
$('#shopList').addEventListener('change', (e) => {
  const k = e.target.dataset.key;
  if (!k) return;
  if (e.target.checked) state.shopChecked[k] = true;
  else delete state.shopChecked[k];
  save();
});
$('#shopReset').addEventListener('click', () => { state.shopChecked = {}; save(); renderShop(); });
$('#shopShare').addEventListener('click', async () => {
  const items = shoppingItems().filter((it) => !state.shopChecked[it.key]);
  if (!items.length) { toast('Nothing left to buy'); return; }
  const text = items.map((it) => `• ${it.name}${it.count > 1 ? ` ×${it.count}` : ''}`).join('\n');
  try {
    if (navigator.share) await navigator.share({ title: 'Shopping list', text });
    else { await navigator.clipboard.writeText(text); toast('Copied to clipboard'); }
  } catch (err) { /* user cancelled share */ }
});

/* ================= Dialog niceties ================= */
$$('dialog').forEach((dlg) => {
  // Tap the dimmed backdrop to close. The sheet's own margins also report the dialog as the
  // target, so check that the tap really landed outside it.
  dlg.addEventListener('click', (e) => {
    if (e.target !== dlg) return;
    const r = dlg.getBoundingClientRect();
    const inside = e.clientX >= r.left && e.clientX <= r.right && e.clientY >= r.top && e.clientY <= r.bottom;
    if (inside || (dlg.id === 'mealDialog' && mealEdited)) return; // typed something: use Save or Cancel
    dlg.close();
  });
});
document.addEventListener('click', (e) => {
  const c = e.target.closest('[data-close]');
  if (c) c.closest('dialog').close();
});

/* ================= Household sync =================
 * Phones in a household share meals, sides, places, the week's plan, pairings and shopping
 * check-offs through the relay (one Durable Object per household code; see relay/worker.js).
 * Sound, sort order, wheel mode and filters stay on each phone.
 *
 * The shared data is flattened to { "meals|<id>": JSON text, "plan|<date>": ..., ... }.
 * `base` is the last copy the server sent. Anything that differs from it was changed on this
 * phone, so only those keys are sent; everything else takes the server's latest value.
 */
const SYNC_KEY = 'dinnerSpinner.sync';
const SYNC_LISTS = ['restaurants', 'places', 'meals'];   // arrays of { id, ... }
const SYNC_MAPS = ['plan', 'sides', 'shopChecked'];       // { key: value }
const SYNC_POLL_MS = 20000;
const CODE_CHARS = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';     // no 0/O or 1/I

let sync = (() => {
  try { return JSON.parse(localStorage.getItem(SYNC_KEY)) || null; } catch (e) { return null; }
})(); // { code, rev, base, at } or null
const saveSync = () => (sync ? localStorage.setItem(SYNC_KEY, JSON.stringify(sync)) : localStorage.removeItem(SYNC_KEY));

function flatten(s) {
  const out = {};
  for (const c of SYNC_LISTS) for (const x of s[c] || []) out[`${c}|${x.id}`] = JSON.stringify(x);
  for (const c of SYNC_MAPS) for (const [k, v] of Object.entries(s[c] || {})) out[`${c}|${k}`] = JSON.stringify(v);
  for (const [m, o] of Object.entries(s.pairs || {})) {
    for (const [r, n] of Object.entries(o)) out[`pairs|${m}|${r}`] = JSON.stringify(n);
  }
  for (const r of s.hiddenSides || []) out[`hiddenSides|${r}`] = 'true';
  return out;
}

// Keys whose value differs between two flat maps: { key: new value, or null if removed }.
function flatDiff(from, to) {
  const out = {};
  for (const k of Object.keys(to)) if (to[k] !== from[k]) out[k] = to[k];
  for (const k of Object.keys(from)) if (!(k in to)) out[k] = null;
  return out;
}
function applyDiff(flat, diff) {
  const out = { ...flat };
  for (const [k, v] of Object.entries(diff)) { if (v === null) delete out[k]; else out[k] = v; }
  return out;
}

// Write a flat map back into state, keeping this phone's order for lists.
function unflattenInto(flat) {
  const lists = Object.fromEntries(SYNC_LISTS.map((c) => [c, new Map()]));
  const maps = Object.fromEntries(SYNC_MAPS.map((c) => [c, {}]));
  const pairs = {};
  const hidden = [];
  for (const [key, v] of Object.entries(flat)) {
    const bar = key.indexOf('|');
    const c = key.slice(0, bar);
    const rest = key.slice(bar + 1);
    let val;
    try { val = JSON.parse(v); } catch (e) { continue; }
    if (lists[c]) lists[c].set(rest, val);
    else if (maps[c]) maps[c][rest] = val;
    else if (c === 'pairs') {
      const [m, r] = rest.split('|');
      (pairs[m] = pairs[m] || {})[r] = val;
    } else if (c === 'hiddenSides') hidden.push(rest);
  }
  for (const c of SYNC_LISTS) {
    const incoming = lists[c];
    const kept = state[c].filter((x) => incoming.has(x.id)).map((x) => {
      const nv = incoming.get(x.id);
      incoming.delete(x.id);
      if (JSON.stringify(x) === JSON.stringify(nv)) return x;
      for (const k of Object.keys(x)) delete x[k];
      return Object.assign(x, nv); // same object, so anything holding it sees the update
    });
    state[c].splice(0, state[c].length, ...kept, ...incoming.values());
  }
  for (const c of SYNC_MAPS) {
    for (const k of Object.keys(state[c])) delete state[c][k];
    Object.assign(state[c], maps[c]);
  }
  state.pairs = pairs;
  state.hiddenSides = hidden;
}

// Don't change data under an open editor or a spinning wheel; try again when it's done.
// The shopping list is fine: it's redrawn after a sync.
const syncBusy = () => spinning || $$('dialog[open]').some((d) => d.id !== 'shopDialog' && d.id !== 'houseDialog');

// Redrawing a list would wipe out a name being typed in it, so that waits for the rename to end.
let refreshLater = false;
function refreshViews() {
  refreshLater = !!$('.rename-input');
  if (refreshLater) return;
  renderRestaurants();
  renderModePanels();
  renderSpinFilters();
  refreshWheel();
  const tab = $('.tabbar button[aria-selected="true"]')?.dataset.tab;
  if (tab && tab !== 'spin') renderMeals();
  if ($('#shopDialog').open) renderShop();
}

let syncing = false;
let syncAgain = false;
let syncTimer;
let syncError = '';

async function syncCall(method, body) {
  const q = new URLSearchParams({ h: sync.code, since: String(sync.rev || 0) });
  const res = await fetch(`${RELAY_URL}/sync?${q}`, {
    method,
    headers: body ? { 'Content-Type': 'application/json' } : undefined,
    body: body ? JSON.stringify(body) : undefined,
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || 'Sync failed');
  return data;
}

async function syncNow() {
  if (!sync || !navigator.onLine) return;
  if (syncing) { syncAgain = true; return; }
  if (syncBusy()) { scheduleSync(3000); return; }
  syncing = true;
  try {
    const sent = flatten(state);
    // Only send kinds of data this version knows, so an older app never erases a newer one's.
    const known = new Set([...SYNC_LISTS, ...SYNC_MAPS, 'pairs', 'hiddenSides']);
    const changes = Object.fromEntries(Object.entries(flatDiff(sync.base, sent))
      .filter(([k]) => known.has(k.slice(0, k.indexOf('|')))));
    const data = Object.keys(changes).length
      ? await syncCall('POST', { changes })
      : await syncCall('GET');
    syncError = '';
    sync.at = Date.now();
    if (data.items) {
      // Keep anything changed on this phone while the request was out; it goes up next time.
      const during = flatDiff(sent, flatten(state));
      const next = applyDiff(data.items, during);
      sync.base = data.items;
      sync.rev = data.rev;
      unflattenInto(next);
      localStorage.setItem(STORE_KEY, JSON.stringify(state));
      if (Object.keys(during).length) syncAgain = true;
      if (Object.keys(flatDiff(sent, flatten(state))).length) refreshViews();
    }
    saveSync();
  } catch (err) {
    syncError = navigator.onLine ? err.message : '';
  } finally {
    syncing = false;
    renderHouse();
    if (syncAgain) { syncAgain = false; scheduleSync(500); }
  }
}

function scheduleSync(ms = 1500) {
  if (!sync) return;
  clearTimeout(syncTimer);
  syncTimer = setTimeout(syncNow, ms);
}

afterSave = () => scheduleSync();
setInterval(() => { if (document.visibilityState === 'visible') syncNow(); }, SYNC_POLL_MS);
document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') syncNow(); });
window.addEventListener('online', () => syncNow());
$$('dialog').forEach((d) => d.addEventListener('close', () => scheduleSync(300)));

/* --- A new day while the app is open --- */
let shownDay = dayKey(new Date());
function checkNewDay() {
  const today = dayKey(new Date());
  if (today === shownDay || $('.rename-input')) return; // mid-rename: caught on the next check
  shownDay = today;
  prunePlan();
  save();
  renderMeals();
  if ($('#shopDialog').open) renderShop();
  const pick = $('#pickDialog');
  if (pick.open && pick.dataset.key < today) pick.close(); // that day is over
  if ($('#resultDialog').open && $('#resultActions [data-day]')) showResultDays();
}
setInterval(checkNewDay, 30000);
document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') checkNewDay(); });

/* --- Household sheet --- */
const prettyCode = (c) => c.replace(/(.{4})(?=.)/g, '$1-');
function newCode() {
  const bytes = crypto.getRandomValues(new Uint8Array(12));
  return [...bytes].map((b) => CODE_CHARS[b % CODE_CHARS.length]).join('');
}
function ago(t) {
  if (!t) return 'not yet';
  const s = Math.round((Date.now() - t) / 1000);
  if (s < 60) return 'just now';
  if (s < 3600) return `${Math.round(s / 60)} min ago`;
  return new Date(t).toLocaleString([], { weekday: 'short', hour: 'numeric', minute: '2-digit' });
}

function renderHouse() {
  $('#houseBtn').classList.toggle('on', !!sync);
  if (!$('#houseDialog').open) return;
  $('#houseOff').hidden = !!sync;
  $('#houseOn').hidden = !sync;
  if (!sync) return;
  $('#houseCode').textContent = prettyCode(sync.code);
  $('#houseStatus').textContent = !navigator.onLine
    ? 'Offline. Changes will sync when you’re back online.'
    : syncError ? `Couldn’t sync: ${syncError}` : `Last synced ${ago(sync.at)}.`;
}

$('#houseBtn').addEventListener('click', () => {
  $('#houseJoinCode').value = '';
  $('#houseJoinStatus').textContent = '';
  $('#houseDialog').showModal();
  renderHouse();
  syncNow();
});

$('#houseStart').addEventListener('click', async () => {
  if (!navigator.onLine) { $('#houseJoinStatus').textContent = 'You’re offline. Try again when you have a connection.'; return; }
  sync = { code: newCode(), rev: 0, base: {}, at: 0 }; // empty base: everything here gets uploaded
  saveSync();
  renderHouse();
  await syncNow();
});

$('#houseJoinForm').addEventListener('submit', async (e) => {
  e.preventDefault();
  const code = $('#houseJoinCode').value.toUpperCase().replace(/[^A-Z0-9]/g, '');
  const status = $('#houseJoinStatus');
  if (code.length !== 12) { status.textContent = 'The code has 12 letters and numbers.'; return; }
  if (!navigator.onLine) { status.textContent = 'You’re offline. Try again when you have a connection.'; return; }
  status.textContent = 'Looking up that household…';
  try {
    const res = await fetch(`${RELAY_URL}/sync?h=${code}&since=-1`);
    const data = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(data.error || 'Couldn’t reach the household.');
    if (!data.rev) { status.textContent = 'No household has that code. Check it and try again.'; return; }
    if (!confirm('Join this household? The meals, sides and plan on this phone will be replaced with the household’s.')) {
      status.textContent = '';
      return;
    }
    sync = { code, rev: data.rev, base: data.items, at: Date.now() };
    unflattenInto(data.items);
    localStorage.setItem(STORE_KEY, JSON.stringify(state));
    saveSync();
    refreshViews();
    renderHouse();
    toast('Joined! You’re now sharing meals.');
  } catch (err) {
    status.textContent = err.message === 'Failed to fetch' ? 'Couldn’t reach the server. Try again.' : err.message;
  }
});

$('#houseShare').addEventListener('click', async () => {
  const text = `Join our Dinner Spinner household: open the app, tap 👪, and enter ${prettyCode(sync.code)}\nhttps://jakeschrock.github.io/dinner-spinner/`;
  try {
    if (navigator.share) await navigator.share({ text });
    else { await navigator.clipboard.writeText(text); toast('Copied'); }
  } catch (err) { /* cancelled */ }
});

$('#houseLeave').addEventListener('click', () => {
  if (!confirm('Stop sharing on this phone? It keeps a copy of everything, but changes won’t sync anymore.')) return;
  sync = null;
  saveSync();
  renderHouse();
});

/* ================= Back up and restore =================
 * A backup is everything in `state` saved as a file. On iPhone it goes through the share
 * sheet (Save to Files); elsewhere it downloads. Restoring replaces everything on this phone,
 * and in the household too when sharing is on.
 */
const BACKUP_APP = 'dinner-spinner';
const backupStatus = (t) => { $('#backupStatus').textContent = t; };

$('#backupBtn').addEventListener('click', () => {
  backupStatus('');
  $('#backupDialog').showModal();
});

$('#backupSave').addEventListener('click', async () => {
  const name = `dinner-spinner-backup-${dayKey(new Date())}.json`;
  const text = JSON.stringify({ app: BACKUP_APP, version: APP_VERSION, saved: new Date().toISOString(), data: state }, null, 1);
  const file = new File([text], name, { type: 'application/json' });
  try {
    if (navigator.canShare && navigator.canShare({ files: [file] })) {
      await navigator.share({ files: [file], title: 'Dinner Spinner backup' });
      backupStatus('Backup saved. Keep it somewhere safe, like iCloud Drive.');
    } else {
      const a = document.createElement('a');
      a.href = URL.createObjectURL(file);
      a.download = name;
      document.body.appendChild(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(a.href), 10000);
      backupStatus(`Downloaded ${name}.`);
    }
  } catch (err) {
    if (err.name !== 'AbortError') backupStatus('Couldn’t save the backup. Try again.');
  }
});

// Check a backup file and turn it into a state. Returns null if it isn't one.
function readBackup(text) {
  let b;
  try { b = JSON.parse(text); } catch (e) { return null; }
  const d = b && b.app === BACKUP_APP && b.data;
  if (!d || typeof d !== 'object' || !Array.isArray(d.meals)) return null;
  const fresh = defaults();
  const out = {};
  for (const [k, def] of Object.entries(fresh)) {
    const v = d[k];
    const fits = v != null && typeof v === typeof def && Array.isArray(v) === Array.isArray(def);
    out[k] = fits ? v : def;
  }
  const okItem = (x) => x && typeof x === 'object' && typeof x.id === 'string' && typeof x.name === 'string';
  for (const k of ['meals', 'restaurants', 'places']) out[k] = out[k].filter(okItem);
  for (const p of out.places) if (!Array.isArray(p.cats)) p.cats = [];
  // Links must be ordinary web addresses.
  const webUrl = (u) => (typeof u === 'string' && /^https?:\/\//i.test(u) ? u : '');
  for (const m of out.meals) {
    if (m.url != null) m.url = webUrl(m.url);
    if (m.image != null) m.image = webUrl(m.image);
  }
  return { data: out, saved: b.saved };
}

$('#backupRestore').addEventListener('click', () => {
  backupStatus('');
  $('#backupFile').value = '';
  $('#backupFile').click();
});

$('#backupFile').addEventListener('change', async (e) => {
  const file = e.target.files[0];
  if (!file) return;
  const backup = readBackup(await file.text());
  if (!backup) { backupStatus('That file isn’t a Dinner Spinner backup.'); return; }
  const when = new Date(backup.saved);
  const from = isNaN(when) ? '' : ` from ${when.toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' })}`;
  const where = sync ? 'on this phone and in your household' : 'on this phone';
  const n = backup.data.meals.length;
  if (!confirm(`Restore this backup${from} (${n} meal${n === 1 ? '' : 's'} and sides)? It replaces everything ${where}.`)) return;
  Object.assign(state, backup.data);
  prunePlan();
  save();
  renderSoundBtn();
  refreshViews();
  renderMeals();
  backupStatus('Restored.');
  toast('Backup restored');
});

// Ask the phone to keep this app's data even when it's low on space.
if (navigator.storage && navigator.storage.persist) navigator.storage.persist().catch(() => {});

/* ================= Keep the screen on while cooking =================
 * While a recipe is open the screen doesn't dim. The phone drops the lock when the app goes
 * to the background, so it's asked for again on return.
 */
let wakeLock = null;
let wakePending = false;

async function keepScreenOn() {
  const dlg = $('#recipeDialog');
  if (!('wakeLock' in navigator) || wakeLock || wakePending || !dlg.open) return;
  wakePending = true;
  try {
    const lock = await navigator.wakeLock.request('screen');
    if (!dlg.open) { lock.release().catch(() => {}); return; }
    wakeLock = lock;
    lock.addEventListener('release', () => { if (wakeLock === lock) wakeLock = null; });
    $('#wakeNote').hidden = false;
  } catch (err) {
    /* not allowed right now (e.g. Low Power Mode): the screen dims as usual */
  } finally {
    wakePending = false;
  }
}

$('#recipeDialog').addEventListener('close', () => {
  if (wakeLock) wakeLock.release().catch(() => {});
  wakeLock = null;
  $('#wakeNote').hidden = true;
});
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'visible') keepScreenOn();
});

/* ================= Boot ================= */
renderSoundBtn();
renderRestaurants();
renderMode();
showTab('spin');
renderHouse();
syncNow();

$('#appVersion').textContent = `Dinner Spinner · version ${APP_VERSION}`;

if ('serviceWorker' in navigator && (location.protocol === 'https:' || location.hostname === 'localhost')) {
  // When an update takes over, reload once so the new version shows right away.
  const hadController = !!navigator.serviceWorker.controller;
  let reloaded = false;
  navigator.serviceWorker.addEventListener('controllerchange', () => {
    if (!hadController || reloaded) return;
    reloaded = true;
    location.reload();
  });
  navigator.serviceWorker.register('sw.js', { updateViaCache: 'none' })
    .then((reg) => {
      // Also check for updates whenever the app comes back to the foreground.
      document.addEventListener('visibilitychange', () => {
        if (document.visibilityState === 'visible') reg.update().catch(() => {});
      });
    })
    .catch(() => {});
}
