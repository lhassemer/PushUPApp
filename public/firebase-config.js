// Firebase-Daten des Projekts «Push-up Duell».
// Diese Datei wird von der App UND vom Service Worker geladen.
// Die Werte sind nicht geheim: Der Zugriff wird über firestore.rules geschützt.

self.FIREBASE_CONFIG = {
  apiKey: "AIzaSyD0hmdk-eXHafjzALeOoXS2F7dwpMmDlYw",
  authDomain: "push-up-duell.firebaseapp.com",
  projectId: "push-up-duell",
  storageBucket: "push-up-duell.firebasestorage.app",
  messagingSenderId: "995052515899",
  appId: "1:995052515899:web:a77f42322c1a93e727e21e",
};

// Öffentlicher Web-Push-Schlüssel (Projekteinstellungen → Cloud Messaging)
self.VAPID_KEY = "BMRLRieCEW8k3zlpHY7ThXhfCWACcaRsNRBsEr56iomwIFUu0e4qP4ckNHVfQxmDM_QyH2ab5Ta_LEEvhSci6bg";
