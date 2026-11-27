// Schickt allen anderen eine Push-Nachricht, sobald jemand Liegestütze einträgt.
const { onDocumentCreated } = require("firebase-functions/v2/firestore");
const { onCall } = require("firebase-functions/v2/https");
const { initializeApp } = require("firebase-admin/app");
const { getFirestore } = require("firebase-admin/firestore");
const { getMessaging } = require("firebase-admin/messaging");

initializeApp();

// Muss zum Standort der Firestore-Datenbank passen.
const REGION = "europe-west6"; // Zürich

const FUN_FACTS = [
  "Ein Oktopus hat drei Herzen: zwei pumpen Blut zu den Kiemen, eins in den restlichen Körper.",
  "Ein Tag auf der Venus dauert länger als ein Venusjahr.",
  "Das Licht der Sonne braucht ungefähr acht Minuten und zwanzig Sekunden bis zur Erde.",
  "Der Mond entfernt sich jedes Jahr rund 3,8 Zentimeter von der Erde.",
  "Ein Tag auf Jupiter dauert knapp zehn Stunden.",
  "Botanisch gesehen sind Bananen Beeren, Erdbeeren aber nicht.",
  "Wombats produzieren würfelförmigen Kot, damit er nicht wegrollt.",
  "Schmetterlinge schmecken mit Rezeptoren an ihren Füßen.",
  "Seeotter halten sich beim Ruhen manchmal an den Pfoten, damit sie nicht voneinander wegtreiben.",
  "Ein Axolotl kann verlorene Gliedmaßen nachwachsen lassen.",
  "Ein Blitzkanal kann heißer werden als die Oberfläche der Sonne.",
  "Flamingos verdanken ihre rosa Farbe den Farbstoffen in ihrer Nahrung.",
  "Der T-Rex lebte zeitlich näher an uns als am Stegosaurus.",
  "Das Schnabeltier ist ein Säugetier, das Eier legt.",
  "Viele Eulen können ihre Augen kaum bewegen und drehen daher den Kopf, um in andere Richtungen zu schauen.",
  "Eine Kuh hat einen Magen mit vier Abteilungen.",
  "Der Saturn hat im Durchschnitt eine geringere Dichte als Wasser.",
  "Bienen verständigen sich über Richtung und Entfernung von Futterquellen mit einem Schwänzeltanz.",
  "Grosse Tümmler nutzen individuelle Pfeiflaute, um einander gezielt anzusprechen.",
  "Viele Schnecken haben Tausende winzige Zähne auf ihrer Raspelzunge.",
  "Ein Kolibri kann rückwärts fliegen.",
  "Auch die Haut eines Tigers ist gestreift, nicht nur sein Fell.",
  "Ein Krokodil kann seine Zunge nicht herausstrecken.",
  "In Schottland gilt das Einhorn als Nationaltier.",
];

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

function dailyIndex() {
  const [year, month, day] = dateKey().split("-").map(Number);
  return Math.floor(Date.UTC(year, month - 1, day) / 86400000);
}

async function fetchTrendingFact() {
  const response = await fetch("https://trends.google.com/trending/rss?geo=CH", {
    headers: { "User-Agent": "Push-up-Duell/1.0 (daily trend feed)" },
    signal: AbortSignal.timeout(10000),
  });
  if (!response.ok) throw new Error(`Google-Trends-Feed antwortete mit HTTP ${response.status}`);
  const xml = await response.text();
  const cutoff = Date.now() - 48 * 3600000;
  const items = [...xml.matchAll(/<item(?:\s[^>]*)?>([\s\S]*?)<\/item>/gi)]
    .map((match) => {
      const item = match[1];
      const newsItem = item.match(/<ht:news_item(?:\s[^>]*)?>([\s\S]*?)<\/ht:news_item>/i)?.[1] || "";
      const traffic = Number.parseInt(xmlTag(item, "ht:approx_traffic").replace(/\D/g, ""), 10) || 0;
      return {
        topic: xmlTag(item, "title"),
        source: xmlTag(newsItem, "ht:news_item_source") || xmlTag(item, "ht:picture_source"),
        link: xmlTag(newsItem, "ht:news_item_url"),
        traffic,
        publishedAt: xmlTag(item, "pubDate"),
      };
    })
    .filter((item) => item.topic && item.source && item.link.startsWith("https://")
      && Number.isFinite(Date.parse(item.publishedAt)) && Date.parse(item.publishedAt) >= cutoff)
    .sort((a, b) => b.traffic - a.traffic);

  if (!items.length) throw new Error("Der Nachrichten-Feed enthält keine aktuellen passenden Meldungen.");

  const item = items[0];
  const parsedLink = new URL(item.link);
  if (parsedLink.protocol !== "https:") throw new Error("Ungültiger Nachrichten-Link");
  return {
    version: 2,
    date: dateKey(),
    kind: "trend",
    sentence: `Das Thema „${item.topic}“ trendet heute in der Schweiz; aktuelle Hintergründe liefert ${item.source}.`,
    source: `Google Trends Schweiz · ${item.source}`,
    link: parsedLink.toString(),
  };
}

function pickFunFact() {
  return {
    version: 2,
    date: dateKey(),
    kind: "fun",
    sentence: FUN_FACTS[dailyIndex() % FUN_FACTS.length],
  };
}

async function createDailyFact() {
  if (dailyIndex() % 2 === 0) {
    try {
      return await fetchTrendingFact();
    } catch (err) {
      console.warn("Trendfund nicht verfügbar; verwende einen Fun Fact:", err);
    }
  }
  return pickFunFact();
}

function isCurrentFact(data) {
  return data?.version === 2 && typeof data.sentence === "string" && data.sentence.length > 0;
}

function publicFact(data) {
  const fact = {
    version: 2,
    date: data.date,
    kind: data.kind,
    sentence: data.sentence,
  };
  if (typeof data.source === "string") fact.source = data.source;
  if (typeof data.link === "string") fact.link = data.link;
  return fact;
}

async function getOrCreateDailyFact() {
  const db = getFirestore();
  const ref = db.collection("dailyFacts").doc(dateKey());
  const existing = await ref.get();
  if (existing.exists && isCurrentFact(existing.data())) return publicFact(existing.data());

  const fact = await createDailyFact();
  return db.runTransaction(async (transaction) => {
    const current = await transaction.get(ref);
    if (current.exists && isCurrentFact(current.data())) return publicFact(current.data());
    transaction.set(ref, { ...fact, updatedAt: new Date() });
    return publicFact(fact);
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
