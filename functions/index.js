// Schickt allen anderen eine Push-Nachricht, sobald jemand Liegestütze einträgt.
const { onDocumentCreated } = require("firebase-functions/v2/firestore");
const { initializeApp } = require("firebase-admin/app");
const { getFirestore } = require("firebase-admin/firestore");
const { getMessaging } = require("firebase-admin/messaging");

initializeApp();

// Muss zum Standort der Firestore-Datenbank passen.
const REGION = "europe-west6"; // Zürich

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
    const message = typeof entry.message === "string" ? entry.message.trim() : "";

    const res = await getMessaging().sendEachForMulticast({
      tokens,
      notification: {
        title: `${name}: +${entry.count} Liegestütze 💪`,
        body: message || `Gesamt jetzt ${total}. Zieh nach!`,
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
