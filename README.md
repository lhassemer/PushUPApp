# Push-up Duell

Web-App (PWA) für Android und iPhone: Liegestütze eintragen, live vergleichen, Push-Nachricht an die anderen.

**Live:** https://push-up-duell.web.app

- Kein Login: beim Öffnen «Account auswählen» oder «Neue Person beitreten»
- Plus-Knopf → Anzahl eingeben → alle sehen es sofort
- Beim Eintragen kann eine eigene Nachricht an die anderen mitgeschickt werden
- Rangliste für Heute / Woche / Monat / Gesamt
- Verlauf: wer wann wie viele Liegestütze eingetragen hat, nach Person filterbar
- Push-Benachrichtigung an die anderen, sobald jemand etwas einträgt; optional mit eigener Nachricht

**Wichtig:** Ohne Login kann jeder mitmachen, der die Adresse der App kennt.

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
| `public/app.js` | Logik (Eintragen, Rangliste, Verlauf, Push aktivieren) |
| `public/firebase-config.js` | Projektdaten von Firebase (nicht geheim) |
| `public/firebase-messaging-sw.js` | Empfängt Push im Hintergrund |
| `firestore.rules` | Was in der Datenbank erlaubt ist |
| `functions/index.js` | Verschickt die Push-Nachrichten |
| `.github/workflows/deploy.yml` | Automatisches Veröffentlichen |

## Datenbank
Firestore im Firebase-Projekt `push-up-duell` (Standort Zürich), Sammlungen:
- `people`: Personen `{ name, createdAt }`
- `entries`: Einträge `{ personId, count, createdAt, message? }`; `message` ist optional (max. 100 Zeichen)
- `pushTokens`: Geräte für Push `{ personId, updatedAt }`

Einträge lassen sich 24 Stunden lang löschen, danach sind sie fest (siehe `firestore.rules`).

## Auf dem Handy installieren
**Android (Chrome):** Adresse öffnen → Menü (⋮) → «App installieren».

**iPhone (Safari):** Adresse öffnen → «Teilen» → «Zum Home-Bildschirm». Push funktioniert
auf dem iPhone nur, wenn die App vom Home-Bildschirm aus geöffnet wird (ab iOS 16.4).

Dann: Account wählen oder beitreten → Zahnrad → **Push-Benachrichtigungen aktivieren**.
