import { initializeApp } from "https://www.gstatic.com/firebasejs/10.12.2/firebase-app.js";
import {
  initializeFirestore, persistentLocalCache, persistentMultipleTabManager,
  doc, setDoc, updateDoc, deleteDoc, addDoc, collection, query, orderBy, onSnapshot, serverTimestamp,
} from "https://www.gstatic.com/firebasejs/10.12.2/firebase-firestore.js";
import {
  getMessaging, getToken, deleteToken, onMessage, isSupported,
} from "https://www.gstatic.com/firebasejs/10.12.2/firebase-messaging.js";
import { getFunctions, httpsCallable } from "https://www.gstatic.com/firebasejs/10.12.2/firebase-functions.js";

// ───────────── Hilfsfunktionen ─────────────
const $ = (id) => document.getElementById(id);
const VIEWS = ["loading", "problem", "welcome", "pick", "join", "main"];
let currentView = "loading";
const REGION = "europe-west6";
function show(name) {
  currentView = name;
  for (const v of VIEWS) $("view-" + v).hidden = v !== name;
}
function el(tag, props = {}, ...children) {
  const node = document.createElement(tag);
  Object.assign(node, props);
  node.append(...children);
  return node;
}
let toastTimer;
function toast(msg) {
  const t = $("toast");
  t.textContent = msg;
  t.hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => (t.hidden = true), 3500);
}
function setError(id, msg) {
  $(id).textContent = msg || "";
  $(id).hidden = !msg;
}
function store(key, value) {
  try {
    if (value === undefined) return localStorage.getItem(key);
    if (value === null) localStorage.removeItem(key);
    else localStorage.setItem(key, value);
  } catch { /* privater Modus o. Ä. */ }
  return null;
}
function problem(text) {
  $("problem-text").textContent = text;
  show("problem");
}
$("problem-retry").onclick = () => location.reload();

// ───────────── Start ─────────────
const cfg = self.FIREBASE_CONFIG;
if (!cfg || !cfg.apiKey || cfg.apiKey.includes("HIER_")) {
  problem("Die Firebase-Daten fehlen noch in public/firebase-config.js.");
  throw new Error("Firebase-Konfiguration fehlt");
}

const app = initializeApp(cfg);
const functions = getFunctions(app, REGION);
const db = initializeFirestore(app, {
  localCache: persistentLocalCache({ tabManager: persistentMultipleTabManager() }),
});

const DAY = 86400000;
const PAGE = 100;
const zurichDateFormatter = new Intl.DateTimeFormat("en-CA", {
  timeZone: "Europe/Zurich", year: "numeric", month: "2-digit", day: "2-digit",
});
const pageViewport = $("page-viewport");
const addButton = $("open-add");
if (pageViewport && addButton && pageViewport.contains(addButton)) {
  pageViewport.after(addButton);
}
const DAILY_WORDS = [
  { english: "Hello", chinese: "你好", pinyin: "nǐ hǎo", korean: "안녕하세요", romanization: "annyeonghaseyo" },
  { english: "Thank you", chinese: "谢谢", pinyin: "xièxie", korean: "감사합니다", romanization: "gamsahamnida" },
  { english: "Water", chinese: "水", pinyin: "shuǐ", korean: "물", romanization: "mul" },
  { english: "Coffee", chinese: "咖啡", pinyin: "kāfēi", korean: "커피", romanization: "keopi" },
  { english: "Food", chinese: "食物", pinyin: "shíwù", korean: "음식", romanization: "eumsik" },
  { english: "Toilet", chinese: "洗手间", pinyin: "xǐshǒujiān", korean: "화장실", romanization: "hwajangsil" },
  { english: "Train station", chinese: "火车站", pinyin: "huǒchēzhàn", korean: "기차역", romanization: "gichayeok" },
  { english: "Airport", chinese: "机场", pinyin: "jīchǎng", korean: "공항", romanization: "gonghang" },
  { english: "Hotel", chinese: "酒店", pinyin: "jiǔdiàn", korean: "호텔", romanization: "hotel" },
  { english: "Taxi", chinese: "出租车", pinyin: "chūzūchē", korean: "택시", romanization: "taeksi" },
  { english: "Ticket", chinese: "票", pinyin: "piào", korean: "표", romanization: "pyo" },
  { english: "This, please", chinese: "这个", pinyin: "zhège", korean: "이거 주세요", romanization: "igeo juseyo" },
  { english: "How much is it?", chinese: "多少钱？", pinyin: "duōshǎo qián?", korean: "얼마예요?", romanization: "eolmayeyo?" },
  { english: "Excuse me", chinese: "不好意思", pinyin: "bù hǎo yìsi", korean: "실례합니다", romanization: "sillyehamnida" },
  { english: "Help, please", chinese: "请帮帮我", pinyin: "qǐng bāngbang wǒ", korean: "도와주세요", romanization: "dowajuseyo" },
  { english: "Where is the bathroom?", chinese: "洗手间在哪里？", pinyin: "xǐshǒujiān zài nǎlǐ?", korean: "화장실이 어디예요?", romanization: "hwajangsiri eodiyeyo?" },
  { english: "I don't understand", chinese: "我听不懂", pinyin: "wǒ tīng bù dǒng", korean: "이해하지 못해요", romanization: "ihaehaji mothaeyo" },
  { english: "Goodbye", chinese: "再见", pinyin: "zàijiàn", korean: "안녕히 가세요", romanization: "annyeonghi gaseyo" },
  { english: "Exit", chinese: "出口", pinyin: "chūkǒu", korean: "출구", romanization: "chulgu" },
  { english: "Bus", chinese: "公共汽车", pinyin: "gōnggòng qìchē", korean: "버스", romanization: "beoseu" },
  { english: "Left", chinese: "左", pinyin: "zuǒ", korean: "왼쪽", romanization: "oenjjok" },
  { english: "Right", chinese: "右", pinyin: "yòu", korean: "오른쪽", romanization: "oreunjjok" },
  { english: "Today", chinese: "今天", pinyin: "jīntiān", korean: "오늘", romanization: "oneul" },
  { english: "Tomorrow", chinese: "明天", pinyin: "míngtiān", korean: "내일", romanization: "naeil" },
];
const TRAINING_WORDS = [
  ...DAILY_WORDS,
  { english: "Good morning", chinese: "早上好", pinyin: "zǎoshang hǎo", korean: "좋은 아침", romanization: "joeun achim" },
  { english: "Good evening", chinese: "晚上好", pinyin: "wǎnshàng hǎo", korean: "좋은 저녁", romanization: "joeun jeonyeok" },
  { english: "Good night", chinese: "晚安", pinyin: "wǎn'ān", korean: "안녕히 주무세요", romanization: "annyeonghi jumuseyo" },
  { english: "Please", chinese: "请", pinyin: "qǐng", korean: "주세요", romanization: "juseyo" },
  { english: "Sorry", chinese: "对不起", pinyin: "duìbuqǐ", korean: "죄송합니다", romanization: "joesonghamnida" },
  { english: "Yes", chinese: "是", pinyin: "shì", korean: "네", romanization: "ne" },
  { english: "No", chinese: "不", pinyin: "bù", korean: "아니요", romanization: "aniyo" },
  { english: "Where?", chinese: "哪里？", pinyin: "nǎlǐ?", korean: "어디예요?", romanization: "eodiyeyo?" },
  { english: "What?", chinese: "什么？", pinyin: "shénme?", korean: "뭐예요?", romanization: "mwoyeyo?" },
  { english: "Here", chinese: "这里", pinyin: "zhèlǐ", korean: "여기", romanization: "yeogi" },
  { english: "There", chinese: "那里", pinyin: "nàlǐ", korean: "저기", romanization: "jeogi" },
  { english: "Passport", chinese: "护照", pinyin: "hùzhào", korean: "여권", romanization: "yeogwon" },
  { english: "Luggage", chinese: "行李", pinyin: "xíngli", korean: "짐", romanization: "jim" },
  { english: "Map", chinese: "地图", pinyin: "dìtú", korean: "지도", romanization: "jido" },
  { english: "Restaurant", chinese: "餐厅", pinyin: "cāntīng", korean: "식당", romanization: "sikdang" },
  { english: "Menu", chinese: "菜单", pinyin: "càidān", korean: "메뉴", romanization: "menyu" },
];
const state = {
  me: store("personId"),
  people: new Map(),      // id → { name }
  entries: [],            // { id, personId, count, date }
  peopleLoaded: false,
  fact: null,
  factError: "",
  period: "day",
  tab: "board",
  page: "stats",
  filter: "all",
  limit: PAGE,
};

const onDbError = (err) => {
  console.error(err);
  problem("Keine Verbindung zur Datenbank. Prüfe dein Internet. Falls die App neu ist: Wurden die Regeln mit «firebase deploy» veröffentlicht?");
};

let factRequestDate = null;
let factUnsubscribe = null;
let listeningFactDate = null;
let pendingMe = null;
let pageSwipe = null;
let renderedLanguageDate = dateKey();

function dateKey(date = new Date()) {
  const parts = zurichDateFormatter.formatToParts(date);
  const part = (type) => parts.find((p) => p.type === type).value;
  return `${part("year")}-${part("month")}-${part("day")}`;
}

function watchDailyFact() {
  const factDate = dateKey();
  if (listeningFactDate === factDate) return;
  factUnsubscribe?.();
  listeningFactDate = factDate;
  factRequestDate = null;
  state.fact = null;
  state.factError = "";
  factUnsubscribe = onSnapshot(doc(db, "dailyFacts", factDate), (snap) => {
    const data = snap.exists() ? snap.data() : null;
    state.fact = typeof data?.sentence === "string" ? data : null;
    if (!state.fact) requestDailyFact(factDate);
    if (currentView === "main") renderFact();
  }, (err) => {
    console.error("Tagesfakt konnte nicht geladen werden:", err);
    state.factError = "Der Tagesfakt konnte nicht geladen werden.";
    if (currentView === "main") renderFact();
  });
}

function setMe(id) {
  state.me = id;
  store("personId", id);
}

async function requestDailyFact(date) {
  if (factRequestDate === date) return;
  factRequestDate = date;
  try {
    const result = await httpsCallable(functions, "getDailyFact")({});
    if (date !== dateKey()) return;
    if (typeof result.data?.sentence !== "string" || !result.data.sentence) {
      throw new Error("Der Tagesfund hat ein ungültiges Format.");
    }
    state.fact = result.data;
    state.factError = "";
  } catch (err) {
    if (date !== dateKey()) return;
    console.error(err);
    state.factError = "Der Tagesfakt konnte nicht geladen werden.";
  }
  if (currentView === "main") renderFact();
}

// Entscheidet, welcher Bildschirm gezeigt wird
function route() {
  if (!state.peopleLoaded) return;
  if (state.me && state.me !== pendingMe && !state.people.has(state.me)) setMe(null);
  if (state.me) {
    if (currentView !== "main") { show("main"); refreshPush(); }
    render();
  } else if (currentView === "pick") {
    renderPick();
  } else if (currentView !== "join") {
    show("welcome");
  }
}

onSnapshot(collection(db, "people"), (snap) => {
  state.people = new Map(snap.docs.map((d) => [d.id, d.data()]));
  state.peopleLoaded = true;
  route();
}, onDbError);

onSnapshot(query(collection(db, "entries"), orderBy("createdAt", "desc")), (snap) => {
  state.entries = snap.docs.map((d) => {
    const data = d.data({ serverTimestamps: "estimate" });
    return {
      id: d.id, personId: data.personId, count: data.count,
      dayPost: typeof data.dayPost === "string" ? data.dayPost : "",
      date: data.createdAt?.toDate() ?? new Date(),
    };
  });
  if (currentView === "main") render();
}, onDbError);

watchDailyFact();
setInterval(watchDailyFact, 60000);
setInterval(() => {
  refreshLanguageOnDateChange();
}, 60000);
document.addEventListener("visibilitychange", () => {
  if (document.visibilityState === "visible") {
    watchDailyFact();
    refreshLanguageOnDateChange();
  }
});

$("welcome-pick").onclick = () => { show("pick"); renderPick(); };
$("welcome-join").onclick = () => {
  $("join-name").value = "";
  setError("join-error");
  show("join");
  $("join-name").focus();
};
$("pick-back").onclick = () => show("welcome");
$("join-back").onclick = () => show("welcome");

function sortedPeople() {
  return [...state.people.entries()].sort((a, b) => a[1].name.localeCompare(b[1].name, "de"));
}

function renderPick() {
  const people = sortedPeople();
  $("pick-empty").hidden = people.length > 0;
  $("pick-list").replaceChildren(...people.map(([id, person]) => {
    const button = el("button", { className: "secondary big" }, person.name);
    button.onclick = () => { setMe(id); route(); };
    return button;
  }));
}

$("join-form").addEventListener("submit", async (e) => {
  e.preventDefault();
  const name = $("join-name").value.trim();
  if (!name) return setError("join-error", "Bitte gib einen Namen ein.");
  const taken = [...state.people.values()].some((p) => p.name.toLowerCase() === name.toLowerCase());
  if (taken) return setError("join-error", "Diesen Namen gibt es schon. Geh zurück und wähle «Account auswählen».");
  setError("join-error");
  $("join-submit").disabled = true;
  try {
    const ref = doc(collection(db, "people"));
    const saving = setDoc(ref, { name, createdAt: serverTimestamp() });
    pendingMe = ref.id;
    setMe(ref.id);
    show("loading");
    await saving;
    pendingMe = null;
    toast(`Willkommen, ${name}!`);
  } catch (err) {
    console.error(err);
    pendingMe = null;
    setMe(null);
    show("join");
    setError("join-error", "Beitreten hat nicht geklappt. Versuch es nochmal.");
  } finally {
    $("join-submit").disabled = false;
  }
});

// ───────────── Darstellung ─────────────
function periodStart(period) {
  const d = new Date();
  d.setHours(0, 0, 0, 0);
  if (period === "week") d.setDate(d.getDate() - ((d.getDay() + 6) % 7)); // Montag
  else if (period === "month") d.setDate(1);
  else if (period === "all") return new Date(0);
  return d;
}
const timeFmt = new Intl.DateTimeFormat("de-CH", { hour: "2-digit", minute: "2-digit" });
const dayFmt = new Intl.DateTimeFormat("de-CH", { weekday: "short", day: "numeric", month: "long", year: "numeric" });
function startOfDay(date) {
  const d = new Date(date);
  d.setHours(0, 0, 0, 0);
  return d;
}
function dayLabel(date) {
  const diff = Math.round((startOfDay(new Date()) - startOfDay(date)) / DAY);
  return diff === 0 ? "Heute" : diff === 1 ? "Gestern" : dayFmt.format(date);
}
const nameOf = (id) => state.people.get(id)?.name || "Unbekannt";

function render() {
  $("main-title").textContent = `Hallo ${nameOf(state.me)}`;
  $("tab-board").hidden = state.tab !== "board";
  $("tab-history").hidden = state.tab !== "history";
  for (const button of $("stats-tabs").querySelectorAll("button[data-tab]")) {
    button.classList.toggle("active", button.dataset.tab === state.tab);
  }
  renderPage();
  renderCommunity();
  renderFact();
  renderDailyWord();
  renderTrainingWords();
  if (state.tab === "board") renderBoard();
  else renderHistory();
}

function renderPage() {
  const pages = ["feed", "stats", "fact"];
  const index = pages.indexOf(state.page);
  if (!pageSwipe?.dragging) {
    $("page-track").style.transform = `translateX(-${index * 100 / 3}%)`;
  }
  $("open-add").hidden = state.page !== "stats";
  for (const button of $("page-nav").querySelectorAll("button[data-page]")) {
    button.classList.toggle("active", button.dataset.page === state.page);
  }
  for (const page of pages) {
    const node = $(`page-${page}`);
    node.setAttribute("aria-hidden", String(page !== state.page));
    node.inert = page !== state.page;
  }
}

function renderCommunity() {
  const posts = state.entries.filter((entry) => entry.dayPost).slice(0, PAGE);
  const box = $("day-feed");
  if (!posts.length) {
    box.replaceChildren(el("p", { className: "muted empty" }, "Noch keine Tagesbeiträge. Teile beim nächsten Training etwas aus deinem Tag."));
    return;
  }
  box.replaceChildren(...posts.map((entry) => el("article", { className: "day-post" },
    el("div", { className: "day-post-head" },
      el("strong", {}, nameOf(entry.personId)),
      el("span", { className: "when" }, `${dayLabel(entry.date)} · ${timeFmt.format(entry.date)} Uhr`),
    ),
    el("p", { className: "day-post-message" }, entry.dayPost),
    el("span", { className: "day-post-count" }, `+${entry.count} Liegestütze`),
  )));
}

function renderFact() {
  const box = $("daily-fact");
  if (!state.fact || typeof state.fact.sentence !== "string") {
    box.replaceChildren(el("p", { className: "muted" },
      state.factError || "Der heutige Fund wird geladen …"));
    return;
  }
  const isTrend = state.fact.kind === "trend";
  const source = state.fact.source;
  const link = state.fact.link;
  const content = [
    el("p", { className: "fact-kicker" }, isTrend ? "Gerade im Trend" : "Lustiger Fun Fact"),
    el("p", { className: "fact-title" }, state.fact.sentence),
  ];
  if (source) content.push(el("p", { className: "muted" }, source));
  if (link) {
    const anchor = el("a", {
      href: link, target: "_blank", rel: "noopener noreferrer", className: "fact-link",
    }, "Aktuelle Meldung öffnen ↗");
    content.push(anchor);
  }
  box.replaceChildren(...content);
}

function renderDailyWord() {
  const [year, month, day] = dateKey().split("-").map(Number);
  const dayIndex = Math.floor(Date.UTC(year, month - 1, day) / DAY);
  const word = DAILY_WORDS[dayIndex % DAILY_WORDS.length];
  const fields = [
    $("daily-word-english"),
    $("daily-word-chinese"),
    $("daily-word-pinyin"),
    $("daily-word-korean"),
    $("daily-word-romanization"),
  ];
  if (fields.some((field) => !field)) return;
  const [english, chinese, pinyin, korean, romanization] = fields;
  english.textContent = word.english;
  chinese.textContent = word.chinese;
  pinyin.textContent = word.pinyin;
  korean.textContent = word.korean;
  romanization.textContent = word.romanization;
}

function refreshLanguageOnDateChange() {
  const today = dateKey();
  if (today === renderedLanguageDate) return;
  renderedLanguageDate = today;
  if (currentView === "main") {
    renderDailyWord();
    renderTrainingWords();
  }
}

function renderTrainingWords() {
  const list = $("training-words");
  const empty = $("training-word-empty");
  const countLabel = $("training-word-count");
  if (!list || !empty || !countLabel) return;

  const today = dateKey();
  const count = state.entries.reduce((total, entry) => {
    return entry.personId === state.me && dateKey(entry.date) === today
      ? total + entry.count
      : total;
  }, 0);

  empty.hidden = count > 0;
  countLabel.hidden = count === 0;
  list.hidden = count === 0;
  if (count === 0) {
    list.replaceChildren();
    return;
  }

  const [year, month, day] = today.split("-").map(Number);
  const dayIndex = Math.floor(Date.UTC(year, month - 1, day) / DAY);
  countLabel.textContent = `${count} ${count === 1 ? "Wort" : "Wörter"} freigeschaltet`;
  list.replaceChildren(...Array.from({ length: count }, (_, index) => {
    const word = TRAINING_WORDS[(dayIndex % DAILY_WORDS.length + index + 1) % TRAINING_WORDS.length];
    return el("article", { className: "word-entry training-word" },
      el("span", { className: "word-label" }, `Wort ${index + 1}`),
      el("strong", { className: "word-script" }, word.english),
      el("span", { className: "word-label" }, "Chinesisch · Pinyin"),
      el("strong", { className: "word-script" }, word.chinese),
      el("span", { className: "word-phonetic" }, word.pinyin),
      el("span", { className: "word-label" }, "Koreanisch · Umschrift"),
      el("strong", { className: "word-script" }, word.korean),
      el("span", { className: "word-phonetic" }, word.romanization),
    );
  }));
}

function setPage(page) {
  if (!["feed", "stats", "fact"].includes(page)) return;
  state.page = page;
  window.scrollTo(0, 0);
  renderPage();
}

function changePageBySwipe(delta) {
  const pages = ["feed", "stats", "fact"];
  const index = pages.indexOf(state.page);
  const next = Math.max(0, Math.min(pages.length - 1, index + delta));
  setPage(pages[next]);
}

$("page-viewport").addEventListener("pointerdown", (event) => {
  if (!event.isPrimary || event.button !== 0 ||
      event.target.closest("button, a, input, textarea, select, .filter-chips")) {
    pageSwipe = null;
    return;
  }
  const pages = ["feed", "stats", "fact"];
  pageSwipe = {
    pointerId: event.pointerId,
    x: event.clientX,
    y: event.clientY,
    index: pages.indexOf(state.page),
    width: $("page-viewport").clientWidth,
    startedAt: performance.now(),
    dragging: false,
  };
  event.currentTarget.setPointerCapture(event.pointerId);
});
$("page-viewport").addEventListener("pointermove", (event) => {
  if (!pageSwipe || event.pointerId !== pageSwipe.pointerId) return;
  const dx = event.clientX - pageSwipe.x;
  const dy = event.clientY - pageSwipe.y;
  if (!pageSwipe.dragging) {
    if (Math.abs(dy) > 12 && Math.abs(dy) > Math.abs(dx) * 1.2) {
      pageSwipe = null;
      return;
    }
    if (Math.abs(dx) < 8 || Math.abs(dx) < Math.abs(dy) * 1.1) return;
    pageSwipe.dragging = true;
    $("page-track").classList.add("is-dragging");
  }
  event.preventDefault();

  const maxX = pageSwipe.width * 2;
  let trackX = -pageSwipe.index * pageSwipe.width + dx;
  if (trackX > 0) trackX *= 0.25;
  else if (trackX < -maxX) trackX = -maxX + (trackX + maxX) * 0.25;
  const offset = trackX + pageSwipe.index * pageSwipe.width;
  $("page-track").style.transform = `translateX(calc(-${pageSwipe.index * 100 / 3}% + ${offset}px))`;
});
function finishPageSwipe(event, cancelled = false) {
  if (!pageSwipe || (event && event.pointerId !== pageSwipe.pointerId)) return;
  const gesture = pageSwipe;
  pageSwipe = null;
  if (!gesture.dragging) return;

  $("page-track").classList.remove("is-dragging");
  if (cancelled) {
    renderPage();
    return;
  }

  const dx = event.clientX - gesture.x;
  const distance = Math.abs(dx);
  const elapsed = Math.max(1, performance.now() - gesture.startedAt);
  const shouldChange = distance >= Math.max(45, gesture.width * 0.18)
    || (distance > 24 && distance / elapsed > 0.5);
  if (!shouldChange) {
    renderPage();
    return;
  }

  let delta = Math.round(-dx / gesture.width);
  if (delta === 0) delta = dx < 0 ? 1 : -1;
  changePageBySwipe(delta);
}
$("page-viewport").addEventListener("pointerup", (event) => finishPageSwipe(event));
$("page-viewport").addEventListener("pointercancel", (event) => finishPageSwipe(event, true));
$("page-viewport").addEventListener("lostpointercapture", (event) => finishPageSwipe(event, true));
$("page-nav").addEventListener("click", (event) => {
  const button = event.target.closest("button[data-page]");
  if (button) setPage(button.dataset.page);
});

function renderStats() {
  $("tab-board").hidden = state.tab !== "board";
  $("tab-history").hidden = state.tab !== "history";
  if (state.tab === "board") renderBoard();
  else renderHistory();
}

function renderBoard() {
  const from = periodStart(state.period);
  const totals = new Map([...state.people.keys()].map((id) => [id, 0]));
  for (const e of state.entries) {
    if (e.date >= from && totals.has(e.personId)) totals.set(e.personId, totals.get(e.personId) + e.count);
  }
  const ranking = [...totals.entries()].sort((a, b) => b[1] - a[1]);
  const max = ranking.length ? ranking[0][1] : 0;

  $("scoreboard").replaceChildren(...ranking.map(([id, total], i) => {
    const leader = max > 0 && total === max;
    const bar = el("div", { className: "bar" });
    bar.style.width = max > 0 ? `${Math.round((total / max) * 100)}%` : "0%";
    const name = el("div", { className: "name" }, nameOf(id));
    if (id === state.me) name.append(el("small", {}, "Du"));
    return el("div", { className: "score" + (leader ? " leader" : "") },
      bar,
      el("div", { className: "rank" }, `${i + 1}.`),
      name,
      el("div", { className: "total" }, String(total)),
    );
  }));

  const status = $("status-line");
  const mine = totals.get(state.me) || 0;
  const others = ranking.filter(([id]) => id !== state.me);
  status.replaceChildren();
  if (!others.length) {
    status.append("Noch niemand sonst dabei. Schick deinem Kollegen den Link!");
  } else if (max === 0) {
    status.append("Noch keine Liegestütze in diesem Zeitraum. Leg los!");
  } else {
    const [bestId, best] = others[0];
    if (mine > best) status.append("Du führst mit ", el("strong", {}, `${mine - best}`), " Vorsprung 💪");
    else if (mine === best) status.append("Gleichstand mit ", el("strong", {}, nameOf(bestId)), ".");
    else status.append("Dir fehlen ", el("strong", {}, `${best - mine}`), ` auf ${nameOf(bestId)}.`);
  }
}

function renderHistory() {
  // Filter: Alle + jede Person
  if (state.filter !== "all" && !state.people.has(state.filter)) state.filter = "all";
  const chip = (id, label) => {
    const b = el("button", { className: state.filter === id ? "active" : "" }, label);
    b.onclick = () => { state.filter = id; state.limit = PAGE; renderHistory(); };
    return b;
  };
  $("history-filter").replaceChildren(
    chip("all", "Alle"),
    ...sortedPeople().map(([id, p]) => chip(id, id === state.me ? `${p.name} (Du)` : p.name)),
  );

  const all = state.filter === "all" ? state.entries : state.entries.filter((e) => e.personId === state.filter);
  const shown = all.slice(0, state.limit);
  $("history-more").hidden = all.length <= state.limit;

  const box = $("history");
  if (!shown.length) {
    box.replaceChildren(el("p", { className: "muted empty" }, "Noch keine Einträge."));
    return;
  }

  // Tagessummen über ALLE passenden Einträge, nicht nur die angezeigten
  const dayTotals = new Map();
  for (const e of all) {
    const key = startOfDay(e.date).getTime();
    dayTotals.set(key, (dayTotals.get(key) || 0) + e.count);
  }

  const nodes = [];
  let lastKey = null;
  let list = null;
  for (const e of shown) {
    const key = startOfDay(e.date).getTime();
    if (key !== lastKey) {
      lastKey = key;
      nodes.push(el("div", { className: "day-head" },
        el("span", {}, dayLabel(e.date)),
        el("span", {}, `${dayTotals.get(key)} Liegestütze`),
      ));
      list = el("ul", { className: "feed" });
      nodes.push(list);
    }
    const li = el("li", {},
      el("div", { className: "what" },
        el("strong", {}, nameOf(e.personId)),
        el("span", { className: "when" }, `${timeFmt.format(e.date)} Uhr`),
      ),
      el("div", { className: "count" }, `+${e.count}`),
    );
    // Eigene Einträge lassen sich 24 Stunden lang wieder löschen
    if (e.personId === state.me && Date.now() - e.date.getTime() < DAY) {
      const del = el("button", { className: "del", ariaLabel: "Eintrag löschen" }, "✕");
      del.onclick = async () => {
        if (!confirm(`Eintrag +${e.count} löschen?`)) return;
        try { await deleteDoc(doc(db, "entries", e.id)); }
        catch { toast("Löschen hat nicht geklappt."); }
      };
      li.append(del);
    }
    list.append(li);
  }
  box.replaceChildren(...nodes);
}

$("history-more").onclick = () => { state.limit += PAGE; renderHistory(); };

$("periods").addEventListener("click", (e) => {
  const btn = e.target.closest("button[data-period]");
  if (!btn) return;
  state.period = btn.dataset.period;
  for (const b of $("periods").children) b.classList.toggle("active", b === btn);
  renderBoard();
});

$("stats-tabs").addEventListener("click", (e) => {
  const btn = e.target.closest("button[data-tab]");
  if (!btn) return;
  state.tab = btn.dataset.tab;
  window.scrollTo(0, 0);
  renderStats();
  for (const b of $("stats-tabs").children) b.classList.toggle("active", b === btn);
});

// ───────────── Eintragen ─────────────
$("open-add").onclick = () => {
  $("add-count").value = "";
  $("add-notification").value = "";
  $("add-post").value = "";
  setError("add-error");
  $("dlg-add").showModal();
  $("add-count").focus();
};
$("add-cancel").onclick = () => $("dlg-add").close();
$("add-chips").addEventListener("click", (e) => {
  const btn = e.target.closest("button[data-add]");
  if (!btn) return;
  const current = parseInt($("add-count").value, 10) || 0;
  $("add-count").value = Math.min(1000, current + Number(btn.dataset.add));
});
$("add-form").addEventListener("submit", async (e) => {
  e.preventDefault();
  const count = Number($("add-count").value);
  const notificationMessage = $("add-notification").value.trim();
  const dayPost = $("add-post").value.trim();
  if (!Number.isInteger(count) || count < 1 || count > 1000) {
    return setError("add-error", "Bitte eine Zahl zwischen 1 und 1000 eingeben.");
  }
  $("dlg-add").close();
  try {
    await addDoc(collection(db, "entries"), {
      personId: state.me,
      count,
      ...(notificationMessage ? { notificationMessage } : {}),
      ...(dayPost ? { dayPost } : {}),
      createdAt: serverTimestamp(),
    });
    toast(`+${count} eingetragen 💪`);
    setPage("fact");
  } catch {
    toast("Speichern hat nicht geklappt.");
  }
});

// ───────────── Einstellungen ─────────────
$("open-settings").onclick = () => {
  $("set-name").value = state.people.get(state.me)?.name || "";
  updatePushUi();
  $("dlg-settings").showModal();
};
$("set-close").onclick = () => $("dlg-settings").close();
$("set-name-save").onclick = async () => {
  const name = $("set-name").value.trim();
  if (!name) return;
  const taken = [...state.people.entries()]
    .some(([id, p]) => id !== state.me && p.name.toLowerCase() === name.toLowerCase());
  if (taken) return toast("Diesen Namen gibt es schon.");
  try {
    await updateDoc(doc(db, "people", state.me), { name });
    toast("Name gespeichert.");
  } catch {
    toast("Speichern hat nicht geklappt.");
  }
};
$("set-switch").onclick = async () => {
  $("dlg-settings").close();
  await disablePush(true).catch(() => {});
  setMe(null);
  state.page = "stats";
  show("welcome");
};

// ───────────── Push-Benachrichtigungen ─────────────
let messaging = null;
let foregroundHooked = false;
const isStandalone = () =>
  window.matchMedia("(display-mode: standalone)").matches || navigator.standalone === true;
const isIos = () => /iphone|ipad|ipod/i.test(navigator.userAgent);

async function pushAvailable() {
  if (!("Notification" in window) || !("serviceWorker" in navigator)) return false;
  return isSupported().catch(() => false);
}

async function registerToken() {
  if (!messaging) messaging = getMessaging(app);
  const reg = await navigator.serviceWorker.register("/firebase-messaging-sw.js");
  await navigator.serviceWorker.ready;
  const token = await getToken(messaging, { vapidKey: self.VAPID_KEY, serviceWorkerRegistration: reg });
  if (!token) throw new Error("Kein Token erhalten");
  const old = store("pushToken");
  if (old && old !== token) await deleteDoc(doc(db, "pushTokens", old)).catch(() => {});
  await setDoc(doc(db, "pushTokens", token), { personId: state.me, updatedAt: serverTimestamp() });
  store("pushToken", token);
  if (!foregroundHooked) {
    foregroundHooked = true;
    // App ist offen → kurzer Hinweis statt System-Benachrichtigung
    onMessage(messaging, (msg) => { if (msg.notification?.title) toast(msg.notification.title); });
  }
}

async function enablePush() {
  if (!(await pushAvailable())) return updatePushUi();
  const permission = await Notification.requestPermission();
  if (permission !== "granted") return updatePushUi();
  try {
    await registerToken();
    toast("Benachrichtigungen sind aktiv.");
  } catch (err) {
    console.error(err);
    toast("Aktivieren hat nicht geklappt.");
  }
  updatePushUi();
}

async function disablePush(silent) {
  const token = store("pushToken");
  if (!token) return;
  store("pushToken", null);
  await deleteDoc(doc(db, "pushTokens", token)).catch(() => {});
  if (messaging) await deleteToken(messaging).catch(() => {});
  if (!silent) { toast("Benachrichtigungen sind aus."); updatePushUi(); }
}

// Beim Start: Token auffrischen, falls auf diesem Gerät schon aktiviert
async function refreshPush() {
  if (!store("pushToken")) return;
  if (!(await pushAvailable()) || Notification.permission !== "granted") return;
  registerToken().catch((err) => console.warn("Push-Token konnte nicht erneuert werden", err));
}

async function updatePushUi() {
  const btn = $("push-toggle");
  const hint = $("push-hint");
  const active = !!store("pushToken") && "Notification" in window && Notification.permission === "granted";
  btn.disabled = false;
  btn.textContent = active ? "Deaktivieren" : "Aktivieren";
  btn.onclick = active ? () => disablePush(false) : enablePush;
  hint.textContent = active ? "Du wirst benachrichtigt, wenn jemand Liegestütze einträgt." : "";

  if (active) return;
  if (!(await pushAvailable())) {
    btn.disabled = true;
    hint.textContent = isIos() && !isStandalone()
      ? "Auf dem iPhone: Tippe in Safari auf «Teilen» → «Zum Home-Bildschirm», öffne die App von dort und aktiviere es dann hier."
      : "Dieser Browser unterstützt keine Push-Benachrichtigungen.";
  } else if (Notification.permission === "denied") {
    btn.disabled = true;
    hint.textContent = "Benachrichtigungen sind für diese App blockiert. Erlaube sie in den Einstellungen deines Geräts.";
  }
}
