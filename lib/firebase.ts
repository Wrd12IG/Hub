// Import the functions you need from the SDKs you need
import { initializeApp, getApps } from "firebase/app";
import { initializeFirestore, persistentLocalCache, persistentMultipleTabManager, memoryLocalCache } from "firebase/firestore";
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
// Cache locale persistente (IndexedDB): al ricaricamento tasks, progetti e clienti arrivano subito dal disco e dalla rete
// scendono solo le differenze, invece di riscaricare tutta la collezione ogni volta. Multi-tab: più schede condividono
// la stessa cache. Sul server (SSR) e dove IndexedDB manca si resta in memoria.
const canPersist = typeof window !== 'undefined' && typeof indexedDB !== 'undefined';
export const db = initializeFirestore(app, {
  experimentalAutoDetectLongPolling: true,
  localCache: canPersist ? persistentLocalCache({ tabManager: persistentMultipleTabManager() }) : memoryLocalCache(),
});
export const auth = getAuth(app);
