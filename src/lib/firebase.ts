import { initializeApp, getApps, type FirebaseApp } from "firebase/app";
import { getFirestore, type Firestore } from "firebase/firestore";

let dbInstance: Firestore | null = null;
let initPromise: Promise<Firestore | null> | null = null;

function getEnvFirebaseConfig() {
  const apiKey = import.meta.env.VITE_FIREBASE_API_KEY;
  const projectId = import.meta.env.VITE_FIREBASE_PROJECT_ID;
  if (!apiKey || !projectId) return null;

  return {
    apiKey,
    authDomain: import.meta.env.VITE_FIREBASE_AUTH_DOMAIN,
    projectId,
    storageBucket: import.meta.env.VITE_FIREBASE_STORAGE_BUCKET,
    messagingSenderId: import.meta.env.VITE_FIREBASE_MESSAGING_SENDER_ID,
    appId: import.meta.env.VITE_FIREBASE_APP_ID,
  };
}

export async function getDb(): Promise<Firestore | null> {
  if (dbInstance) return dbInstance;
  if (initPromise) return initPromise;

  initPromise = (async () => {
    try {
      let config = getEnvFirebaseConfig();

      if (!config && typeof window !== "undefined") {
        // Firebase Hosting automatically serves /__/firebase/init.json
        const res = await fetch("/__/firebase/init.json");
        if (res.ok) {
          const json = await res.json();
          if (json?.projectId && json?.apiKey) {
            config = json;
          }
        }
      }

      if (!config) return null;

      const app: FirebaseApp =
        getApps().length > 0 ? getApps()[0] : initializeApp(config);
      dbInstance = getFirestore(app);
      return dbInstance;
    } catch {
      return null;
    }
  })();

  return initPromise;
}
