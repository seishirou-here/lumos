import { getApp, getApps, initializeApp, type FirebaseApp } from 'firebase/app';
import {
  getAuth,
  GoogleAuthProvider,
  signInWithPopup,
  signInWithRedirect,
  signOut,
  type Auth,
} from 'firebase/auth';
import {
  clearIndexedDbPersistence,
  getFirestore,
  initializeFirestore,
  persistentLocalCache,
  persistentMultipleTabManager,
  terminate,
  type Firestore,
} from 'firebase/firestore';

const firebaseConfig = {
  apiKey: import.meta.env.VITE_FIREBASE_API_KEY?.trim() ?? '',
  authDomain: import.meta.env.VITE_FIREBASE_AUTH_DOMAIN?.trim() ?? '',
  projectId: import.meta.env.VITE_FIREBASE_PROJECT_ID?.trim() ?? '',
  storageBucket: import.meta.env.VITE_FIREBASE_STORAGE_BUCKET?.trim() ?? '',
  messagingSenderId: import.meta.env.VITE_FIREBASE_MESSAGING_SENDER_ID?.trim() ?? '',
  appId: import.meta.env.VITE_FIREBASE_APP_ID?.trim() ?? '',
};

/** Optional owner email lock on the client (server-side enforcement lives in `firestore.rules`). */
export const allowedEmail = (import.meta.env.VITE_ALLOWED_EMAIL?.trim() ?? '').toLowerCase();

export const isFirebaseConfigured = Boolean(
  firebaseConfig.apiKey &&
    firebaseConfig.authDomain &&
    firebaseConfig.projectId &&
    firebaseConfig.appId,
);

let app: FirebaseApp | null = null;
let authInstance: Auth | null = null;
let dbInstance: Firestore | null = null;

if (isFirebaseConfigured) {
  const alreadyInitialized = getApps().length > 0;
  app = alreadyInitialized ? getApp() : initializeApp(firebaseConfig);
  authInstance = getAuth(app);

  if (alreadyInitialized) {
    dbInstance = getFirestore(app);
  } else {
    try {
      dbInstance = initializeFirestore(app, {
        localCache: persistentLocalCache({
          tabManager: persistentMultipleTabManager(),
        }),
      });
    } catch {
      dbInstance = getFirestore(app);
    }
  }
}

export const firebaseApp = app;
export const auth = authInstance;
export const db = dbInstance;

const googleProvider = new GoogleAuthProvider();
googleProvider.setCustomParameters({ prompt: 'select_account' });

export async function signInWithGoogle(): Promise<void> {
  if (!auth) {
    throw new Error('Firebase Auth belum dikonfigurasi.');
  }

  try {
    await signInWithPopup(auth, googleProvider);
  } catch (error: unknown) {
    const code =
      typeof error === 'object' && error !== null && 'code' in error
        ? String((error as { code: unknown }).code)
        : '';

    if (
      code === 'auth/popup-blocked' ||
      code === 'auth/operation-not-supported-in-this-environment'
    ) {
      await signInWithRedirect(auth, googleProvider);
      return;
    }

    throw error;
  }
}

export interface SignOutOptions {
  /**
   * When true (default for explicit owner sign-out), revokes FCM push tokens while still
   * authorized and clears Firestore's persisted IndexedDB cache so shared browsers retain
   * neither push subscriptions nor cached memos/events.
   */
  revokePushAndClearCache?: boolean;
}

export async function signOutUser(options: SignOutOptions = {}): Promise<void> {
  if (!auth) return;
  const shouldCleanup = options.revokePushAndClearCache !== false;

  if (shouldCleanup) {
    try {
      const { disablePush } = await import('./push');
      await Promise.race([
        disablePush(),
        new Promise<void>((resolve) => setTimeout(resolve, 4_000)),
      ]);
    } catch {
      // Proceed with sign-out even if browser push APIs or network are unavailable.
    }
  }

  await signOut(auth);

  if (shouldCleanup && dbInstance) {
    let terminated = false;
    try {
      await Promise.race([
        (async () => {
          await terminate(dbInstance);
          terminated = true;
          await clearIndexedDbPersistence(dbInstance);
        })(),
        new Promise<void>((resolve) => setTimeout(resolve, 2_500)),
      ]);
    } catch {
      // Multi-tab contention can prevent immediate IndexedDB deletion; reload still resets state.
    }
    if (terminated && typeof window !== 'undefined') {
      window.location.reload();
    }
  }
}
