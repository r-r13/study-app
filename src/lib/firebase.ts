import { initializeApp, getApps, type FirebaseApp } from "firebase/app";
import { connectAuthEmulator, getAuth, type Auth } from "firebase/auth";
import {
  connectFirestoreEmulator,
  getFirestore,
  type Firestore,
} from "firebase/firestore";

export interface FirebaseServices {
  auth: Auth;
  db: Firestore;
}

let initPromise: Promise<FirebaseServices | null> | null = null;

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

function connectServices(app: FirebaseApp): FirebaseServices {
  const services = { auth: getAuth(app), db: getFirestore(app) };

  // Local testing only; stripped from production builds.
  if (import.meta.env.DEV && import.meta.env.VITE_USE_EMULATORS === "true") {
    connectAuthEmulator(services.auth, "http://127.0.0.1:9099");
    connectFirestoreEmulator(services.db, "127.0.0.1", 8080);
  }

  return services;
}

async function initFirebase(): Promise<FirebaseServices | null> {
  try {
    let config = getEnvFirebaseConfig();

    if (!config) {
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
    return connectServices(app);
  } catch {
    return null;
  }
}

export async function getFirebase(): Promise<FirebaseServices | null> {
  if (!initPromise) initPromise = initFirebase();
  const services = await initPromise;
  // Allow a retry after a failed load (e.g. the device was offline).
  if (!services) initPromise = null;
  return services;
}

export async function getDb(): Promise<Firestore | null> {
  return (await getFirebase())?.db ?? null;
}
