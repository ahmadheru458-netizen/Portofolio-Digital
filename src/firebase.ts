import { initializeApp, getApps } from 'firebase/app';
import {
  FacebookAuthProvider,
  GoogleAuthProvider,
  browserLocalPersistence,
  getAuth,
  inMemoryPersistence,
  initializeAuth,
  setPersistence,
} from 'firebase/auth';
import { getFirestore, doc, getDocFromServer } from 'firebase/firestore';
import firebaseAppletConfig from '../firebase-applet-config.json';

function cleanEnv(raw: unknown): string {
  if (typeof raw !== 'string') return '';
  const trimmed = raw.trim().replace(/^["']+|["']+$/g, '').trim();
  if (!trimmed || /^YOUR_/i.test(trimmed) || trimmed === 'MY_APP_URL') {
    return '';
  }
  return trimmed;
}

const envApiKey = cleanEnv(import.meta.env.VITE_FIREBASE_API_KEY);
const envAuthDomain = cleanEnv(import.meta.env.VITE_FIREBASE_AUTH_DOMAIN);
const envProjectId = cleanEnv(import.meta.env.VITE_FIREBASE_PROJECT_ID);
const envStorageBucket = cleanEnv(import.meta.env.VITE_FIREBASE_STORAGE_BUCKET);
const envMessagingSenderId = cleanEnv(import.meta.env.VITE_FIREBASE_MESSAGING_SENDER_ID);
const envAppId = cleanEnv(import.meta.env.VITE_FIREBASE_APP_ID);
const envDatabaseId = cleanEnv(import.meta.env.VITE_FIREBASE_DATABASE_ID);

export const usingEnvFirebaseOverride = Boolean(envApiKey && envProjectId && envAppId);

export const activeFirebaseConfig = usingEnvFirebaseOverride
  ? {
      projectId: envProjectId,
      appId: envAppId,
      apiKey: envApiKey,
      authDomain: envAuthDomain || `${envProjectId}.firebaseapp.com`,
      firestoreDatabaseId: envDatabaseId || '(default)',
      storageBucket: envStorageBucket || `${envProjectId}.firebasestorage.app`,
      messagingSenderId: envMessagingSenderId || '',
      measurementId: '',
      oAuthClientId: '',
      recaptchaSiteKey: '',
    }
  : firebaseAppletConfig;

export const isFirebaseConfigValid = Boolean(
  activeFirebaseConfig.apiKey &&
    activeFirebaseConfig.projectId &&
    activeFirebaseConfig.appId
);

export const isGoogleHostedStarterProject =
  Boolean(activeFirebaseConfig.projectId) &&
  activeFirebaseConfig.projectId.startsWith('gen-lang-client-');

export const OFFICIAL_APP_URL = cleanEnv(import.meta.env.VITE_OFFICIAL_APP_URL).replace(
  /\/+$/,
  ''
);

const defaultApp =
  getApps().find((a) => a.name === '[DEFAULT]') ?? initializeApp(activeFirebaseConfig);

export const db = getFirestore(
  defaultApp,
  activeFirebaseConfig.firestoreDatabaseId || '(default)'
);
export const auth = getAuth(defaultApp);
if (typeof window !== 'undefined') {
  setPersistence(auth, browserLocalPersistence).catch(() => {
    // Fallback gracefully in restricted browser contexts
  });
}

export const googleProvider = new GoogleAuthProvider();
googleProvider.setCustomParameters({ prompt: 'select_account' });

export const facebookProvider = new FacebookAuthProvider();
facebookProvider.addScope('email');
facebookProvider.setCustomParameters({ display: 'popup' });

export function getSecondaryAuth() {
  const existing = getApps().find((a) => a.name === 'AdminProvisioner');
  if (existing) {
    const secAuth = getAuth(existing);
    setPersistence(secAuth, inMemoryPersistence).catch(() => {});
    return secAuth;
  }
  const secondaryApp = initializeApp(activeFirebaseConfig, 'AdminProvisioner');
  try {
    return initializeAuth(secondaryApp, { persistence: inMemoryPersistence });
  } catch {
    const secAuth = getAuth(secondaryApp);
    setPersistence(secAuth, inMemoryPersistence).catch(() => {});
    return secAuth;
  }
}

export const PRIMARY_ADMIN_EMAIL = 'ahmad.heru458@guru.smk.belajar.id';

export enum OperationType {
  CREATE = 'create',
  UPDATE = 'update',
  DELETE = 'delete',
  LIST = 'list',
  GET = 'get',
  WRITE = 'write',
}

export interface FirestoreErrorInfo {
  error: string;
  operationType: OperationType;
  path: string | null;
  authInfo: {
    userId?: string | null;
    email?: string | null;
    emailVerified?: boolean | null;
    isAnonymous?: boolean | null;
    tenantId?: string | null;
    providerInfo?: {
      providerId?: string | null;
      email?: string | null;
    }[];
  };
}

export function handleFirestoreError(
  error: unknown,
  operationType: OperationType,
  path: string | null
): never {
  const errInfo: FirestoreErrorInfo = {
    error: error instanceof Error ? error.message : String(error),
    authInfo: {
      userId: auth.currentUser?.uid ?? null,
      email: auth.currentUser?.email ?? null,
      emailVerified: auth.currentUser?.emailVerified ?? null,
      isAnonymous: auth.currentUser?.isAnonymous ?? null,
      tenantId: auth.currentUser?.tenantId ?? null,
      providerInfo:
        auth.currentUser?.providerData?.map((provider) => ({
          providerId: provider.providerId,
          email: provider.email,
        })) ?? [],
    },
    operationType,
    path,
  };
  console.error('Firestore Error:', JSON.stringify(errInfo));
  throw new Error(JSON.stringify(errInfo));
}

export interface FirestoreHealthResult {
  connected: boolean;
  reason?: 'offline' | 'config_error' | 'database_not_found' | 'rules_missing';
  message?: string;
}

export async function checkFirestoreHealth(): Promise<FirestoreHealthResult> {
  if (!isFirebaseConfigValid) {
    return {
      connected: false,
      reason: 'config_error',
      message: 'Konfigurasi Firebase belum lengkap.',
    };
  }
  try {
    await getDocFromServer(doc(db, 'test', 'connection'));
    return { connected: true };
  } catch (error) {
    const raw = error instanceof Error ? error.message.toLowerCase() : String(error).toLowerCase();
    if (raw.includes('the client is offline')) {
      console.error('Koneksi Firestore offline. Periksa konfigurasi Firebase.');
      return {
        connected: false,
        reason: 'offline',
        message: 'Koneksi ke server Firestore sedang offline atau terblokir jaringan.',
      };
    }
    if (raw.includes('not-found') || raw.includes('does not exist')) {
      return {
        connected: false,
        reason: 'database_not_found',
        message: `Database Firestore "${activeFirebaseConfig.firestoreDatabaseId || '(default)'}" belum ditemukan di proyek ${activeFirebaseConfig.projectId}.`,
      };
    }
    if (raw.includes('permission-denied') || raw.includes('missing or insufficient permissions')) {
      return {
        connected: true,
        reason: 'rules_missing',
        message: 'Server terhubung, namun aturan keamanan Firestore (firestore.rules) belum diterapkan pada proyek ini.',
      };
    }
    return { connected: true };
  }
}

export async function testFirestoreConnection(): Promise<boolean> {
  const health = await checkFirestoreHealth();
  return health.connected;
}

