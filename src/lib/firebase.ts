import { sanitizeProgress, type Progress } from "./progress";

/**
 * Firebase mode (optional second persistence layer).
 *
 * The game runs in DEMO MODE (localStorage only) unless all
 * NEXT_PUBLIC_FIREBASE_* env vars are set. When they are, this module
 * lazily loads the Firebase SDK, signs the player in anonymously, and
 * mirrors progress to a per-user Firestore document `users/{uid}`.
 * The matching security rules live in `firestore.rules` at the repo root.
 *
 * Nothing in here may break demo mode: every failure returns null/false
 * and the caller falls back to localStorage.
 */

export interface FirebaseConfig {
  apiKey: string;
  authDomain: string;
  projectId: string;
  storageBucket: string;
  messagingSenderId: string;
  appId: string;
}

export function getFirebaseConfig(): FirebaseConfig | null {
  const cfg: FirebaseConfig = {
    apiKey: process.env.NEXT_PUBLIC_FIREBASE_API_KEY ?? "",
    authDomain: process.env.NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN ?? "",
    projectId: process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID ?? "",
    storageBucket: process.env.NEXT_PUBLIC_FIREBASE_STORAGE_BUCKET ?? "",
    messagingSenderId: process.env.NEXT_PUBLIC_FIREBASE_MESSAGING_SENDER_ID ?? "",
    appId: process.env.NEXT_PUBLIC_FIREBASE_APP_ID ?? "",
  };
  return Object.values(cfg).every((v) => v.length > 0) ? cfg : null;
}

export function isFirebaseConfigured(): boolean {
  return getFirebaseConfig() !== null;
}

export interface CloudSession {
  uid: string;
  /** Progress already stored in the cloud, or null if none exists yet. */
  saved: Progress | null;
}

// The Firebase SDK types are heavy; we keep the handles loosely typed and
// confine them to this module.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
type AnyModule = any;

let sessionPromise: Promise<CloudSession | null> | null = null;
let firestoreDb: AnyModule = null;
let firestoreApi: AnyModule = null;

export function initCloudSession(): Promise<CloudSession | null> {
  if (!sessionPromise) sessionPromise = doInit();
  return sessionPromise;
}

async function doInit(): Promise<CloudSession | null> {
  const config = getFirebaseConfig();
  if (!config) return null;
  try {
    const { initializeApp, getApps } = (await import(
      "firebase/app"
    )) as AnyModule;
    const { getAuth, signInAnonymously } = (await import(
      "firebase/auth"
    )) as AnyModule;
    const firestore = (await import("firebase/firestore")) as AnyModule;

    const app = getApps().length > 0 ? getApps()[0] : initializeApp(config);
    const auth = getAuth(app);
    const cred = await signInAnonymously(auth);
    const uid: string = cred.user.uid;

    firestoreDb = firestore.getFirestore(app);
    firestoreApi = firestore;

    const snap = await firestore.getDoc(
      firestore.doc(firestoreDb, "users", uid),
    );
    const saved = snap.exists() ? sanitizeProgress(snap.data()) : null;
    return { uid, saved };
  } catch {
    return null;
  }
}

/** Write progress to the user's Firestore doc. Returns success. */
export async function saveCloudProgress(
  uid: string,
  progress: Progress,
): Promise<boolean> {
  if (!firestoreDb || !firestoreApi) return false;
  try {
    const { doc, setDoc } = firestoreApi;
    await setDoc(doc(firestoreDb, "users", uid), {
      ...progress,
      updatedAt: Date.now(),
    });
    return true;
  } catch {
    return false;
  }
}
