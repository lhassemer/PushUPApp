// Schickt allen anderen eine Push-Nachricht, sobald jemand Liegestütze einträgt.
const { onDocumentCreated } = require("firebase-functions/v2/firestore");
const { onCall } = require("firebase-functions/v2/https");
const { initializeApp } = require("firebase-admin/app");
const { getFirestore } = require("firebase-admin/firestore");
const { getMessaging } = require("firebase-admin/messaging");

initializeApp();

// Muss zum Standort der Firestore-Datenbank passen.
const REGION = "europe-west6"; // Zürich

function dateKey() {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Europe/Zurich", year: "numeric", month: "2-digit", day: "2-digit",
  }).formatToParts(new Date());
  const part = (type) => parts.find((p) => p.type === type).value;
  return `${part("year")}-${part("month")}-${part("day")}`;
}

function decodeXml(value) {
  return value
    .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, "$1")
    .replace(/&#(\d+);/g, (_, code) => String.fromCodePoint(Number(code)))
    .replace(/&#x([0-9a-f]+);/gi, (_, code) => String.fromCodePoint(parseInt(code, 16)))
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'");
}

function xmlTag(xml, name) {
  const match = xml.match(new RegExp(`<${name}(?:\\s[^>]*)?>([\\s\\S]*?)</${name}>`, "i"));
  return match ? decodeXml(match[1]).replace(/<[^>]*>/g, "").trim() : "";
}

async function fetchDailyFact() {
  const query = encodeURIComponent("(Natur OR Wissenschaft OR Technik OR Geschichte) (Entdeckung OR kurios OR erstaunlich)");
  const url = `https://news.google.com/rss/search?q=${query}&hl=de&gl=CH&ceid=CH:de`;
  const response = await fetch(url, {
    headers: { "User-Agent": "Push-up-Duell/1.0 (daily fact feed)" },
    signal: AbortSignal.timeout(10000),
  });
  if (!response.ok) throw new Error(`Nachrichten-Feed antwortete mit HTTP ${response.status}`);
  const xml = await response.text();
  const cutoff = Date.now() - 14 * 86400000;
  const items = [...xml.matchAll(/<item(?:\s[^>]*)?>([\s\S]*?)<\/item>/gi)]
    .map((match) => {
      const item = match[1];
      const title = xmlTag(item, "title");
      const link = xmlTag(item, "link");
      const source = xmlTag(item, "source");
      const publishedAt = xmlTag(item, "pubDate");
      return { title, link, source, publishedAt };
    })
    .filter((item) => item.title && item.link && item.source
      && item.link.startsWith("https://news.google.com/")
      && Number.isFinite(Date.parse(item.publishedAt))
      && Date.parse(item.publishedAt) >= cutoff);

  if (!items.length) throw new Error("Der Nachrichten-Feed enthält keine aktuellen passenden Meldungen.");

  const seed = [...dateKey()].reduce((sum, char) => sum + char.charCodeAt(0), 0);
  const item = items[seed % items.length];
  const parsedLink = new URL(item.link);
  if (parsedLink.protocol !== "https:") throw new Error("Ungültiger Nachrichten-Link");
  return {
    date: dateKey(),
    title: item.title,
    source: item.source,
    link: parsedLink.toString(),
    publishedAt: new Date(item.publishedAt).toISOString(),
  };
}

function publicFact(data) {
  return {
    date: data.date,
    title: data.title,
    source: data.source,
    link: data.link,
    publishedAt: data.publishedAt,
  };
}

async function getOrCreateDailyFact() {
  const db = getFirestore();
  const ref = db.collection("dailyFacts").doc(dateKey());
  const existing = await ref.get();
  if (existing.exists) return publicFact(existing.data());

  const fact = await fetchDailyFact();
  return db.runTransaction(async (transaction) => {
    const current = await transaction.get(ref);
    if (current.exists) return publicFact(current.data());
    transaction.set(ref, { ...fact, updatedAt: new Date() });
    return fact;
  });
}

exports.getDailyFact = onCall({ region: REGION }, async () => getOrCreateDailyFact());

exports.notifyOnPushups = onDocumentCreated(
  { document: "entries/{entryId}", region: REGION },
  async (event) => {
    const entry = event.data && event.data.data();
    if (!entry || !entry.personId || !entry.count) return;

    const db = getFirestore();
    // Einfache Abfragen ohne Zusatz-Index (die Summe wird hier im Code gebildet)
    const [personSnap, tokenSnap, entriesSnap] = await Promise.all([
      db.doc(`people/${entry.personId}`).get(),
      db.collection("pushTokens").get(),
      db.collection("entries").where("personId", "==", entry.personId).get(),
    ]);

    const tokens = tokenSnap.docs
      .filter((d) => d.data().personId !== entry.personId)
      .map((d) => d.id);
    if (!tokens.length) return;

    const name = (personSnap.exists && personSnap.data().name) || "Jemand";
    const total = entriesSnap.docs.reduce((sum, d) => sum + (d.data().count || 0), 0) || entry.count;
    const message = typeof entry.notificationMessage === "string"
      ? entry.notificationMessage.trim()
      : typeof entry.message === "string" ? entry.message.trim() : "";
    const notificationBody = message.length > 120 ? `${message.slice(0, 117)}…` : message;

    const res = await getMessaging().sendEachForMulticast({
      tokens,
      notification: {
        title: `${name}: +${entry.count} Liegestütze 💪`,
        body: notificationBody || `Gesamt jetzt ${total}. Zieh nach!`,
      },
      webpush: {
        notification: { icon: "/icons/icon-192.png", badge: "/icons/icon-192.png" },
        headers: { Urgency: "high" },
      },
    });

    // Abgelaufene Geräte-Tokens aufräumen
    const dead = [];
    res.responses.forEach((r, i) => {
      const code = r.error && r.error.code;
      if (
        code === "messaging/registration-token-not-registered" ||
        code === "messaging/invalid-registration-token"
      ) {
        dead.push(db.doc(`pushTokens/${tokens[i]}`).delete());
      } else if (r.error) {
        console.warn("Push fehlgeschlagen:", code);
      }
    });
    await Promise.all(dead);
  }
);
