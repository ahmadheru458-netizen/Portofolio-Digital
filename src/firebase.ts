import { initializeApp, getApps } from 'firebase/app';
import {
  FacebookAuthProvider,
  GoogleAuthProvider,
  browserLocalPersistence,
  getAuth,
  inMemoryPersistence,
  initializeAuth,
  onAuthStateChanged,
  setPersistence,
  signInWithPopup,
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

export const activeFirebaseConfig: {
  projectId: string;
  appId: string;
  apiKey: string;
  authDomain: string;
  firestoreDatabaseId: string;
  storageBucket: string;
  messagingSenderId: string;
  measurementId: string;
  oAuthClientId: string;
  recaptchaSiteKey: string;
} = usingEnvFirebaseOverride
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
  : {
      ...firebaseAppletConfig,
      firestoreDatabaseId:
        (firebaseAppletConfig as { firestoreDatabaseId?: string }).firestoreDatabaseId || '(default)',
    };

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

export const WORKSPACE_DRIVE_SCOPES = ['https://www.googleapis.com/auth/drive.file'];

export const googleProvider = new GoogleAuthProvider();
WORKSPACE_DRIVE_SCOPES.forEach((scope) => googleProvider.addScope(scope));
googleProvider.setCustomParameters({ prompt: 'select_account' });

export const facebookProvider = new FacebookAuthProvider();
facebookProvider.addScope('email');
facebookProvider.setCustomParameters({ display: 'popup' });

// Strictly in-memory OAuth access token cache for Google Drive uploads (never stored in localStorage/sessionStorage)
let cachedDriveAccessToken: string | null = null;
let cachedDriveAccountEmail: string | null = null;
const driveTokenListeners = new Set<() => void>();

function notifyDriveTokenListeners() {
  driveTokenListeners.forEach((fn) => {
    try {
      fn();
    } catch {
      // Ignore subscriber errors
    }
  });
}

export function setCachedDriveAccessToken(token: string | null, email?: string | null): void {
  cachedDriveAccessToken = token && token.trim() ? token.trim() : null;
  cachedDriveAccountEmail = cachedDriveAccessToken && email ? email.trim().toLowerCase() : null;
  notifyDriveTokenListeners();
}

export function clearCachedDriveAccessToken(): void {
  cachedDriveAccessToken = null;
  cachedDriveAccountEmail = null;
  notifyDriveTokenListeners();
}

export function getCachedDriveAccessToken(): string | null {
  return cachedDriveAccessToken;
}

export function getCachedDriveAccountEmail(): string | null {
  return cachedDriveAccountEmail;
}

export function subscribeDriveTokenState(listener: () => void): () => void {
  driveTokenListeners.add(listener);
  return () => {
    driveTokenListeners.delete(listener);
  };
}

if (typeof window !== 'undefined') {
  onAuthStateChanged(auth, (fbUser) => {
    if (!fbUser) {
      if (cachedDriveAccessToken) {
        clearCachedDriveAccessToken();
      }
    }
  });
}

export async function requestGoogleDriveAccessToken(loginHint?: string): Promise<{
  accessToken: string;
  email: string;
}> {
  const driveProvider = new GoogleAuthProvider();
  WORKSPACE_DRIVE_SCOPES.forEach((scope) => driveProvider.addScope(scope));
  if (loginHint && loginHint.trim()) {
    driveProvider.setCustomParameters({
      prompt: 'select_account',
      login_hint: loginHint.trim(),
    });
  } else {
    driveProvider.setCustomParameters({ prompt: 'select_account' });
  }

  const result = await signInWithPopup(auth, driveProvider);
  const credential = GoogleAuthProvider.credentialFromResult(result);
  if (!credential?.accessToken) {
    throw new Error(
      'Token akses Google Drive tidak diterima dari jendela masuk Google. Silakan coba lagi dan centang izin Google Drive.'
    );
  }
  const email = (
    result.user.email ||
    result.user.providerData?.find((p) => Boolean(p?.email))?.email ||
    ''
  )
    .trim()
    .toLowerCase();
  setCachedDriveAccessToken(credential.accessToken, email);
  return { accessToken: credential.accessToken, email };
}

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

