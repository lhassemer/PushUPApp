import { initializeApp } from "https://www.gstatic.com/firebasejs/10.12.2/firebase-app.js";
import {
  initializeFirestore, persistentLocalCache, persistentMultipleTabManager,
  doc, setDoc, updateDoc, deleteDoc, addDoc, collection, query, orderBy, onSnapshot, serverTimestamp,
} from "https://www.gstatic.com/firebasejs/10.12.2/firebase-firestore.js";
import {
  getMessaging, getToken, deleteToken, onMessage, isSupported,
} from "https://www.gstatic.com/firebasejs/10.12.2/firebase-messaging.js";

// ───────────── Hilfsfunktionen ─────────────
const $ = (id) => document.getElementById(id);
const VIEWS = ["loading", "problem", "welcome", "pick", "join", "main"];
let currentView = "loading";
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
const db = initializeFirestore(app, {
  localCache: persistentLocalCache({ tabManager: persistentMultipleTabManager() }),
});

const DAY = 86400000;
const PAGE = 100;
const state = {
  me: store("personId"),  // gewählter Account auf diesem Gerät
  people: new Map(),      // id → { name }
  entries: [],            // { id, personId, count, date }
  peopleLoaded: false,
  period: "day",
  tab: "board",
  filter: "all",
  limit: PAGE,
};

const onDbError = (err) => {
  console.error(err);
  problem("Keine Verbindung zur Datenbank. Prüfe dein Internet. Falls die App neu ist: Wurden die Regeln mit «firebase deploy» veröffentlicht?");
};

onSnapshot(collection(db, "people"), (snap) => {
  state.people = new Map(snap.docs.map((d) => [d.id, d.data()]));
  state.peopleLoaded = true;
  route();
}, onDbError);

onSnapshot(query(collection(db, "entries"), orderBy("createdAt", "desc")), (snap) => {
  state.entries = snap.docs.map((d) => {
    const data = d.data({ serverTimestamps: "estimate" });
    return { id: d.id, personId: data.personId, count: data.count, date: data.createdAt?.toDate() ?? new Date() };
  });
  if (currentView === "main") render();
}, onDbError);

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
let pendingMe = null; // gerade beigetreten, Bestätigung der Datenbank steht noch aus
function setMe(id) {
  state.me = id;
  store("personId", id);
}

// ───────────── Account wählen / beitreten ─────────────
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
  $("pick-list").replaceChildren(...people.map(([id, p]) => {
    const btn = el("button", { className: "secondary big" }, p.name);
    btn.onclick = () => { setMe(id); route(); };
    return btn;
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
    // ID sofort vergeben, damit der Account auch bei langsamer Verbindung gleich da ist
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

$("tabbar").addEventListener("click", (e) => {
  const btn = e.target.closest("button[data-tab]");
  if (!btn) return;
  state.tab = btn.dataset.tab;
  for (const b of $("tabbar").children) b.classList.toggle("active", b === btn);
  window.scrollTo(0, 0);
  render();
});

// ───────────── Eintragen ─────────────
$("open-add").onclick = () => {
  $("add-count").value = "";
  $("add-message").value = "";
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
  const message = $("add-message").value.trim();
  if (!Number.isInteger(count) || count < 1 || count > 1000) {
    return setError("add-error", "Bitte eine Zahl zwischen 1 und 1000 eingeben.");
  }
  $("dlg-add").close();
  try {
    await addDoc(collection(db, "entries"), {
      personId: state.me,
      count,
      ...(message ? { message } : {}),
      createdAt: serverTimestamp(),
    });
    toast(`+${count} eingetragen 💪`);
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
