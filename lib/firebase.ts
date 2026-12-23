// Import the functions you need from the SDKs you need
import { initializeApp, getApps } from "firebase/app";
import { initializeFirestore, memoryLocalCache } from "firebase/firestore";
import { getAuth } from "firebase/auth";

// Your web app's Firebase configuration
const firebaseConfig = {
  apiKey: process.env.NEXT_PUBLIC_FIREBASE_API_KEY,
  authDomain: process.env.NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN,
  projectId: process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID,
  storageBucket: process.env.NEXT_PUBLIC_FIREBASE_STORAGE_BUCKET,
  messagingSenderId: process.env.NEXT_PUBLIC_FIREBASE_MESSAGING_SENDER_ID,
  appId: process.env.NEXT_PUBLIC_FIREBASE_APP_ID
};

// Initialize Firebase
let app;
if (!getApps().length) {
    app = initializeApp(firebaseConfig);
} else {
    app = getApps()[0];
}

// Enable auto-detect long polling to resolve WebChannel Listen 400 errors.
// Cache in memoria (dicembre 2026): la cache persistente multi-scheda (IndexedDB) era arrivata a 150 MB e con tante schede
// dell'Hub aperte la rete passava da una sola scheda «principale»: quando quella si bloccava, le altre restavano su
// «Sto leggendo…» e le modifiche non partivano. Ogni scheda ora parla da sola con Firestore.
export const db = initializeFirestore(app, {
  experimentalAutoDetectLongPolling: true,
  localCache: memoryLocalCache(),
});
export const auth = getAuth(app);
