# Push-up Duell

Web-App (PWA) für Android und iPhone: Liegestütze eintragen, live vergleichen und Tagesbeiträge teilen – ohne Login.

**Live:** https://push-up-duell.web.app

- Beim Öffnen einen Account auswählen oder eine neue Person hinzufügen
- Plus-Knopf → Anzahl eingeben → alle sehen es sofort
- Beim Eintragen kann separat ein Tagesbeitrag (max. 280 Zeichen) geteilt und eine Push-Nachricht (max. 100 Zeichen) an die anderen gesendet werden
- Wische nach rechts für den Tagesbeitrags-Feed und nach links für den aktuellen Tagesfund
- Die Tagesfakten-Seite zeigt zusätzlich ein tägliches Alltags- oder Reisewort auf Englisch, Chinesisch mit Pinyin und Koreanisch mit Umschrift
- Jeder heute gespeicherte Trainingseintrag schaltet für den eigenen Account ein chinesisches und koreanisches Trainingswort mit Aussprachehilfe frei – unabhängig von der Anzahl Liegestütze; am nächsten Tag beginnt die Liste wieder leer
- Rangliste für Heute / Woche / Monat / Gesamt
- Verlauf: wer wann wie viele Liegestütze eingetragen hat, nach Person filterbar
- Push-Benachrichtigung an die anderen, sobald jemand etwas einträgt; optional mit eigener Nachricht

Der Tagesfund ist ein einzelner Satz: abwechselnd ein Schweizer Google-Trend mit Link zu
aktuellen Hintergründen oder ein Fun Fact aus einer kuratierten Sammlung. Wenn Google Trends
nicht erreichbar ist, wird ersatzweise ein Fun Fact angezeigt. Ein separates tägliches
Alltags- und Reisewort wird auf Englisch, Chinesisch (mit Pinyin) und Koreanisch (mit Umschrift)
angezeigt.
Fotos sind vorerst zurückgestellt, bis Speicherort und mögliche Kosten geklärt sind.

## Änderungen machen (automatisch veröffentlicht)

Jeder Push auf den Branch `main` wird von GitHub Actions automatisch veröffentlicht
(Webseite, Datenbank-Regeln und Push-Funktion). Das dauert ca. 1–3 Minuten.
Den Fortschritt siehst du im Reiter **Actions** dieses Repositorys.

**Im Browser, ohne Installation:** Auf der Repository-Seite die Taste `.` drücken.
Es öffnet sich ein Editor. Datei ändern → links «Source Control» → Nachricht eingeben →
**Commit & Push**. Kurz danach ist die Änderung live.

**Auf dem eigenen Computer:**
```
git clone https://github.com/lhassemer/PushUPApp.git
# ... Dateien ändern ...
git add -A
git commit -m "Was ich geändert habe"
git pull --rebase    # falls der andere inzwischen etwas gepusht hat
git push
```

Ist ein Lauf im Reiter **Actions** rot, ist die Änderung nicht online gegangen.
Die Live-App bleibt dann auf dem letzten funktionierenden Stand.

## Dateien
| Datei | Zweck |
|---|---|
| `public/index.html` | Bildschirme und Texte |
| `public/styles.css` | Farben und Aussehen |
| `public/app.js` | Logik (Eintragen, Seiten, Rangliste, Verlauf, Push) |
| `public/firebase-config.js` | Projektdaten von Firebase (nicht geheim) |
| `public/firebase-messaging-sw.js` | Empfängt Push im Hintergrund |
| `firestore.rules` | Öffentlicher Datenzugriff und Eingabevalidierung |
| `functions/index.js` | Verschickt Push-Nachrichten und aktualisiert den Tagesfund |
| `.github/workflows/deploy.yml` | Automatisches Veröffentlichen |

## Öffentlicher Zugriff
Es gibt keine Anmeldung: Wer den App-Link kennt, kann Namen und Trainingsdaten sehen,
einen Account auswählen oder einen neuen anlegen. Das gilt auch für die Tagesbeiträge.
Die Regeln begrenzen weiterhin gültige Namen, Push-up-Zahlen und Textlängen.

Beim ersten Aufruf des Tages wird ein aktueller Schweizer Google-Trend oder ein Fun Fact geladen
und gespeichert, sodass alle denselben Fund sehen. Bei Trends wird eine aktuelle Quelle verlinkt.
Die Community-Beiträge im Feed stammen von den Teilnehmenden selbst; externe Social-Media-
Feeds werden nicht eingebunden.

## Datenbank
Firestore im Firebase-Projekt `push-up-duell` (Standort Zürich), Sammlungen:
- `people`: Personen `{ name, createdAt }`
- `entries`: Einträge `{ personId, count, createdAt, notificationMessage?, dayPost? }`; Push-Nachricht max. 100, Tagesbeitrag max. 280 Zeichen
- `pushTokens`: Geräte für Push `{ personId, updatedAt }`
- `dailyFacts`: täglicher Ein-Satz-Trend oder Fun Fact; das tägliche Sprachwort liegt kuratiert in der App

Einträge lassen sich 24 Stunden lang löschen, danach sind sie fest (siehe `firestore.rules`).

## Auf dem Handy installieren
**Android (Chrome):** Adresse öffnen → Menü (⋮) → «App installieren».

**iPhone (Safari):** Adresse öffnen → «Teilen» → «Zum Home-Bildschirm». Push funktioniert
auf dem iPhone nur, wenn die App vom Home-Bildschirm aus geöffnet wird (ab iOS 16.4).

Dann: Account auswählen oder beitreten → Zahnrad → **Push-Benachrichtigungen aktivieren**.
