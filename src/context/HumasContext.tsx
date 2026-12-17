import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import {
  GoogleAuthProvider,
  User,
  createUserWithEmailAndPassword,
  getRedirectResult,
  onAuthStateChanged,
  sendEmailVerification,
  sendPasswordResetEmail,
  signInWithEmailAndPassword,
  signInWithPopup,
  signOut,
  updateProfile,
} from 'firebase/auth';
import {
  addDoc,
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  limit,
  onSnapshot,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  writeBatch,
} from 'firebase/firestore';
import {
  FirestoreHealthResult,
  OperationType,
  PRIMARY_ADMIN_EMAIL,
  activeFirebaseConfig,
  auth,
  checkFirestoreHealth,
  clearCachedDriveAccessToken,
  db,
  facebookProvider,
  getCachedDriveAccessToken,
  getCachedDriveAccountEmail,
  getSecondaryAuth,
  googleProvider,
  handleFirestoreError,
  requestGoogleDriveAccessToken,
  setCachedDriveAccessToken,
  subscribeDriveTokenState,
} from '../firebase';
import {
  ActivityGallery,
  AdminCredential,
  InquiryStatus,
  MouPartner,
  PartnershipInquiry,
  PublicationProof,
  RoleInvite,
  RoleRequest,
  StaffAccount,
  StaffRole,
} from '../types/humas';
import {
  INITIAL_ACTIVITY_GALLERY,
  INITIAL_INQUIRIES,
  INITIAL_MOU_PARTNERS,
  INITIAL_PUBLICATION_PROOFS,
} from '../data/seedData';
import {
  DriveFileFolder,
  DriveUploadResult,
  GasAuthContext,
  GasAuthStatusInfo,
  SpreadsheetStaffLists,
  SpreadsheetStaffRowPayload,
  SpreadsheetSyncResult,
  SpreadsheetUserSession,
  approveSpreadsheetRoleRequest,
  claimPrimaryAdminViaSpreadsheet,
  deleteDriveFile,
  deleteSpreadsheetStaffUser,
  fetchGasAuthStatus,
  fetchSpreadsheetStaffUsers,
  getGasWebAppUrl,
  getStoredSpreadsheetMeta,
  loginViaSpreadsheet,
  logoutViaSpreadsheet,
  readAllFromSpreadsheet,
  registerViaSpreadsheet,
  rejectSpreadsheetRoleRequest,
  syncAllToSpreadsheet,
  syncRecordToSpreadsheet,
  syncStaffSheetToSpreadsheet,
  testGasDrivePermission,
  updateSpreadsheetStaffUser,
  uploadFileToDrive,
  upsertSpreadsheetStaffUser,
} from '../utils/driveUploader';

export interface PortalUser {
  uid: string;
  email: string | null;
  displayName: string | null;
  photoURL: string | null;
  emailVerified: boolean;
  providerData?: Array<{ providerId?: string | null; email?: string | null }>;
}

interface HumasContextValue {
  // Theme
  isDark: boolean;
  toggleDark: () => void;

  // Auth & RBAC
  user: PortalUser | null;
  authSource: 'firebase' | 'spreadsheet' | null;
  authReady: boolean;
  staffRole: StaffRole | null;
  isPrimaryAdmin: boolean;
  isAdmin: boolean;
  isAuthorizedStaff: boolean;
  isAccountDisabled: boolean;
  needsVerification: boolean;
  myRoleRequest: RoleRequest | null;
  sessionNotice: string;
  clearSessionNotice: () => void;
  gasAuthStatus: GasAuthStatusInfo;
  refreshGasAuthStatus: () => Promise<GasAuthStatusInfo>;
  sheetRefreshing: boolean;
  lastSheetRefreshAt: string;
  refreshSpreadsheetNow: () => Promise<boolean>;
  loginWithEmail: (email: string, password: string) => Promise<boolean>;
  registerWithEmail: (name: string, email: string, password: string) => Promise<void>;
  loginWithGoogle: (loginHint?: string) => Promise<boolean>;
  loginWithFacebook: () => Promise<boolean>;
  loginWithSpreadsheet: (email: string, password: string) => Promise<boolean>;
  claimPrimaryAdminSpreadsheet: (password: string, name?: string) => Promise<boolean>;
  registerWithSpreadsheet: (name: string, email: string, password: string) => Promise<string>;
  resendVerification: () => Promise<void>;
  refreshUserStatus: () => Promise<boolean>;
  requestPasswordReset: (email: string) => Promise<void>;
  logout: () => Promise<void>;
  submitRoleRequest: (name: string, requestedNote: string) => Promise<void>;

  // Public & Staff Data
  mouList: MouPartner[];
  galleryList: ActivityGallery[];
  publicationList: PublicationProof[];
  inquiryList: PartnershipInquiry[];
  usingFallbackMou: boolean;
  usingFallbackGallery: boolean;
  usingFallbackPublications: boolean;
  loadingData: boolean;
  firestoreConnected: boolean;
  firestoreHealth: FirestoreHealthResult;
  firestoreIssue: string;
  firebaseLinked: boolean;
  firebaseSyncing: boolean;
  lastFirebaseSyncAt: string;
  firebaseCounts: { mou: number; gallery: number; publications: number; inquiries: number };
  connectFirebaseWithGoogle: () => Promise<boolean>;
  syncSpreadsheetToFirebase: () => Promise<{ synced: number; skipped: number; message: string }>;
  driveConnected: boolean;
  driveConnectedEmail: string | null;
  connectGoogleDrive: () => Promise<{ accessToken: string; email: string }>;
  testGasDriveAccess: (customUrl?: string) => Promise<{ ok: boolean; message: string }>;

  // Admin Role Management Data
  staffAccounts: StaffAccount[];
  adminCredentials: Record<string, AdminCredential>;
  roleInvites: RoleInvite[];
  roleRequests: RoleRequest[];

  // Drive Upload Helper (forwards active Firebase, Spreadsheet, or Google Drive OAuth)
  uploadAssetToDrive: (
    file: File,
    folder: DriveFileFolder,
    onProgress?: (percent: number, label: string) => void
  ) => Promise<DriveUploadResult>;

  // Content Mutations (Admin & HUMAS)
  saveMouPartner: (
    data: Omit<MouPartner, 'id' | 'createdAt' | 'updatedAt' | 'createdBy'>,
    existingId?: string
  ) => Promise<void>;
  removeMouPartner: (partner: MouPartner) => Promise<void>;

  addActivityGallery: (
    data: Omit<ActivityGallery, 'id' | 'createdAt' | 'updatedAt' | 'createdBy'>
  ) => Promise<void>;
  removeActivityGallery: (item: ActivityGallery) => Promise<void>;

  addPublicationProof: (
    data: Omit<PublicationProof, 'id' | 'createdAt' | 'updatedAt' | 'createdBy'>
  ) => Promise<void>;
  removePublicationProof: (item: PublicationProof) => Promise<void>;

  submitPartnershipInquiry: (
    data: Omit<PartnershipInquiry, 'id' | 'status' | 'createdAt' | 'updatedAt'>
  ) => Promise<void>;
  updateInquiryStatus: (id: string, status: InquiryStatus) => Promise<void>;
  removeInquiry: (id: string) => Promise<void>;

  // Role & User Management Mutations (Strict Admin Only)
  createStaffUserByAdmin: (
    name: string,
    email: string,
    password: string,
    role: StaffRole
  ) => Promise<{
    uid: string;
    mode: 'created_auth' | 'invited_google' | 'linked_existing' | 'invited_existing';
  }>;
  inviteStaffByEmail: (email: string, name: string, role: StaffRole) => Promise<void>;
  assignStaffByUid: (
    uid: string,
    email: string,
    name: string,
    role: StaffRole,
    initialPassword?: string
  ) => Promise<void>;
  assignStaffAuto: (params: {
    email: string;
    name: string;
    role: StaffRole;
    uid?: string;
    password?: string;
  }) => Promise<{ mode: 'uid_linked' | 'created_auth' | 'invited_auto_bind'; uid?: string }>;
  updateStaffAccount: (
    uid: string,
    updates: { name: string; role: StaffRole; isActive: boolean }
  ) => Promise<void>;
  updateStaffCredential: (uid: string, email: string, initialPassword: string) => Promise<void>;
  deleteStaffCredential: (uid: string) => Promise<void>;
  removeStaffAccount: (uid: string, email?: string) => Promise<void>;
  updateRoleInvite: (email: string, name: string, role: StaffRole) => Promise<void>;
  revokeRoleInvite: (email: string) => Promise<void>;
  approveRoleRequest: (request: RoleRequest, role: StaffRole) => Promise<void>;
  rejectRoleRequest: (uid: string) => Promise<void>;
  deleteRoleRequest: (uid: string) => Promise<void>;

  seedSampleDataToFirestore: () => Promise<number>;

  // Google Spreadsheet Database Sync & Rekap
  spreadsheetUrl: string;
  lastSheetSyncAt: string;
  sheetSyncing: boolean;
  syncDatabaseToSpreadsheet: () => Promise<SpreadsheetSyncResult>;
  syncAllStaffToSpreadsheet: () => Promise<boolean>;
}

const HumasContext = createContext<HumasContextValue | null>(null);

const SHEET_SESSION_KEY = 'humasloka_sheet_session';

function readStoredSheetSession(): { token: string; user: SpreadsheetUserSession } | null {
  if (typeof window === 'undefined') return null;
  try {
    const raw = window.sessionStorage.getItem(SHEET_SESSION_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as { token?: string; user?: SpreadsheetUserSession };
    if (parsed?.token && parsed?.user?.email) {
      return { token: parsed.token, user: parsed.user };
    }
  } catch {
    // Ignore blocked sessionStorage
  }
  return null;
}

function writeStoredSheetSession(token: string, user: SpreadsheetUserSession | null): void {
  if (typeof window === 'undefined') return;
  try {
    if (token && user) {
      window.sessionStorage.setItem(SHEET_SESSION_KEY, JSON.stringify({ token, user }));
    } else {
      window.sessionStorage.removeItem(SHEET_SESSION_KEY);
    }
  } catch {
    // Ignore blocked sessionStorage
  }
}

function normalizeMouRecords(items: unknown): MouPartner[] {
  if (!Array.isArray(items)) return [];
  return items
    .filter((item): item is Record<string, unknown> => Boolean(item && typeof item === 'object'))
    .map((m, idx) => ({
      id: String(m.id || `mou_${idx}`),
      partnerName: String(m.partnerName || ''),
      category: (m.category as MouPartner['category']) || 'DUDI / Perusahaan',
      mouNumber: String(m.mouNumber || ''),
      scope: String(m.scope || ''),
      startDate: String(m.startDate || ''),
      endDate: String(m.endDate || ''),
      status: (m.status as MouPartner['status']) || 'Aktif',
      logoDriveId: String(m.logoDriveId || ''),
      logoUrl: String(m.logoUrl || ''),
      pdfDriveId: String(m.pdfDriveId || ''),
      pdfPreviewUrl: String(m.pdfPreviewUrl || ''),
      createdAt: m.createdAt,
      updatedAt: m.updatedAt,
      createdBy: m.createdBy ? String(m.createdBy) : undefined,
      isDemo: Boolean(m.isDemo),
    }));
}

function normalizeGalleryRecords(items: unknown): ActivityGallery[] {
  if (!Array.isArray(items)) return [];
  return items
    .filter((item): item is Record<string, unknown> => Boolean(item && typeof item === 'object'))
    .map((g, idx) => ({
      id: String(g.id || `gal_${idx}`),
      title: String(g.title || ''),
      category: (g.category as ActivityGallery['category']) || 'Penandatanganan MoU',
      eventDate: String(g.eventDate || ''),
      location: String(g.location || ''),
      description: String(g.description || ''),
      images: Array.isArray(g.images)
        ? g.images
            .filter((img): img is Record<string, unknown> => Boolean(img && typeof img === 'object'))
            .map((img) => ({
              driveId: String(img.driveId || ''),
              url: String(img.url || ''),
            }))
        : [],
      createdAt: g.createdAt,
      updatedAt: g.updatedAt,
      createdBy: g.createdBy ? String(g.createdBy) : undefined,
      isDemo: Boolean(g.isDemo),
    }));
}

function normalizePublicationRecords(items: unknown): PublicationProof[] {
  if (!Array.isArray(items)) return [];
  return items
    .filter((item): item is Record<string, unknown> => Boolean(item && typeof item === 'object'))
    .map((p, idx) => ({
      id: String(p.id || `pub_${idx}`),
      title: String(p.title || ''),
      mediaName: String(p.mediaName || ''),
      publishedDate: String(p.publishedDate || ''),
      articleUrl: String(p.articleUrl || ''),
      screenshotDriveId: String(p.screenshotDriveId || ''),
      screenshotUrl: String(p.screenshotUrl || ''),
      createdAt: p.createdAt,
      updatedAt: p.updatedAt,
      createdBy: p.createdBy ? String(p.createdBy) : undefined,
      isDemo: Boolean(p.isDemo),
    }));
}

function normalizeInquiryRecords(items: unknown): PartnershipInquiry[] {
  if (!Array.isArray(items)) return [];
  return items
    .filter((item): item is Record<string, unknown> => Boolean(item && typeof item === 'object'))
    .map((q, idx) => ({
      id: String(q.id || `inq_${idx}`),
      organizationName: String(q.organizationName || ''),
      picName: String(q.picName || ''),
      email: String(q.email || ''),
      phone: String(q.phone || ''),
      collaborationType:
        (q.collaborationType as PartnershipInquiry['collaborationType']) ||
        'Prakerin / Magang Siswa',
      message: String(q.message || ''),
      status: (q.status as InquiryStatus) || 'Baru',
      createdAt: q.createdAt,
      updatedAt: q.updatedAt,
      isDemo: Boolean(q.isDemo),
    }));
}

export const HumasProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  // Theme
  const [isDark, setIsDark] = useState<boolean>(() => {
    if (typeof window === 'undefined') return false;
    try {
      return window.localStorage.getItem('humasloka_theme') === 'dark';
    } catch {
      return false;
    }
  });

  useEffect(() => {
    const root = document.documentElement;
    try {
      if (isDark) {
        root.classList.add('dark');
        window.localStorage.setItem('humasloka_theme', 'dark');
      } else {
        root.classList.remove('dark');
        window.localStorage.setItem('humasloka_theme', 'light');
      }
    } catch {
      if (isDark) root.classList.add('dark');
      else root.classList.remove('dark');
    }
  }, [isDark]);

  const toggleDark = () => setIsDark((prev) => !prev);

  // Firebase Auth & RBAC state
  const [firebaseUser, setFirebaseUser] = useState<User | null>(null);
  const [authReady, setAuthReady] = useState(false);
  const [roleReady, setRoleReady] = useState(false);
  const [firebaseStaffRole, setFirebaseStaffRole] = useState<StaffRole | null>(null);
  const [isAccountDisabled, setIsAccountDisabled] = useState(false);
  const [myRoleRequest, setMyRoleRequest] = useState<RoleRequest | null>(null);
  const [firestoreConnected, setFirestoreConnected] = useState(true);
  const [firestoreHealth, setFirestoreHealth] = useState<FirestoreHealthResult>({ connected: true });
  const [firestoreIssue, setFirestoreIssue] = useState('');
  const [listenerError, setListenerError] = useState<Error | null>(null);
  const [, setUserRevision] = useState(0);
  const bootstrapInFlightRef = useRef<Record<string, Promise<boolean>>>({});
  const resolveRoleInFlightRef = useRef<Record<string, Promise<boolean>>>({});

  // Spreadsheet Auth state (restored only within active browser tab sessionStorage)
  const initialStoredSession = useMemo(() => readStoredSheetSession(), []);
  const [sheetUser, setSheetUser] = useState<SpreadsheetUserSession | null>(
    initialStoredSession?.user || null
  );
  const [sheetSessionToken, setSheetSessionToken] = useState<string>(
    initialStoredSession?.token || ''
  );
  const sheetSessionTokenRef = useRef<string>(initialStoredSession?.token || '');
  const lastSheetLoginAtRef = useRef<number>(0);
  const [sessionNotice, setSessionNotice] = useState<string>('');
  const clearSessionNotice = useCallback(() => setSessionNotice(''), []);
  const [sheetRefreshing, setSheetRefreshing] = useState(false);
  const [lastSheetRefreshAt, setLastSheetRefreshAt] = useState('');
  const lastSheetFetchAtRef = useRef<number>(0);
  const sheetRefreshPromiseRef = useRef<Promise<boolean> | null>(null);
  const [gasAuthStatus, setGasAuthStatus] = useState<GasAuthStatusInfo>({
    checked: false,
    reachable: false,
    supportsAuth: false,
    primaryAdminClaimed: false,
    spreadsheetUrl: getStoredSpreadsheetMeta()?.spreadsheetUrl || '',
  });

  const [driveConnected, setDriveConnected] = useState<boolean>(() =>
    Boolean(getCachedDriveAccessToken())
  );
  const [driveConnectedEmail, setDriveConnectedEmail] = useState<string | null>(() =>
    getCachedDriveAccountEmail()
  );

  useEffect(() => {
    const syncDriveState = () => {
      setDriveConnected(Boolean(getCachedDriveAccessToken()));
      setDriveConnectedEmail(getCachedDriveAccountEmail());
    };
    syncDriveState();
    return subscribeDriveTokenState(syncDriveState);
  }, []);

  const reportListenerError = useCallback(
    (error: unknown, operationType: OperationType, path: string | null) => {
      try {
        handleFirestoreError(error, operationType, path);
      } catch (wrapped) {
        const msg = wrapped instanceof Error ? wrapped.message : String(wrapped);
        let readable = `Koneksi pembaruan otomatis (${path || 'Firestore'}) mengalami gangguan sementara.`;
        try {
          const parsed = JSON.parse(msg) as { error?: string; path?: string };
          if (parsed?.error) {
            readable = /permission|insufficient/i.test(parsed.error)
              ? `Akses pembacaan koleksi "${parsed.path || path || 'Firestore'}" dibatasi untuk sesi saat ini.`
              : `Sinkronisasi Firestore (${parsed.path || path || 'database'}): ${parsed.error}`;
          }
        } catch {
          // keep readable default
        }
        setFirestoreIssue(readable);
      }
    },
    []
  );

  // Google Spreadsheet Sync metadata state
  const [spreadsheetUrl, setSpreadsheetUrl] = useState<string>(
    () => getStoredSpreadsheetMeta()?.spreadsheetUrl || ''
  );
  const [lastSheetSyncAt, setLastSheetSyncAt] = useState<string>(
    () => getStoredSpreadsheetMeta()?.lastSyncedAt || ''
  );
  const [sheetSyncing, setSheetSyncing] = useState(false);

  const captureSheetMeta = useCallback(
    (meta: { spreadsheetUrl?: string; lastSyncedAt?: string; syncedAt?: string } | null) => {
      if (!meta) return;
      if (meta.spreadsheetUrl) setSpreadsheetUrl(meta.spreadsheetUrl);
      const ts = meta.lastSyncedAt || meta.syncedAt;
      if (ts) setLastSheetSyncAt(ts);
    },
    []
  );

  const refreshGasAuthStatus = useCallback(async (): Promise<GasAuthStatusInfo> => {
    const info = await fetchGasAuthStatus();
    setGasAuthStatus(info);
    if (info.spreadsheetUrl) {
      setSpreadsheetUrl(info.spreadsheetUrl);
    }
    return info;
  }, []);

  const getGasAuthContext = useCallback(async (): Promise<GasAuthContext | undefined> => {
    if (sheetSessionTokenRef.current) {
      return { sessionToken: sheetSessionTokenRef.current };
    }
    if (auth.currentUser) {
      try {
        const firebaseIdToken = await auth.currentUser.getIdToken();
        return {
          firebaseIdToken,
          firebaseApiKey: activeFirebaseConfig.apiKey,
        };
      } catch {
        return undefined;
      }
    }
    return undefined;
  }, []);

  useEffect(() => {
    checkFirestoreHealth().then((health) => {
      setFirestoreHealth(health);
      setFirestoreConnected(health.connected);
      if (!health.connected && health.message) {
        setFirestoreIssue(health.message);
      }
    });
    refreshGasAuthStatus().catch(() => {});
  }, [refreshGasAuthStatus]);

  const resolveUserRole = useCallback(async (fbUser: User | null): Promise<boolean> => {
    if (!fbUser) {
      setFirebaseStaffRole(null);
      setIsAccountDisabled(false);
      setMyRoleRequest(null);
      setRoleReady(true);
      return false;
    }

    const existingPromise = resolveRoleInFlightRef.current[fbUser.uid];
    if (existingPromise) {
      return existingPromise;
    }

    const normalizedEmail = (
      fbUser.email ||
      fbUser.providerData?.find((p) => Boolean(p?.email))?.email ||
      ''
    )
      .trim()
      .toLowerCase();

    if (!normalizedEmail) {
      setFirebaseStaffRole(null);
      setIsAccountDisabled(false);
      setMyRoleRequest(null);
      setRoleReady(true);
      return false;
    }

    const task = (async (): Promise<boolean> => {
      try {
        const roleRef = doc(db, 'admins', fbUser.uid);
        let roleSnap: Awaited<ReturnType<typeof getDoc>> | null = null;
        try {
          roleSnap = await getDoc(roleRef);
        } catch (readErr) {
          const readMsg = readErr instanceof Error ? readErr.message : String(readErr);
          if (readMsg.toLowerCase().includes('not-found') || readMsg.toLowerCase().includes('offline')) {
            setFirestoreIssue(
              'Database Firestore belum tersedia atau koneksi sedang offline. Periksa konfigurasi Firebase Anda.'
            );
          }
          roleSnap = null;
        }

        if (roleSnap && roleSnap.exists()) {
          const data = roleSnap.data() as Omit<StaffAccount, 'uid'>;
          const recordEmail = (data.email || '').trim().toLowerCase();
          if (normalizedEmail === PRIMARY_ADMIN_EMAIL && fbUser.emailVerified) {
            if (data.role !== 'admin' || data.isActive !== true) {
              const rawName = (data.name || fbUser.displayName || 'Admin Utama Sekolah').trim().slice(0, 100);
              updateDoc(roleRef, {
                name: rawName.length >= 2 ? rawName : 'Admin Utama Sekolah',
                role: 'admin',
                isActive: true,
                assignedBy: fbUser.uid,
                updatedAt: serverTimestamp(),
              }).catch((err) => console.error('Gagal menyinkronkan role Admin Utama:', err));
            }
            setFirebaseStaffRole('admin');
            setIsAccountDisabled(false);
            setMyRoleRequest(null);
            return true;
          }
          if (recordEmail && recordEmail !== normalizedEmail) {
            setFirebaseStaffRole(null);
            setIsAccountDisabled(false);
            setMyRoleRequest(null);
            return false;
          }
          if (data.isActive === false) {
            setFirebaseStaffRole(null);
            setIsAccountDisabled(true);
            setMyRoleRequest(null);
            return false;
          }
          if (data.role === 'admin' && !fbUser.emailVerified) {
            setFirebaseStaffRole(null);
            setIsAccountDisabled(false);
            setMyRoleRequest(null);
            return false;
          }
          const resolvedRole: StaffRole = data.role === 'admin' ? 'admin' : 'humas';
          setFirebaseStaffRole(resolvedRole);
          setIsAccountDisabled(false);
          setMyRoleRequest(null);
          return true;
        }

        if (!fbUser.emailVerified) {
          setFirebaseStaffRole(null);
          setIsAccountDisabled(false);
          setMyRoleRequest(null);
          return false;
        }

        if (normalizedEmail === PRIMARY_ADMIN_EMAIL) {
          const key = fbUser.uid;
          const rawAdminName = (fbUser.displayName || 'Admin Utama Sekolah').trim().slice(0, 100);
          const safeAdminName = rawAdminName.length >= 2 ? rawAdminName : 'Admin Utama Sekolah';
          if (!bootstrapInFlightRef.current[key]) {
            bootstrapInFlightRef.current[key] = setDoc(roleRef, {
              email: normalizedEmail,
              name: safeAdminName,
              role: 'admin',
              isActive: true,
              assignedBy: fbUser.uid,
              createdAt: serverTimestamp(),
              updatedAt: serverTimestamp(),
            })
              .then(() => {
                setFirestoreIssue('');
                return true;
              })
              .catch((err) => {
                const errMsg = err instanceof Error ? err.message : String(err);
                console.error('Bootstrap Admin Utama gagal:', errMsg);
                if (errMsg.toLowerCase().includes('permission') || errMsg.toLowerCase().includes('insufficient')) {
                  setFirestoreIssue(
                    'Aturan keamanan Firestore (firestore.rules) belum diterapkan pada proyek Firebase ini, sehingga profil Admin Utama belum dapat ditulis.'
                  );
                }
                return false;
              })
              .finally(() => {
                delete bootstrapInFlightRef.current[key];
              });
          }
          await bootstrapInFlightRef.current[key];
          setFirebaseStaffRole('admin');
          setIsAccountDisabled(false);
          setMyRoleRequest(null);
          setRoleReady(true);
          return true;
        }

        if (normalizedEmail) {
          try {
            const inviteRef = doc(db, 'role_invites', normalizedEmail);
            const inviteSnap = await getDoc(inviteRef);
            if (inviteSnap.exists()) {
              const invite = inviteSnap.data() as RoleInvite;
              const rawInviteName = (
                invite.name ||
                fbUser.displayName ||
                normalizedEmail.split('@')[0] ||
                'Staf Sekolah'
              )
                .trim()
                .slice(0, 100);
              const safeInviteName = rawInviteName.length >= 2 ? rawInviteName : 'Staf Sekolah';
              const batch = writeBatch(db);
              batch.set(roleRef, {
                email: normalizedEmail,
                name: safeInviteName,
                role: invite.role,
                isActive: true,
                assignedBy: invite.createdBy,
                createdAt: serverTimestamp(),
                updatedAt: serverTimestamp(),
              });
              batch.delete(inviteRef);
              batch.delete(doc(db, 'role_requests', fbUser.uid));
              await batch.commit();
              setFirebaseStaffRole(invite.role);
              setIsAccountDisabled(false);
              setMyRoleRequest(null);
              return true;
            }
          } catch (err) {
            console.error('Gagal mengklaim undangan role:', err);
          }
        }

        try {
          const reqSnap = await getDoc(doc(db, 'role_requests', fbUser.uid));
          if (reqSnap.exists()) {
            setMyRoleRequest(reqSnap.data() as RoleRequest);
          } else {
            setMyRoleRequest(null);
          }
        } catch {
          setMyRoleRequest(null);
        }

        setFirebaseStaffRole(null);
        setIsAccountDisabled(false);
        setRoleReady(true);
        return false;
      } catch {
        const fallbackAdmin =
          normalizedEmail === PRIMARY_ADMIN_EMAIL && fbUser.emailVerified;
        setFirebaseStaffRole(fallbackAdmin ? 'admin' : null);
        setIsAccountDisabled(false);
        return fallbackAdmin;
      } finally {
        setRoleReady(true);
        delete resolveRoleInFlightRef.current[fbUser.uid];
      }
    })();

    resolveRoleInFlightRef.current[fbUser.uid] = task;
    return task;
  }, []);

  useEffect(() => {
    getRedirectResult(auth).catch(() => {
      // Ignore redirect fallback errors on boot
    });
    const unsubscribe = onAuthStateChanged(
      auth,
      async (fbUser) => {
        setRoleReady(false);
        setFirebaseUser(fbUser);
        try {
          await resolveUserRole(fbUser);
        } finally {
          setRoleReady(true);
          setAuthReady(true);
        }
      },
      (err) => {
        console.error('Auth listener error:', err);
        setFirebaseUser(null);
        setFirebaseStaffRole(null);
        setRoleReady(true);
        setAuthReady(true);
      }
    );
    return unsubscribe;
  }, [resolveUserRole]);

  // Live role watcher for logged-in Firebase staff
  useEffect(() => {
    if (!authReady || !roleReady || !firebaseUser) return;
    const unsubRole = onSnapshot(
      doc(db, 'admins', firebaseUser.uid),
      (snap) => {
        const normalizedEmail = (
          firebaseUser.email ||
          firebaseUser.providerData?.find((p) => Boolean(p?.email))?.email ||
          ''
        )
          .trim()
          .toLowerCase();
        if (normalizedEmail === PRIMARY_ADMIN_EMAIL && firebaseUser.emailVerified) {
          setFirebaseStaffRole('admin');
          setIsAccountDisabled(false);
          return;
        }
        if (snap.exists()) {
          const data = snap.data() as Omit<StaffAccount, 'uid'>;
          const recordEmail = (data.email || '').trim().toLowerCase();
          if (recordEmail && recordEmail !== normalizedEmail) {
            setFirebaseStaffRole(null);
            setIsAccountDisabled(false);
            return;
          }
          if (data.isActive === false) {
            setFirebaseStaffRole(null);
            setIsAccountDisabled(true);
          } else if (data.role === 'admin' && !firebaseUser.emailVerified) {
            setFirebaseStaffRole(null);
            setIsAccountDisabled(false);
          } else {
            setFirebaseStaffRole(data.role === 'admin' ? 'admin' : 'humas');
            setIsAccountDisabled(false);
          }
        } else {
          setFirebaseStaffRole(null);
          setIsAccountDisabled(false);
        }
      },
      () => {
        // Ignore read error when user has no role record yet
      }
    );
    return unsubRole;
  }, [authReady, roleReady, firebaseUser]);

  const currentFirebaseEmail = (
    firebaseUser?.email ||
    firebaseUser?.providerData?.find((p) => Boolean(p?.email))?.email ||
    ''
  )
    .trim()
    .toLowerCase();

  const isFirebaseStaff = Boolean(
    firebaseUser &&
      firebaseUser.emailVerified &&
      !isAccountDisabled &&
      (currentFirebaseEmail === PRIMARY_ADMIN_EMAIL ||
        firebaseStaffRole === 'admin' ||
        firebaseStaffRole === 'humas')
  );

  // Unified auth derivation (Firebase or Spreadsheet)
  const authSource: 'firebase' | 'spreadsheet' | null = isFirebaseStaff
    ? 'firebase'
    : sheetUser && sheetSessionToken
      ? 'spreadsheet'
      : firebaseUser
        ? 'firebase'
        : null;

  const user: PortalUser | null = useMemo(() => {
    if (authSource === 'firebase' && firebaseUser) return firebaseUser;
    if (sheetUser && sheetSessionToken) {
      return {
        uid: sheetUser.uid,
        email: sheetUser.email,
        displayName: sheetUser.name,
        photoURL: null,
        emailVerified: true,
        providerData: [{ providerId: 'spreadsheet', email: sheetUser.email }],
      };
    }
    if (firebaseUser) return firebaseUser;
    return null;
  }, [authSource, firebaseUser, sheetUser, sheetSessionToken]);

  const staffRole: StaffRole | null =
    authSource === 'spreadsheet'
      ? sheetUser?.isActive
        ? sheetUser.role
        : null
      : currentFirebaseEmail === PRIMARY_ADMIN_EMAIL && firebaseUser?.emailVerified
        ? 'admin'
        : firebaseStaffRole;

  const currentUserEmail = (
    user?.email ||
    user?.providerData?.find((p) => Boolean(p?.email))?.email ||
    ''
  )
    .trim()
    .toLowerCase();

  const isPrimaryAdmin = Boolean(
    user && user.emailVerified && currentUserEmail === PRIMARY_ADMIN_EMAIL
  );
  const isAdmin = Boolean(
    user &&
      !isAccountDisabled &&
      (authSource === 'spreadsheet'
        ? staffRole === 'admin'
        : isPrimaryAdmin || (staffRole === 'admin' && user.emailVerified))
  );
  const isAuthorizedStaff = Boolean(
    user && !isAccountDisabled && (isAdmin || staffRole === 'humas')
  );
  const needsVerification = Boolean(
    authSource === 'firebase' &&
      user &&
      !user.emailVerified &&
      !isAuthorizedStaff &&
      !isAccountDisabled
  );

  // Collections state (Firestore)
  const [liveMou, setLiveMou] = useState<MouPartner[]>([]);
  const [liveGallery, setLiveGallery] = useState<ActivityGallery[]>([]);
  const [livePublications, setLivePublications] = useState<PublicationProof[]>([]);
  const [liveInquiries, setLiveInquiries] = useState<PartnershipInquiry[]>([]);
  const [fbStaffAccounts, setFbStaffAccounts] = useState<StaffAccount[]>([]);
  const [adminCredentials, setAdminCredentials] = useState<Record<string, AdminCredential>>({});
  const [fbRoleInvites, setFbRoleInvites] = useState<RoleInvite[]>([]);
  const [fbRoleRequests, setFbRoleRequests] = useState<RoleRequest[]>([]);
  const [dismissedDemoIds, setDismissedDemoIds] = useState<Record<string, boolean>>({});
  const [loadedFlags, setLoadedFlags] = useState({
    mou: false,
    gallery: false,
    pubs: false,
  });

  // Collections state (Spreadsheet)
  const [sheetDataLoaded, setSheetDataLoaded] = useState(false);
  const [sheetMou, setSheetMou] = useState<MouPartner[]>([]);
  const [sheetGallery, setSheetGallery] = useState<ActivityGallery[]>([]);
  const [sheetPublications, setSheetPublications] = useState<PublicationProof[]>([]);
  const [sheetInquiries, setSheetInquiries] = useState<PartnershipInquiry[]>([]);
  const [sheetStaffLists, setSheetStaffLists] = useState<SpreadsheetStaffLists>({
    staffAccounts: [],
    roleInvites: [],
    roleRequests: [],
  });

  const applySheetStaffLists = useCallback((lists: SpreadsheetStaffLists) => {
    setSheetStaffLists({
      staffAccounts: lists.staffAccounts || [],
      roleInvites: lists.roleInvites || [],
      roleRequests: lists.roleRequests || [],
    });
    if (lists.spreadsheetUrl) {
      setSpreadsheetUrl(lists.spreadsheetUrl);
    }
  }, []);

  const refreshSpreadsheetData = useCallback(
    async (tokenOverride?: string, retryOnFail = false): Promise<boolean> => {
      if (sheetRefreshPromiseRef.current && !tokenOverride) {
        return sheetRefreshPromiseRef.current;
      }

      const run = async (): Promise<boolean> => {
        setSheetRefreshing(true);
        try {
          const token = tokenOverride ?? sheetSessionTokenRef.current;
          let snap = await readAllFromSpreadsheet(token || undefined);
          if (!snap && retryOnFail) {
            await new Promise((r) => setTimeout(r, 1500));
            snap = await readAllFromSpreadsheet(token || undefined);
          }

          if (!snap) return false;

          lastSheetFetchAtRef.current = Date.now();
          setLastSheetRefreshAt(
            new Date().toLocaleTimeString('id-ID', {
              hour: '2-digit',
              minute: '2-digit',
              second: '2-digit',
            })
          );

          setSheetMou(normalizeMouRecords(snap.mouPartners));
          setSheetGallery(normalizeGalleryRecords(snap.activityGallery));
          setSheetPublications(normalizePublicationRecords(snap.publicationProofs));
          if (snap.spreadsheetUrl) {
            setSpreadsheetUrl(snap.spreadsheetUrl);
          }
          setSheetDataLoaded(true);

          if (token && snap.sessionChecked) {
            if (snap.sessionValid === false) {
              const withinFreshLoginGrace = Date.now() - lastSheetLoginAtRef.current < 15000;
              if (!withinFreshLoginGrace && sheetSessionTokenRef.current === token) {
                sheetSessionTokenRef.current = '';
                setSheetSessionToken('');
                setSheetUser(null);
                writeStoredSheetSession('', null);
                setSheetStaffLists({ staffAccounts: [], roleInvites: [], roleRequests: [] });
                setSheetInquiries([]);
                setSessionNotice(
                  'Sesi login Spreadsheet Anda telah berakhir atau akses diperbarui oleh Admin Sekolah. Silakan masuk kembali.'
                );
              }
              return true;
            }
            if (snap.currentUser) {
              setSheetUser((prev) => {
                if (
                  prev &&
                  prev.uid === snap.currentUser!.uid &&
                  prev.role === snap.currentUser!.role &&
                  prev.name === snap.currentUser!.name &&
                  prev.isActive === snap.currentUser!.isActive
                ) {
                  return prev;
                }
                return snap.currentUser!;
              });
            }
            setSheetInquiries(normalizeInquiryRecords(snap.partnershipInquiries));
            if ((snap.currentUser?.role || '') === 'admin') {
              try {
                const users = await fetchSpreadsheetStaffUsers(token);
                applySheetStaffLists(users);
              } catch {
                // Non-blocking
              }
            }
          } else if (token) {
            setSheetInquiries(normalizeInquiryRecords(snap.partnershipInquiries));
          }

          return true;
        } finally {
          setSheetRefreshing(false);
        }
      };

      const promise = run().finally(() => {
        if (sheetRefreshPromiseRef.current === promise) {
          sheetRefreshPromiseRef.current = null;
        }
      });
      sheetRefreshPromiseRef.current = promise;
      return promise;
    },
    [applySheetStaffLists]
  );

  const refreshSpreadsheetNow = useCallback(
    () => refreshSpreadsheetData(undefined, true),
    [refreshSpreadsheetData]
  );

  const [firebaseSyncing, setFirebaseSyncing] = useState(false);
  const [lastFirebaseSyncAt, setLastFirebaseSyncAt] = useState('');

  // Quota-efficient one-time public Firestore read (Spark Free Tier friendly: 0 idle onSnapshot listeners for public visitors)
  const fetchPublicFirestoreData = useCallback(async () => {
    try {
      const [mouSnap, galSnap, pubSnap] = await Promise.all([
        getDocs(query(collection(db, 'mou_partners'), orderBy('createdAt', 'desc'), limit(50))),
        getDocs(query(collection(db, 'activity_gallery'), orderBy('eventDate', 'desc'), limit(50))),
        getDocs(query(collection(db, 'publication_proofs'), orderBy('publishedDate', 'desc'), limit(50))),
      ]);
      setLiveMou(
        normalizeMouRecords(mouSnap.docs.map((d) => ({ id: d.id, ...(d.data() as Record<string, unknown>) })))
      );
      setLiveGallery(
        normalizeGalleryRecords(galSnap.docs.map((d) => ({ id: d.id, ...(d.data() as Record<string, unknown>) })))
      );
      setLivePublications(
        normalizePublicationRecords(
          pubSnap.docs.map((d) => ({ id: d.id, ...(d.data() as Record<string, unknown>) }))
        )
      );
    } catch {
      // Fallback safely when offline or Firestore unavailable
    } finally {
      setLoadedFlags({ mou: true, gallery: true, pubs: true });
    }
  }, []);

  // Initial public load: bounded one-time Firestore getDocs + Spreadsheet snapshot
  useEffect(() => {
    fetchPublicFirestoreData().catch(() => {});
    refreshSpreadsheetData(undefined, true).catch(() => {});
  }, [fetchPublicFirestoreData, refreshSpreadsheetData]);

  // Live Firestore listeners ONLY for active verified staff in Firebase mode (minimizes Spark Free Tier reads)
  useEffect(() => {
    if (!authReady || !roleReady || !isFirebaseStaff) return;

    const qMou = query(collection(db, 'mou_partners'), orderBy('createdAt', 'desc'), limit(50));
    const unsubMou = onSnapshot(
      qMou,
      (snap) => {
        setLiveMou(
          normalizeMouRecords(snap.docs.map((d) => ({ id: d.id, ...(d.data() as Record<string, unknown>) })))
        );
        setLoadedFlags((prev) => ({ ...prev, mou: true }));
      },
      () => setLoadedFlags((prev) => ({ ...prev, mou: true }))
    );

    const qGal = query(collection(db, 'activity_gallery'), orderBy('eventDate', 'desc'), limit(50));
    const unsubGal = onSnapshot(
      qGal,
      (snap) => {
        setLiveGallery(
          normalizeGalleryRecords(
            snap.docs.map((d) => ({ id: d.id, ...(d.data() as Record<string, unknown>) }))
          )
        );
        setLoadedFlags((prev) => ({ ...prev, gallery: true }));
      },
      () => setLoadedFlags((prev) => ({ ...prev, gallery: true }))
    );

    const qPub = query(
      collection(db, 'publication_proofs'),
      orderBy('publishedDate', 'desc'),
      limit(50)
    );
    const unsubPub = onSnapshot(
      qPub,
      (snap) => {
        setLivePublications(
          normalizePublicationRecords(
            snap.docs.map((d) => ({ id: d.id, ...(d.data() as Record<string, unknown>) }))
          )
        );
        setLoadedFlags((prev) => ({ ...prev, pubs: true }));
      },
      () => setLoadedFlags((prev) => ({ ...prev, pubs: true }))
    );

    return () => {
      unsubMou();
      unsubGal();
      unsubPub();
    };
  }, [authReady, roleReady, isFirebaseStaff]);

  // Staff-only Firestore listener for partnership inquiries
  useEffect(() => {
    if (authSource !== 'firebase' || !authReady || !roleReady || !isAuthorizedStaff) {
      setLiveInquiries([]);
      return;
    }

    const qInq = query(
      collection(db, 'partnership_inquiries'),
      orderBy('createdAt', 'desc'),
      limit(50)
    );
    const unsubInq = onSnapshot(
      qInq,
      (snap) => {
        setLiveInquiries(
          normalizeInquiryRecords(
            snap.docs.map((d) => ({ id: d.id, ...(d.data() as Record<string, unknown>) }))
          )
        );
      },
      (error) => {
        reportListenerError(error, OperationType.LIST, 'partnership_inquiries');
      }
    );
    return unsubInq;
  }, [authSource, authReady, roleReady, isAuthorizedStaff, reportListenerError]);

  // Strict Admin-only Firestore listeners for Pengaturan Role & Credentials
  useEffect(() => {
    if (authSource !== 'firebase' || !authReady || !roleReady || !isAdmin) {
      setFbStaffAccounts([]);
      setAdminCredentials({});
      setFbRoleInvites([]);
      setFbRoleRequests([]);
      return;
    }

    const unsubStaff = onSnapshot(
      query(collection(db, 'admins'), limit(50)),
      (snap) => {
        setFbStaffAccounts(
          snap.docs.map((d) => ({ uid: d.id, ...(d.data() as Omit<StaffAccount, 'uid'>) }))
        );
      },
      (error) => reportListenerError(error, OperationType.LIST, 'admins')
    );

    const unsubCreds = onSnapshot(
      query(collection(db, 'admin_credentials'), limit(50)),
      (snap) => {
        const map: Record<string, AdminCredential> = {};
        snap.docs.forEach((d) => {
          map[d.id] = { uid: d.id, ...(d.data() as Omit<AdminCredential, 'uid'>) };
        });
        setAdminCredentials(map);
      },
      (error) => reportListenerError(error, OperationType.LIST, 'admin_credentials')
    );

    const unsubInvites = onSnapshot(
      query(collection(db, 'role_invites'), limit(50)),
      (snap) => {
        setFbRoleInvites(snap.docs.map((d) => d.data() as RoleInvite));
      },
      (error) => reportListenerError(error, OperationType.LIST, 'role_invites')
    );

    const unsubRequests = onSnapshot(
      query(collection(db, 'role_requests'), orderBy('createdAt', 'desc'), limit(50)),
      (snap) => {
        setFbRoleRequests(snap.docs.map((d) => d.data() as RoleRequest));
      },
      (error) => reportListenerError(error, OperationType.LIST, 'role_requests')
    );

    return () => {
      unsubStaff();
      unsubCreds();
      unsubInvites();
      unsubRequests();
    };
  }, [authSource, authReady, roleReady, isAdmin, reportListenerError]);

  // Refresh Spreadsheet data & staff directory when logging in via Spreadsheet
  useEffect(() => {
    if (authSource !== 'spreadsheet' || !sheetSessionToken) return;
    refreshSpreadsheetData(sheetSessionToken).catch(() => {});
  }, [authSource, sheetSessionToken, refreshSpreadsheetData]);

  // Cross-device auto-sync for Spreadsheet mode (on tab focus, visibilitychange, and gentle 35s polling)
  useEffect(() => {
    if (typeof window === 'undefined' || authSource === 'firebase') return;
    if (authSource !== 'spreadsheet' && !gasAuthStatus.supportsAuth) return;

    const triggerSyncIfStale = () => {
      if (document.visibilityState !== 'visible') return;
      if (Date.now() - lastSheetFetchAtRef.current < 10000) return;
      refreshSpreadsheetData().catch(() => {});
    };

    const onVisibility = () => {
      if (document.visibilityState === 'visible') {
        triggerSyncIfStale();
      }
    };

    window.addEventListener('focus', triggerSyncIfStale);
    document.addEventListener('visibilitychange', onVisibility);
    const timer = window.setInterval(() => {
      if (document.visibilityState === 'visible') {
        refreshSpreadsheetData().catch(() => {});
      }
    }, 35000);

    return () => {
      window.removeEventListener('focus', triggerSyncIfStale);
      document.removeEventListener('visibilitychange', onVisibility);
      window.clearInterval(timer);
    };
  }, [authSource, gasAuthStatus.supportsAuth, refreshSpreadsheetData]);

  // Unified staff lists for Admin Panel
  const staffAccounts = authSource === 'spreadsheet' ? sheetStaffLists.staffAccounts : fbStaffAccounts;
  const roleInvites = authSource === 'spreadsheet' ? sheetStaffLists.roleInvites : fbRoleInvites;
  const roleRequests = authSource === 'spreadsheet' ? sheetStaffLists.roleRequests : fbRoleRequests;

  // Auth actions (Firebase)
  const loginWithEmail = async (email: string, password: string): Promise<boolean> => {
    const cred = await signInWithEmailAndPassword(auth, email.trim().toLowerCase(), password);
    const authorized = await resolveUserRole(cred.user);
    if (!authorized) {
      const unverified = !cred.user.emailVerified;
      await signOut(auth).catch(() => {});
      setFirebaseUser(null);
      setFirebaseStaffRole(null);
      throw new Error(
        unverified
          ? 'Email Firebase Anda belum terverifikasi. Silakan klik tautan verifikasi di kotak masuk email Anda atau login via Spreadsheet.'
          : 'Akun Firebase ini belum terdaftar sebagai Admin/Staf HUMAS aktif.'
      );
    }
    setFirebaseUser(cred.user);
    return true;
  };

  const registerWithEmail = async (name: string, email: string, password: string) => {
    const cleanEmail = email.trim().toLowerCase();
    const cleanName = name.trim().slice(0, 100);
    const cred = await createUserWithEmailAndPassword(auth, cleanEmail, password);
    if (cleanName) {
      await updateProfile(cred.user, { displayName: cleanName }).catch(() => {});
    }
    await sendEmailVerification(cred.user).catch(() => {});
    setFirebaseUser(cred.user);
    setUserRevision((prev) => prev + 1);
    await resolveUserRole(cred.user);
  };

  const loginWithGoogle = async (loginHint?: string): Promise<boolean> => {
    if (loginHint && loginHint.trim()) {
      googleProvider.setCustomParameters({
        prompt: 'select_account',
        login_hint: loginHint.trim(),
      });
    } else {
      googleProvider.setCustomParameters({ prompt: 'select_account' });
    }
    const cred = await signInWithPopup(auth, googleProvider);
    const oauthCred = GoogleAuthProvider.credentialFromResult(cred);
    if (oauthCred?.accessToken) {
      setCachedDriveAccessToken(oauthCred.accessToken, cred.user.email);
    }
    setFirebaseUser(cred.user);
    return resolveUserRole(cred.user);
  };

  const connectGoogleDrive = useCallback(async (): Promise<{
    accessToken: string;
    email: string;
  }> => {
    try {
      const hint = user?.email || PRIMARY_ADMIN_EMAIL;
      return await requestGoogleDriveAccessToken(hint.includes('@') ? hint : undefined);
    } catch (err) {
      const code = (err as { code?: string })?.code || '';
      const rawMsg = err instanceof Error ? err.message : String(err);
      if (code === 'auth/unauthorized-domain' || /unauthorized-domain/i.test(rawMsg)) {
        const host = typeof window !== 'undefined' ? window.location.hostname : 'domain ini';
        throw new Error(
          `Domain "${host}" belum diizinkan pada Firebase Authorized Domains. Gunakan pratinjau AI Studio atau tambahkan "${host}" di Firebase Console -> Authentication -> Settings -> Authorized domains.`
        );
      }
      if (code === 'auth/popup-blocked') {
        throw new Error(
          'Pop-up izin Google Drive diblokir browser. Izinkan pop-up pada browser lalu klik kembali.'
        );
      }
      if (code === 'auth/popup-closed-by-user') {
        throw new Error('Jendela izin Google Drive ditutup sebelum selesai.');
      }
      throw err;
    }
  }, [user?.email]);

  const connectFirebaseWithGoogle = async (): Promise<boolean> => {
    try {
      const ok = await loginWithGoogle(user?.email || PRIMARY_ADMIN_EMAIL);
      if (!ok) {
        throw new Error(
          'Akun Google berhasil masuk, tetapi email ini belum terdaftar sebagai Admin/Staf HUMAS di Firebase. Minta Admin Utama menambahkan email Anda di Tab Tambah & Kelola User.'
        );
      }
      return true;
    } catch (err) {
      const code = (err as { code?: string })?.code || '';
      const rawMsg = err instanceof Error ? err.message : String(err);
      if (code === 'auth/unauthorized-domain' || /unauthorized-domain/i.test(rawMsg)) {
        const host = typeof window !== 'undefined' ? window.location.hostname : 'domain ini';
        throw new Error(
          `Domain "${host}" belum diizinkan pada proyek Firebase (${activeFirebaseConfig.projectId}). ` +
            `Buka Firebase Console -> Authentication -> Settings -> Authorized domains lalu tambahkan "${host}", atau gunakan Pratinjau AI Studio untuk sinkronisasi Firebase.`
        );
      }
      if (code === 'auth/popup-closed-by-user') {
        throw new Error('Jendela login Google ditutup sebelum selesai.');
      }
      throw err;
    }
  };

  const loginWithFacebook = async (): Promise<boolean> => {
    const cred = await signInWithPopup(auth, facebookProvider);
    setFirebaseUser(cred.user);
    return resolveUserRole(cred.user);
  };

  // Auth actions (Spreadsheet)
  const activateSpreadsheetSession = useCallback(
    async (sessionToken: string, sessionUser: SpreadsheetUserSession, sheetUrl?: string) => {
      const rawRole = String(sessionUser.role || '').trim().toLowerCase();
      const normalizedRole: StaffRole = rawRole.includes('admin') ? 'admin' : 'humas';
      const normalizedUser: SpreadsheetUserSession = {
        ...sessionUser,
        role: normalizedRole,
        isActive: sessionUser.isActive !== false,
      };

      lastSheetLoginAtRef.current = Date.now();
      sheetSessionTokenRef.current = sessionToken;
      setSheetSessionToken(sessionToken);
      setSheetUser(normalizedUser);
      writeStoredSheetSession(sessionToken, normalizedUser);
      setSessionNotice('');
      setIsAccountDisabled(false);
      setFirestoreIssue('');
      if (sheetUrl) setSpreadsheetUrl(sheetUrl);

      if (auth.currentUser && !isFirebaseStaff) {
        signOut(auth).catch(() => {});
        setFirebaseUser(null);
        setFirebaseStaffRole(null);
      }

      // Refresh data & daftar staf di latar belakang agar proses masuk langsung selesai tanpa menunggu
      void refreshSpreadsheetData(sessionToken).catch(() => {});
    },
    [refreshSpreadsheetData, isFirebaseStaff]
  );

  const loginWithSpreadsheet = async (email: string, password: string): Promise<boolean> => {
    const res = await loginViaSpreadsheet(email, password);
    if (!res?.sessionToken || !res?.user) {
      throw new Error('Respons login Spreadsheet tidak lengkap. Silakan periksa deployment Code.gs.');
    }
    const rawRole = String(res.user.role || '').trim().toLowerCase();
    const hasStaffRole = rawRole.includes('admin') || rawRole.includes('humas');
    if (res.user.isActive === false) {
      throw new Error('Akun Anda sedang dinonaktifkan oleh Admin Sekolah.');
    }
    if (!hasStaffRole) {
      throw new Error('Akun Anda belum memiliki role Admin atau Staf HUMAS aktif.');
    }
    await activateSpreadsheetSession(res.sessionToken, res.user, res.spreadsheetUrl);
    return true;
  };

  const claimPrimaryAdminSpreadsheet = async (password: string, name?: string): Promise<boolean> => {
    const res = await claimPrimaryAdminViaSpreadsheet({
      email: PRIMARY_ADMIN_EMAIL,
      password,
      name: name || 'Admin Utama Sekolah',
    });
    await activateSpreadsheetSession(res.sessionToken, res.user, res.spreadsheetUrl);
    setGasAuthStatus((prev) => ({ ...prev, primaryAdminClaimed: true, supportsAuth: true }));
    return true;
  };

  const registerWithSpreadsheet = async (
    name: string,
    email: string,
    password: string
  ): Promise<string> => {
    const res = await registerViaSpreadsheet({ name, email, password });
    if (res.spreadsheetUrl) setSpreadsheetUrl(res.spreadsheetUrl);
    return res.message;
  };

  const resendVerification = async () => {
    if (auth.currentUser && !auth.currentUser.emailVerified) {
      await sendEmailVerification(auth.currentUser);
    }
  };

  const refreshUserStatus = async (): Promise<boolean> => {
    if (authSource === 'spreadsheet') {
      await refreshSpreadsheetData();
      return Boolean(sheetUser?.isActive);
    }
    if (!auth.currentUser) return false;
    await auth.currentUser.reload();
    await auth.currentUser.getIdToken(true).catch(() => {});
    setFirebaseUser(auth.currentUser);
    setUserRevision((prev) => prev + 1);
    return resolveUserRole(auth.currentUser);
  };

  const requestPasswordReset = async (email: string) => {
    if (authSource === 'spreadsheet') {
      throw new Error(
        'Di mode Data Spreadsheet, atur ulang kata sandi dilakukan oleh Admin Sekolah melalui menu Tambah & Kelola User → Sandi.'
      );
    }
    await sendPasswordResetEmail(auth, email.trim().toLowerCase());
  };

  const logout = async () => {
    resolveRoleInFlightRef.current = {};
    lastSheetLoginAtRef.current = 0;
    clearCachedDriveAccessToken();
    writeStoredSheetSession('', null);
    if (sheetSessionTokenRef.current) {
      const tokenToRevoke = sheetSessionTokenRef.current;
      sheetSessionTokenRef.current = '';
      setSheetSessionToken('');
      setSheetUser(null);
      setSheetStaffLists({ staffAccounts: [], roleInvites: [], roleRequests: [] });
      setSheetInquiries([]);
      logoutViaSpreadsheet(tokenToRevoke).catch(() => {});
    }
    if (auth.currentUser) {
      await signOut(auth).catch(() => {});
    }
    setFirebaseUser(null);
    setFirebaseStaffRole(null);
    setIsAccountDisabled(false);
    setMyRoleRequest(null);
    setFirestoreIssue('');
    setListenerError(null);
  };

  const submitRoleRequest = async (name: string, requestedNote: string) => {
    if (!auth.currentUser || !auth.currentUser.emailVerified) {
      throw new Error('Akun harus login dan terverifikasi email terlebih dahulu.');
    }
    const uid = auth.currentUser.uid;
    const email = (
      auth.currentUser.email ||
      auth.currentUser.providerData?.find((p) => Boolean(p?.email))?.email ||
      ''
    )
      .trim()
      .toLowerCase();
    const rawName = name.trim().slice(0, 100);
    const safeName = rawName.length >= 2 ? rawName : 'Staf Sekolah';
    const rawNote = requestedNote.trim().slice(0, 300);
    const safeNote = rawNote.length >= 2 ? rawNote : 'Pengajuan akses Staf HUMAS';
    const payload: RoleRequest = {
      uid,
      email,
      name: safeName,
      requestedNote: safeNote,
      status: 'Menunggu',
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    };
    try {
      await setDoc(doc(db, 'role_requests', uid), payload);
      setMyRoleRequest(payload);
    } catch (error) {
      handleFirestoreError(error, OperationType.WRITE, `role_requests/${uid}`);
    }
  };

  const uploadAssetToDrive = useCallback(
    async (
      file: File,
      folder: DriveFileFolder,
      onProgress?: (percent: number, label: string) => void
    ): Promise<DriveUploadResult> => {
      const authCtx = await getGasAuthContext();
      return uploadFileToDrive(
        file,
        folder,
        onProgress,
        authCtx,
        getCachedDriveAccessToken(),
        clearCachedDriveAccessToken
      );
    },
    [getGasAuthContext]
  );

  const testGasDriveAccess = useCallback(
    async (customUrl?: string): Promise<{ ok: boolean; message: string }> => {
      const authCtx = await getGasAuthContext();
      return testGasDrivePermission((customUrl || '').trim() || getGasWebAppUrl(), authCtx);
    },
    [getGasAuthContext]
  );

  // Helper: safe upsert into Firestore honoring createdAt/createdBy immutability rules
  const upsertFirestoreDoc = async (
    collectionName: 'mou_partners' | 'activity_gallery' | 'publication_proofs' | 'partnership_inquiries',
    docId: string | undefined,
    payload: Record<string, unknown>,
    withCreatedBy = true
  ): Promise<string> => {
    if (!auth.currentUser) {
      throw new Error('Firebase Auth belum terhubung.');
    }
    if (docId && !docId.startsWith('demo-')) {
      const ref = doc(db, collectionName, docId);
      const snap = await getDoc(ref);
      if (snap.exists()) {
        await updateDoc(ref, {
          ...payload,
          updatedAt: serverTimestamp(),
        });
        return docId;
      }
      await setDoc(ref, {
        ...payload,
        ...(withCreatedBy ? { createdBy: auth.currentUser.uid } : {}),
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      return docId;
    }
    const ref = await addDoc(collection(db, collectionName), {
      ...payload,
      ...(withCreatedBy ? { createdBy: auth.currentUser.uid } : {}),
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    return ref.id;
  };

  const sanitizeOptionalHttpUrl = (raw: string): string => {
    const trimmed = (raw || '').trim().slice(0, 500);
    if (!trimmed) return '';
    return /^https?:\/\/.+/i.test(trimmed) ? trimmed : '';
  };

  const sanitizeRequiredHttpUrl = (raw: string, fallback = 'https://example.com'): string => {
    const trimmed = (raw || '').trim().slice(0, 500);
    return /^https?:\/\/.+/i.test(trimmed) ? trimmed : fallback;
  };

  // Content Mutations (Dual-Write Firebase Firestore + Google Spreadsheet when Firebase Staff is connected)
  const saveMouPartner = async (
    data: Omit<MouPartner, 'id' | 'createdAt' | 'updatedAt' | 'createdBy'>,
    existingId?: string
  ) => {
    if (!isAuthorizedStaff) {
      throw new Error('Hanya Admin atau Staf HUMAS aktif yang dapat menyimpan data MoU.');
    }
    const cleanPayload = {
      partnerName: data.partnerName.trim().slice(0, 150),
      category: data.category,
      mouNumber: data.mouNumber.trim().slice(0, 80),
      scope: data.scope.trim().slice(0, 600),
      startDate: data.startDate,
      endDate: data.endDate,
      status: data.status,
      logoDriveId: data.logoDriveId.slice(0, 128),
      logoUrl: sanitizeOptionalHttpUrl(data.logoUrl),
      pdfDriveId: data.pdfDriveId.slice(0, 128),
      pdfPreviewUrl: sanitizeOptionalHttpUrl(data.pdfPreviewUrl),
    };

    const authCtx = await getGasAuthContext();

    if (isFirebaseStaff && auth.currentUser) {
      let savedId = existingId && !existingId.startsWith('demo-') ? existingId : undefined;
      try {
        savedId = await upsertFirestoreDoc('mou_partners', savedId, cleanPayload, true);
      } catch (error) {
        handleFirestoreError(
          error,
          existingId ? OperationType.UPDATE : OperationType.CREATE,
          'mou_partners'
        );
      }
      const record: MouPartner = {
        id: savedId!,
        ...cleanPayload,
        createdAt: new Date().toISOString().slice(0, 10),
        createdBy: auth.currentUser.uid,
      };
      setSheetMou((prev) => {
        const exists = prev.some((m) => m.id === savedId);
        return exists ? prev.map((m) => (m.id === savedId ? record : m)) : [record, ...prev];
      });
      syncRecordToSpreadsheet(
        'mou_partners',
        'upsert',
        { record: record as unknown as Record<string, unknown> },
        authCtx
      ).then(captureSheetMeta);
      return;
    }

    const savedId =
      existingId && !existingId.startsWith('demo-') ? existingId : `mou_${Date.now()}`;
    const record: MouPartner = {
      id: savedId,
      ...cleanPayload,
      createdAt: new Date().toISOString().slice(0, 10),
      createdBy: user?.uid || 'spreadsheet',
    };
    const meta = await syncRecordToSpreadsheet(
      'mou_partners',
      'upsert',
      { record: record as unknown as Record<string, unknown> },
      authCtx,
      true
    );
    captureSheetMeta(meta);
    setSheetMou((prev) => {
      const exists = prev.some((m) => m.id === savedId);
      return exists ? prev.map((m) => (m.id === savedId ? record : m)) : [record, ...prev];
    });
    setSheetDataLoaded(true);
  };

  const removeMouPartner = async (partner: MouPartner) => {
    if (!isAuthorizedStaff) throw new Error('Akses ditolak.');
    if (partner.isDemo) {
      setDismissedDemoIds((prev) => ({ ...prev, [partner.id]: true }));
      return;
    }
    const authCtx = await getGasAuthContext();

    if (isFirebaseStaff && auth.currentUser) {
      try {
        await deleteDoc(doc(db, 'mou_partners', partner.id));
        const driveTok = getCachedDriveAccessToken();
        await Promise.all([
          deleteDriveFile(partner.pdfDriveId, authCtx, driveTok),
          deleteDriveFile(partner.logoDriveId, authCtx, driveTok),
        ]);
        setSheetMou((prev) => prev.filter((m) => m.id !== partner.id));
        syncRecordToSpreadsheet('mou_partners', 'delete', { id: partner.id }, authCtx).then(
          captureSheetMeta
        );
      } catch (error) {
        handleFirestoreError(error, OperationType.DELETE, `mou_partners/${partner.id}`);
      }
      return;
    }

    const meta = await syncRecordToSpreadsheet(
      'mou_partners',
      'delete',
      { id: partner.id },
      authCtx,
      true
    );
    captureSheetMeta(meta);
    const driveTok = getCachedDriveAccessToken();
    await Promise.all([
      deleteDriveFile(partner.pdfDriveId, authCtx, driveTok),
      deleteDriveFile(partner.logoDriveId, authCtx, driveTok),
    ]);
    setSheetMou((prev) => prev.filter((m) => m.id !== partner.id));
  };

  const addActivityGallery = async (
    data: Omit<ActivityGallery, 'id' | 'createdAt' | 'updatedAt' | 'createdBy'>
  ) => {
    if (!isAuthorizedStaff) {
      throw new Error('Hanya Admin atau Staf HUMAS aktif yang dapat mengunggah dokumentasi.');
    }
    const safeImages = data.images
      .slice(0, 10)
      .map((img) => ({
        driveId: (img.driveId || '').slice(0, 128),
        url: sanitizeRequiredHttpUrl(img.url),
      }))
      .filter((img) => /^https?:\/\/.+/i.test(img.url));

    if (safeImages.length === 0) {
      throw new Error('Minimal 1 URL gambar yang valid (https://...) diperlukan untuk galeri.');
    }

    const cleanPayload = {
      title: data.title.trim().slice(0, 160),
      category: data.category,
      eventDate: data.eventDate,
      location: data.location.trim().slice(0, 120),
      description: data.description.trim().slice(0, 1000),
      images: safeImages,
    };
    const authCtx = await getGasAuthContext();

    if (isFirebaseStaff && auth.currentUser) {
      try {
        const savedId = await upsertFirestoreDoc('activity_gallery', undefined, cleanPayload, true);
        const record: ActivityGallery = {
          id: savedId,
          ...cleanPayload,
          createdAt: new Date().toISOString().slice(0, 10),
          createdBy: auth.currentUser.uid,
        };
        setSheetGallery((prev) => [record, ...prev]);
        syncRecordToSpreadsheet(
          'activity_gallery',
          'upsert',
          { record: record as unknown as Record<string, unknown> },
          authCtx
        ).then(captureSheetMeta);
      } catch (error) {
        handleFirestoreError(error, OperationType.CREATE, 'activity_gallery');
      }
      return;
    }

    const savedId = `gal_${Date.now()}`;
    const record: ActivityGallery = {
      id: savedId,
      ...cleanPayload,
      createdAt: new Date().toISOString().slice(0, 10),
      createdBy: user?.uid || 'spreadsheet',
    };
    const meta = await syncRecordToSpreadsheet(
      'activity_gallery',
      'upsert',
      { record: record as unknown as Record<string, unknown> },
      authCtx,
      true
    );
    captureSheetMeta(meta);
    setSheetGallery((prev) => [record, ...prev]);
    setSheetDataLoaded(true);
  };

  const removeActivityGallery = async (item: ActivityGallery) => {
    if (!isAuthorizedStaff) throw new Error('Akses ditolak.');
    if (item.isDemo) {
      setDismissedDemoIds((prev) => ({ ...prev, [item.id]: true }));
      return;
    }
    const authCtx = await getGasAuthContext();

    if (isFirebaseStaff && auth.currentUser) {
      try {
        await deleteDoc(doc(db, 'activity_gallery', item.id));
        const driveTok = getCachedDriveAccessToken();
        await Promise.all(item.images.map((img) => deleteDriveFile(img.driveId, authCtx, driveTok)));
        setSheetGallery((prev) => prev.filter((g) => g.id !== item.id));
        syncRecordToSpreadsheet('activity_gallery', 'delete', { id: item.id }, authCtx).then(
          captureSheetMeta
        );
      } catch (error) {
        handleFirestoreError(error, OperationType.DELETE, `activity_gallery/${item.id}`);
      }
      return;
    }

    const meta = await syncRecordToSpreadsheet(
      'activity_gallery',
      'delete',
      { id: item.id },
      authCtx,
      true
    );
    captureSheetMeta(meta);
    const driveTok = getCachedDriveAccessToken();
    await Promise.all(item.images.map((img) => deleteDriveFile(img.driveId, authCtx, driveTok)));
    setSheetGallery((prev) => prev.filter((g) => g.id !== item.id));
  };

  const addPublicationProof = async (
    data: Omit<PublicationProof, 'id' | 'createdAt' | 'updatedAt' | 'createdBy'>
  ) => {
    if (!isAuthorizedStaff) {
      throw new Error('Hanya Admin atau Staf HUMAS aktif yang dapat menambah bukti publikasi.');
    }
    const cleanPayload = {
      title: data.title.trim().slice(0, 180),
      mediaName: data.mediaName.trim().slice(0, 100),
      publishedDate: data.publishedDate,
      articleUrl: sanitizeRequiredHttpUrl(data.articleUrl),
      screenshotDriveId: data.screenshotDriveId.slice(0, 128),
      screenshotUrl: sanitizeOptionalHttpUrl(data.screenshotUrl),
    };
    const authCtx = await getGasAuthContext();

    if (isFirebaseStaff && auth.currentUser) {
      try {
        const savedId = await upsertFirestoreDoc('publication_proofs', undefined, cleanPayload, true);
        const record: PublicationProof = {
          id: savedId,
          ...cleanPayload,
          createdAt: new Date().toISOString().slice(0, 10),
          createdBy: auth.currentUser.uid,
        };
        setSheetPublications((prev) => [record, ...prev]);
        syncRecordToSpreadsheet(
          'publication_proofs',
          'upsert',
          { record: record as unknown as Record<string, unknown> },
          authCtx
        ).then(captureSheetMeta);
      } catch (error) {
        handleFirestoreError(error, OperationType.CREATE, 'publication_proofs');
      }
      return;
    }

    const savedId = `pub_${Date.now()}`;
    const record: PublicationProof = {
      id: savedId,
      ...cleanPayload,
      createdAt: new Date().toISOString().slice(0, 10),
      createdBy: user?.uid || 'spreadsheet',
    };
    const meta = await syncRecordToSpreadsheet(
      'publication_proofs',
      'upsert',
      { record: record as unknown as Record<string, unknown> },
      authCtx,
      true
    );
    captureSheetMeta(meta);
    setSheetPublications((prev) => [record, ...prev]);
    setSheetDataLoaded(true);
  };

  const removePublicationProof = async (item: PublicationProof) => {
    if (!isAuthorizedStaff) throw new Error('Akses ditolak.');
    if (item.isDemo) {
      setDismissedDemoIds((prev) => ({ ...prev, [item.id]: true }));
      return;
    }
    const authCtx = await getGasAuthContext();

    if (isFirebaseStaff && auth.currentUser) {
      try {
        await deleteDoc(doc(db, 'publication_proofs', item.id));
        await deleteDriveFile(item.screenshotDriveId, authCtx, getCachedDriveAccessToken());
        setSheetPublications((prev) => prev.filter((p) => p.id !== item.id));
        syncRecordToSpreadsheet('publication_proofs', 'delete', { id: item.id }, authCtx).then(
          captureSheetMeta
        );
      } catch (error) {
        handleFirestoreError(error, OperationType.DELETE, `publication_proofs/${item.id}`);
      }
      return;
    }

    const meta = await syncRecordToSpreadsheet(
      'publication_proofs',
      'delete',
      { id: item.id },
      authCtx,
      true
    );
    captureSheetMeta(meta);
    await deleteDriveFile(item.screenshotDriveId, authCtx, getCachedDriveAccessToken());
    setSheetPublications((prev) => prev.filter((p) => p.id !== item.id));
  };

  const submitPartnershipInquiry = async (
    data: Omit<PartnershipInquiry, 'id' | 'status' | 'createdAt' | 'updatedAt'>
  ) => {
    const cleanPayload = {
      organizationName: data.organizationName.trim().slice(0, 150),
      picName: data.picName.trim().slice(0, 120),
      email: data.email.trim().slice(0, 150),
      phone: data.phone.trim().slice(0, 30),
      collaborationType: data.collaborationType,
      message: data.message.trim().slice(0, 2000),
      status: 'Baru' as InquiryStatus,
    };
    let savedId = `inq_${Date.now()}`;
    let firestoreSaved = false;

    if (firestoreConnected) {
      try {
        const ref = await Promise.race([
          addDoc(collection(db, 'partnership_inquiries'), {
            ...cleanPayload,
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          }),
          new Promise<never>((_, reject) =>
            setTimeout(() => reject(new Error('firestore_timeout')), 5000)
          ),
        ]);
        savedId = ref.id;
        firestoreSaved = true;
      } catch (error) {
        if (!gasAuthStatus.reachable) {
          handleFirestoreError(error, OperationType.CREATE, 'partnership_inquiries');
        }
      }
    }

    const meta = await syncRecordToSpreadsheet(
      'partnership_inquiries',
      'upsert',
      { record: { id: savedId, ...cleanPayload }, isPublicSubmit: true },
      undefined,
      !firestoreSaved
    );
    captureSheetMeta(meta);
  };

  const updateInquiryStatus = async (id: string, status: InquiryStatus) => {
    if (!isAuthorizedStaff) throw new Error('Akses ditolak.');
    if (id.startsWith('demo-')) return;
    const authCtx = await getGasAuthContext();

    if (isFirebaseStaff && auth.currentUser) {
      try {
        const inqRef = doc(db, 'partnership_inquiries', id);
        const snap = await getDoc(inqRef);
        const existingInq =
          liveInquiries.find((q) => q.id === id) || sheetInquiries.find((q) => q.id === id);
        if (snap.exists()) {
          await updateDoc(inqRef, {
            status,
            updatedAt: serverTimestamp(),
          });
        } else if (existingInq) {
          await setDoc(inqRef, {
            organizationName: existingInq.organizationName.trim().slice(0, 150),
            picName: existingInq.picName.trim().slice(0, 120),
            email: existingInq.email.trim().slice(0, 150),
            phone: existingInq.phone.trim().slice(0, 30),
            collaborationType: existingInq.collaborationType,
            message: existingInq.message.trim().slice(0, 2000),
            status,
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          });
        }
        setSheetInquiries((prev) => prev.map((q) => (q.id === id ? { ...q, status } : q)));
        if (existingInq) {
          syncRecordToSpreadsheet(
            'partnership_inquiries',
            'upsert',
            { record: { ...existingInq, status } },
            authCtx
          ).then(captureSheetMeta);
        }
      } catch (error) {
        handleFirestoreError(error, OperationType.UPDATE, `partnership_inquiries/${id}`);
      }
      return;
    }

    const existingInq = sheetInquiries.find((q) => q.id === id);
    if (!existingInq) return;
    const updated: PartnershipInquiry = { ...existingInq, status };
    const meta = await syncRecordToSpreadsheet(
      'partnership_inquiries',
      'upsert',
      { record: updated as unknown as Record<string, unknown> },
      authCtx,
      true
    );
    captureSheetMeta(meta);
    setSheetInquiries((prev) => prev.map((q) => (q.id === id ? updated : q)));
  };

  const removeInquiry = async (id: string) => {
    if (!isAuthorizedStaff) throw new Error('Akses ditolak.');
    if (id.startsWith('demo-')) {
      setDismissedDemoIds((prev) => ({ ...prev, [id]: true }));
      return;
    }
    const authCtx = await getGasAuthContext();

    if (isFirebaseStaff && auth.currentUser) {
      try {
        await deleteDoc(doc(db, 'partnership_inquiries', id));
        setSheetInquiries((prev) => prev.filter((q) => q.id !== id));
        syncRecordToSpreadsheet('partnership_inquiries', 'delete', { id }, authCtx).then(
          captureSheetMeta
        );
      } catch (error) {
        handleFirestoreError(error, OperationType.DELETE, `partnership_inquiries/${id}`);
      }
      return;
    }

    const meta = await syncRecordToSpreadsheet(
      'partnership_inquiries',
      'delete',
      { id },
      authCtx,
      true
    );
    captureSheetMeta(meta);
    setSheetInquiries((prev) => prev.filter((q) => q.id !== id));
  };

  const buildMergedStaffRows = useCallback(
    (
      accounts: StaffAccount[],
      invites: RoleInvite[],
      requests: RoleRequest[],
      passwordOverrides?: Record<string, string>
    ): SpreadsheetStaffRowPayload[] => {
      const seenEmails = new Set<string>();
      const rows: SpreadsheetStaffRowPayload[] = [];

      accounts.forEach((acc) => {
        const cleanEmail = acc.email.trim().toLowerCase();
        if (cleanEmail) seenEmails.add(cleanEmail);
        const pass = passwordOverrides?.[cleanEmail] || adminCredentials[acc.uid]?.initialPassword;
        rows.push({
          uid: acc.uid,
          name: acc.name,
          email: cleanEmail,
          role: acc.role,
          isActive: acc.isActive,
          statusLabel: acc.isActive ? 'Aktif' : 'Nonaktif',
          ...(pass && pass.length >= 6 ? { password: pass } : {}),
        });
      });

      invites.forEach((inv) => {
        const cleanEmail = inv.email.trim().toLowerCase();
        if (!cleanEmail || seenEmails.has(cleanEmail)) return;
        seenEmails.add(cleanEmail);
        rows.push({
          uid: `invite:${cleanEmail}`,
          name: inv.name,
          email: cleanEmail,
          role: inv.role,
          isActive: true,
          statusLabel: 'Menunggu Login Google',
        });
      });

      requests.forEach((req) => {
        if (req.status !== 'Menunggu') return;
        const cleanEmail = req.email.trim().toLowerCase();
        if (!cleanEmail || seenEmails.has(cleanEmail)) return;
        seenEmails.add(cleanEmail);
        rows.push({
          uid: req.uid,
          name: req.name,
          email: cleanEmail,
          role: 'calon_staf',
          isActive: false,
          statusLabel: 'Menunggu Persetujuan',
        });
      });

      return rows;
    },
    [adminCredentials]
  );

  // --- Strict Admin-Only Role & User Management Actions ---
  const createStaffUserByAdmin = async (
    name: string,
    email: string,
    password: string,
    role: StaffRole
  ): Promise<{
    uid: string;
    mode: 'created_auth' | 'invited_google' | 'linked_existing' | 'invited_existing';
  }> => {
    if (!isAdmin) {
      throw new Error('Hanya Admin Sekolah yang berhak membuat akun staf.');
    }
    const cleanEmail = email.trim().toLowerCase();
    const cleanName = name.trim().slice(0, 100);
    if (cleanEmail === PRIMARY_ADMIN_EMAIL) {
      throw new Error('Akun Admin Utama sudah memiliki akses admin permanen.');
    }
    if (password.length < 6) {
      throw new Error('Kata sandi minimal harus 6 karakter.');
    }

    if (authSource === 'spreadsheet') {
      const res = await upsertSpreadsheetStaffUser(sheetSessionTokenRef.current, {
        name: cleanName,
        email: cleanEmail,
        role,
        password,
        isActive: true,
      });
      applySheetStaffLists(res);
      return { uid: res.uid || '', mode: 'created_auth' };
    }

    if (!auth.currentUser) {
      throw new Error('Silakan login sebagai Admin Sekolah terlebih dahulu.');
    }

    const secondaryAuth = getSecondaryAuth();
    let newUid = '';
    try {
      const cred = await createUserWithEmailAndPassword(secondaryAuth, cleanEmail, password);
      newUid = cred.user.uid;
      await updateProfile(cred.user, { displayName: cleanName });
      await sendEmailVerification(cred.user).catch(() => {});
      await signOut(secondaryAuth);
    } catch (err) {
      await signOut(secondaryAuth).catch(() => {});
      const msg = err instanceof Error ? err.message : String(err);
      if (msg.includes('auth/operation-not-allowed')) {
        await inviteStaffByEmail(cleanEmail, cleanName, role);
        return { uid: '', mode: 'invited_google' };
      }
      if (msg.includes('auth/email-already-in-use')) {
        const existingUid =
          fbStaffAccounts.find((s) => s.email.trim().toLowerCase() === cleanEmail)?.uid ||
          fbRoleRequests.find((r) => r.email.trim().toLowerCase() === cleanEmail)?.uid ||
          '';
        if (existingUid) {
          await assignStaffByUid(existingUid, cleanEmail, cleanName, role, password);
          return { uid: existingUid, mode: 'linked_existing' };
        }
        await inviteStaffByEmail(cleanEmail, cleanName, role);
        return { uid: '', mode: 'invited_existing' };
      }
      throw new Error(`Gagal membuat akun Firebase Auth: ${msg}`);
    }

    try {
      const batch = writeBatch(db);
      batch.set(doc(db, 'admins', newUid), {
        email: cleanEmail,
        name: cleanName,
        role,
        isActive: true,
        assignedBy: auth.currentUser.uid,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      batch.set(doc(db, 'admin_credentials', newUid), {
        email: cleanEmail,
        initialPassword: password.slice(0, 128),
        updatedBy: auth.currentUser.uid,
        updatedAt: serverTimestamp(),
      });
      if (fbRoleRequests.some((r) => r.uid === newUid && r.status !== 'Disetujui')) {
        batch.update(doc(db, 'role_requests', newUid), {
          status: 'Disetujui',
          updatedAt: serverTimestamp(),
        });
      }
      if (fbRoleInvites.some((inv) => inv.email.toLowerCase() === cleanEmail)) {
        batch.delete(doc(db, 'role_invites', cleanEmail));
      }
      await batch.commit();

      const nextAccounts: StaffAccount[] = [
        ...fbStaffAccounts.filter((s) => s.uid !== newUid),
        {
          uid: newUid,
          email: cleanEmail,
          name: cleanName,
          role,
          isActive: true,
          assignedBy: auth.currentUser.uid,
          createdAt: new Date().toISOString(),
        },
      ];
      const nextInvites = fbRoleInvites.filter((inv) => inv.email.toLowerCase() !== cleanEmail);
      const nextRequests = fbRoleRequests.map((r) =>
        r.uid === newUid ? { ...r, status: 'Disetujui' as const } : r
      );
      const authCtx = await getGasAuthContext();
      syncStaffSheetToSpreadsheet(
        buildMergedStaffRows(nextAccounts, nextInvites, nextRequests, { [cleanEmail]: password }),
        authCtx
      ).then(captureSheetMeta);

      return { uid: newUid, mode: 'created_auth' };
    } catch (error) {
      handleFirestoreError(error, OperationType.WRITE, `admins/${newUid}`);
      return { uid: newUid, mode: 'created_auth' };
    }
  };

  const inviteStaffByEmail = async (email: string, name: string, role: StaffRole) => {
    if (!isAdmin) {
      throw new Error('Hanya Admin Sekolah yang berhak mengatur role.');
    }
    const cleanEmail = email.trim().toLowerCase();
    const rawName = name.trim().slice(0, 100);
    const cleanName = rawName.length >= 2 ? rawName : 'Staf Sekolah';
    if (cleanEmail === PRIMARY_ADMIN_EMAIL) {
      throw new Error('Akun Admin Utama sudah memiliki akses admin permanen.');
    }

    if (authSource === 'spreadsheet') {
      const res = await upsertSpreadsheetStaffUser(sheetSessionTokenRef.current, {
        name: cleanName,
        email: cleanEmail,
        role,
        isActive: true,
      });
      applySheetStaffLists(res);
      return;
    }

    if (!auth.currentUser) {
      throw new Error('Silakan login sebagai Admin Sekolah terlebih dahulu.');
    }

    const existingStaff = fbStaffAccounts.find((s) => s.email.trim().toLowerCase() === cleanEmail);
    if (existingStaff) {
      await assignStaffByUid(existingStaff.uid, cleanEmail, cleanName, role);
      return;
    }
    const existingReq = fbRoleRequests.find((r) => r.email.trim().toLowerCase() === cleanEmail);
    if (existingReq) {
      await assignStaffByUid(existingReq.uid, cleanEmail, cleanName, role);
      return;
    }

    const alreadyInvited = fbRoleInvites.some((inv) => inv.email.trim().toLowerCase() === cleanEmail);
    try {
      const inviteRef = doc(db, 'role_invites', cleanEmail);
      if (alreadyInvited) {
        await updateDoc(inviteRef, {
          name: cleanName,
          role,
        });
      } else {
        await setDoc(inviteRef, {
          email: cleanEmail,
          name: cleanName,
          role,
          createdBy: auth.currentUser.uid,
          createdAt: serverTimestamp(),
        });
      }

      const nextInvites: RoleInvite[] = [
        ...fbRoleInvites.filter((inv) => inv.email.toLowerCase() !== cleanEmail),
        {
          email: cleanEmail,
          name: cleanName,
          role,
          createdBy: auth.currentUser.uid,
          createdAt: new Date().toISOString(),
        },
      ];
      const authCtx = await getGasAuthContext();
      syncStaffSheetToSpreadsheet(
        buildMergedStaffRows(fbStaffAccounts, nextInvites, fbRoleRequests),
        authCtx
      ).then(captureSheetMeta);
    } catch (error) {
      handleFirestoreError(error, OperationType.WRITE, `role_invites/${cleanEmail}`);
    }
  };

  const assignStaffByUid = async (
    uid: string,
    email: string,
    name: string,
    role: StaffRole,
    initialPassword?: string
  ) => {
    if (!isAdmin) {
      throw new Error('Hanya Admin Sekolah yang berhak menetapkan role.');
    }
    const cleanUid = uid.trim();
    const cleanEmail = email.trim().toLowerCase();
    const cleanName = name.trim().slice(0, 100);
    if (!cleanUid) {
      throw new Error('UID pengguna tidak ditemukan.');
    }
    if (cleanEmail === PRIMARY_ADMIN_EMAIL && !isPrimaryAdmin) {
      throw new Error('Akun Admin Utama tidak dapat diubah oleh admin lain.');
    }

    if (authSource === 'spreadsheet') {
      const res = await upsertSpreadsheetStaffUser(sheetSessionTokenRef.current, {
        uid: cleanUid,
        name: cleanName,
        email: cleanEmail,
        role,
        password: initialPassword?.trim(),
        isActive: true,
      });
      applySheetStaffLists(res);
      return;
    }

    if (!auth.currentUser) {
      throw new Error('Silakan login sebagai Admin Sekolah terlebih dahulu.');
    }

    const existingAccount = fbStaffAccounts.find((s) => s.uid === cleanUid);
    const resolvedEmail = existingAccount ? existingAccount.email.toLowerCase() : cleanEmail;
    try {
      const batch = writeBatch(db);
      if (existingAccount) {
        batch.update(doc(db, 'admins', cleanUid), {
          name: cleanName,
          role,
          isActive: true,
          assignedBy: auth.currentUser.uid,
          updatedAt: serverTimestamp(),
        });
      } else {
        batch.set(doc(db, 'admins', cleanUid), {
          email: resolvedEmail,
          name: cleanName,
          role,
          isActive: true,
          assignedBy: auth.currentUser.uid,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      }
      if (initialPassword && initialPassword.trim().length >= 6) {
        const hasCredDoc = Boolean(adminCredentials[cleanUid]);
        if (hasCredDoc) {
          batch.update(doc(db, 'admin_credentials', cleanUid), {
            initialPassword: initialPassword.trim().slice(0, 128),
            updatedBy: auth.currentUser.uid,
            updatedAt: serverTimestamp(),
          });
        } else {
          batch.set(doc(db, 'admin_credentials', cleanUid), {
            email: resolvedEmail,
            initialPassword: initialPassword.trim().slice(0, 128),
            updatedBy: auth.currentUser.uid,
            updatedAt: serverTimestamp(),
          });
        }
      }
      if (fbRoleRequests.some((r) => r.uid === cleanUid && r.status !== 'Disetujui')) {
        batch.update(doc(db, 'role_requests', cleanUid), {
          status: 'Disetujui',
          updatedAt: serverTimestamp(),
        });
      }
      if (fbRoleInvites.some((inv) => inv.email.toLowerCase() === resolvedEmail)) {
        batch.delete(doc(db, 'role_invites', resolvedEmail));
      }
      await batch.commit();

      const nextAccounts: StaffAccount[] = [
        ...fbStaffAccounts.filter((s) => s.uid !== cleanUid),
        {
          uid: cleanUid,
          email: resolvedEmail,
          name: cleanName,
          role,
          isActive: true,
          assignedBy: auth.currentUser.uid,
          createdAt: existingAccount?.createdAt || new Date().toISOString(),
        },
      ];
      const nextInvites = fbRoleInvites.filter((inv) => inv.email.toLowerCase() !== resolvedEmail);
      const nextRequests = fbRoleRequests.map((r) =>
        r.uid === cleanUid ? { ...r, status: 'Disetujui' as const } : r
      );
      const authCtx = await getGasAuthContext();
      syncStaffSheetToSpreadsheet(
        buildMergedStaffRows(
          nextAccounts,
          nextInvites,
          nextRequests,
          initialPassword && initialPassword.trim().length >= 6
            ? { [resolvedEmail]: initialPassword.trim() }
            : undefined
        ),
        authCtx
      ).then(captureSheetMeta);
    } catch (error) {
      handleFirestoreError(error, OperationType.WRITE, `admins/${cleanUid}`);
    }
  };

  const assignStaffAuto = async (params: {
    email: string;
    name: string;
    role: StaffRole;
    uid?: string;
    password?: string;
  }): Promise<{ mode: 'uid_linked' | 'created_auth' | 'invited_auto_bind'; uid?: string }> => {
    if (!isAdmin) {
      throw new Error('Hanya Admin Sekolah yang berhak menetapkan role.');
    }
    const cleanEmail = params.email.trim().toLowerCase();
    const cleanName = params.name.trim().slice(0, 100);
    const manualUid = params.uid?.trim() || '';
    const cleanPass = params.password?.trim() || '';

    if (cleanEmail === PRIMARY_ADMIN_EMAIL) {
      throw new Error('Akun Admin Utama sudah memiliki akses admin permanen.');
    }

    if (authSource === 'spreadsheet') {
      const res = await upsertSpreadsheetStaffUser(sheetSessionTokenRef.current, {
        ...(manualUid ? { uid: manualUid } : {}),
        name: cleanName,
        email: cleanEmail,
        role: params.role,
        ...(cleanPass.length >= 6 ? { password: cleanPass } : {}),
        isActive: true,
      });
      applySheetStaffLists(res);
      return { mode: manualUid ? 'uid_linked' : 'created_auth', uid: res.uid };
    }

    const matchedStaff = fbStaffAccounts.find((s) => s.email.trim().toLowerCase() === cleanEmail);
    const matchedRequest = fbRoleRequests.find((r) => r.email.trim().toLowerCase() === cleanEmail);
    const resolvedUid = manualUid || matchedStaff?.uid || matchedRequest?.uid || '';

    if (resolvedUid) {
      await assignStaffByUid(resolvedUid, cleanEmail, cleanName, params.role, cleanPass);
      return { mode: 'uid_linked', uid: resolvedUid };
    }

    if (cleanPass.length >= 6) {
      const res = await createStaffUserByAdmin(cleanName, cleanEmail, cleanPass, params.role);
      if (res.mode === 'created_auth') {
        return { mode: 'created_auth', uid: res.uid };
      }
      if (res.mode === 'linked_existing') {
        return { mode: 'uid_linked', uid: res.uid };
      }
      return { mode: 'invited_auto_bind' };
    }

    await inviteStaffByEmail(cleanEmail, cleanName, params.role);
    return { mode: 'invited_auto_bind' };
  };

  const updateStaffAccount = async (
    uid: string,
    updates: { name: string; role: StaffRole; isActive: boolean }
  ) => {
    if (!isAdmin) {
      throw new Error('Hanya Admin Sekolah yang berhak mengubah role.');
    }
    if (uid === user?.uid) {
      throw new Error('Anda tidak dapat mengubah role atau menonaktifkan akun Anda sendiri.');
    }
    const target = staffAccounts.find((s) => s.uid === uid);
    if (target?.email === PRIMARY_ADMIN_EMAIL) {
      throw new Error('Akun Admin Utama tidak dapat diubah role atau dinonaktifkan.');
    }
    if (
      target?.role === 'admin' &&
      (updates.role !== 'admin' || !updates.isActive) &&
      !isPrimaryAdmin
    ) {
      throw new Error('Hanya Admin Utama yang dapat menurunkan atau menonaktifkan Admin lain.');
    }

    if (authSource === 'spreadsheet') {
      const res = await updateSpreadsheetStaffUser(sheetSessionTokenRef.current, {
        uid,
        email: target?.email,
        name: updates.name.trim().slice(0, 100),
        role: updates.role,
        isActive: updates.isActive,
      });
      applySheetStaffLists(res);
      return;
    }

    if (!auth.currentUser) {
      throw new Error('Silakan login sebagai Admin Sekolah terlebih dahulu.');
    }
    try {
      const cleanName = updates.name.trim().slice(0, 100);
      await updateDoc(doc(db, 'admins', uid), {
        name: cleanName,
        role: updates.role,
        isActive: updates.isActive,
        assignedBy: auth.currentUser.uid,
        updatedAt: serverTimestamp(),
      });
      const nextAccounts = fbStaffAccounts.map((s) =>
        s.uid === uid
          ? { ...s, name: cleanName, role: updates.role, isActive: updates.isActive }
          : s
      );
      const authCtx = await getGasAuthContext();
      syncStaffSheetToSpreadsheet(
        buildMergedStaffRows(nextAccounts, fbRoleInvites, fbRoleRequests),
        authCtx
      ).then(captureSheetMeta);
    } catch (error) {
      handleFirestoreError(error, OperationType.UPDATE, `admins/${uid}`);
    }
  };

  const updateStaffCredential = async (
    uid: string,
    email: string,
    initialPassword: string
  ) => {
    if (!isAdmin) {
      throw new Error('Hanya Admin Sekolah yang berhak menyimpan catatan sandi.');
    }
    if (initialPassword.trim().length < 6) {
      throw new Error('Sandi minimal 6 karakter.');
    }
    const cleanPass = initialPassword.trim().slice(0, 128);

    if (authSource === 'spreadsheet') {
      const res = await updateSpreadsheetStaffUser(sheetSessionTokenRef.current, {
        uid,
        email: email.trim().toLowerCase(),
        password: cleanPass,
      });
      applySheetStaffLists(res);
      return;
    }

    if (!auth.currentUser) {
      throw new Error('Silakan login sebagai Admin Sekolah terlebih dahulu.');
    }
    try {
      const credRef = doc(db, 'admin_credentials', uid);
      if (adminCredentials[uid]) {
        await updateDoc(credRef, {
          initialPassword: cleanPass,
          updatedBy: auth.currentUser.uid,
          updatedAt: serverTimestamp(),
        });
      } else {
        await setDoc(credRef, {
          email: email.trim().toLowerCase(),
          initialPassword: cleanPass,
          updatedBy: auth.currentUser.uid,
          updatedAt: serverTimestamp(),
        });
      }
      const authCtx = await getGasAuthContext();
      syncStaffSheetToSpreadsheet(
        buildMergedStaffRows(fbStaffAccounts, fbRoleInvites, fbRoleRequests, {
          [email.trim().toLowerCase()]: cleanPass,
        }),
        authCtx
      ).then(captureSheetMeta);
    } catch (error) {
      handleFirestoreError(error, OperationType.WRITE, `admin_credentials/${uid}`);
    }
  };

  const deleteStaffCredential = async (uid: string) => {
    if (!isAdmin) {
      throw new Error('Hanya Admin Sekolah yang berhak menghapus catatan sandi.');
    }
    if (authSource === 'spreadsheet') return;
    try {
      await deleteDoc(doc(db, 'admin_credentials', uid));
    } catch (error) {
      handleFirestoreError(error, OperationType.DELETE, `admin_credentials/${uid}`);
    }
  };

  const removeStaffAccount = async (uid: string, email?: string) => {
    if (!isAdmin) {
      throw new Error('Hanya Admin Sekolah yang berhak menghapus user.');
    }
    if (uid === user?.uid) {
      throw new Error('Anda tidak dapat menghapus akun Anda sendiri.');
    }
    const target = staffAccounts.find((s) => s.uid === uid);
    const targetEmail = (email || target?.email || '').trim().toLowerCase();
    if (targetEmail === PRIMARY_ADMIN_EMAIL) {
      throw new Error('Akun Admin Utama dilindungi dan tidak dapat dihapus.');
    }
    if (target?.role === 'admin' && !isPrimaryAdmin) {
      throw new Error('Hanya Admin Utama yang dapat menghapus pengguna dengan role Admin.');
    }

    if (authSource === 'spreadsheet') {
      const res = await deleteSpreadsheetStaffUser(sheetSessionTokenRef.current, {
        uid,
        email: targetEmail,
      });
      applySheetStaffLists(res);
      return;
    }

    try {
      const batch = writeBatch(db);
      batch.delete(doc(db, 'admins', uid));
      batch.delete(doc(db, 'admin_credentials', uid));
      batch.delete(doc(db, 'role_requests', uid));
      if (targetEmail) {
        batch.delete(doc(db, 'role_invites', targetEmail));
      }
      await batch.commit();
      const nextAccounts = fbStaffAccounts.filter((s) => s.uid !== uid);
      const nextInvites = fbRoleInvites.filter((inv) => inv.email.toLowerCase() !== targetEmail);
      const nextRequests = fbRoleRequests.filter((r) => r.uid !== uid);
      const authCtx = await getGasAuthContext();
      syncStaffSheetToSpreadsheet(
        buildMergedStaffRows(nextAccounts, nextInvites, nextRequests),
        authCtx
      ).then(captureSheetMeta);
    } catch (error) {
      handleFirestoreError(error, OperationType.DELETE, `admins/${uid}`);
    }
  };

  const updateRoleInvite = async (email: string, name: string, role: StaffRole) => {
    if (!isAdmin) throw new Error('Akses ditolak.');
    const cleanEmail = email.trim().toLowerCase();
    const rawName = name.trim().slice(0, 100);
    const cleanName = rawName.length >= 2 ? rawName : 'Staf Sekolah';

    if (authSource === 'spreadsheet') {
      const res = await upsertSpreadsheetStaffUser(sheetSessionTokenRef.current, {
        name: cleanName,
        email: cleanEmail,
        role,
        isActive: true,
      });
      applySheetStaffLists(res);
      return;
    }

    try {
      await updateDoc(doc(db, 'role_invites', cleanEmail), {
        name: cleanName,
        role,
      });
      const nextInvites = fbRoleInvites.map((inv) =>
        inv.email.toLowerCase() === cleanEmail ? { ...inv, name: cleanName, role } : inv
      );
      const authCtx = await getGasAuthContext();
      syncStaffSheetToSpreadsheet(
        buildMergedStaffRows(fbStaffAccounts, nextInvites, fbRoleRequests),
        authCtx
      ).then(captureSheetMeta);
    } catch (error) {
      handleFirestoreError(error, OperationType.UPDATE, `role_invites/${cleanEmail}`);
    }
  };

  const revokeRoleInvite = async (email: string) => {
    if (!isAdmin) throw new Error('Akses ditolak.');
    const cleanEmail = email.trim().toLowerCase();

    if (authSource === 'spreadsheet') {
      const res = await deleteSpreadsheetStaffUser(sheetSessionTokenRef.current, {
        email: cleanEmail,
      });
      applySheetStaffLists(res);
      return;
    }

    try {
      await deleteDoc(doc(db, 'role_invites', cleanEmail));
      const nextInvites = fbRoleInvites.filter((inv) => inv.email.toLowerCase() !== cleanEmail);
      const authCtx = await getGasAuthContext();
      syncStaffSheetToSpreadsheet(
        buildMergedStaffRows(fbStaffAccounts, nextInvites, fbRoleRequests),
        authCtx
      ).then(captureSheetMeta);
    } catch (error) {
      handleFirestoreError(error, OperationType.DELETE, `role_invites/${cleanEmail}`);
    }
  };

  const approveRoleRequest = async (req: RoleRequest, role: StaffRole) => {
    if (!isAdmin) {
      throw new Error('Hanya Admin Sekolah yang dapat menyetujui akses.');
    }

    if (authSource === 'spreadsheet') {
      const res = await approveSpreadsheetRoleRequest(sheetSessionTokenRef.current, {
        uid: req.uid,
        email: req.email,
        role,
      });
      applySheetStaffLists(res);
      return;
    }

    if (!auth.currentUser) {
      throw new Error('Silakan login sebagai Admin Sekolah terlebih dahulu.');
    }
    try {
      const batch = writeBatch(db);
      const cleanEmail = req.email.trim().toLowerCase();
      const rawName = req.name.trim().slice(0, 100);
      const cleanName = rawName.length >= 2 ? rawName : 'Staf Sekolah';
      const staffData = {
        email: cleanEmail,
        name: cleanName,
        role,
        isActive: true,
        assignedBy: auth.currentUser.uid,
      };
      const existingAcc = fbStaffAccounts.find((s) => s.uid === req.uid);
      if (existingAcc) {
        batch.update(doc(db, 'admins', req.uid), {
          name: cleanName,
          role,
          isActive: true,
          assignedBy: auth.currentUser.uid,
          updatedAt: serverTimestamp(),
        });
      } else {
        batch.set(doc(db, 'admins', req.uid), {
          ...staffData,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      }
      batch.update(doc(db, 'role_requests', req.uid), {
        status: 'Disetujui',
        updatedAt: serverTimestamp(),
      });
      await batch.commit();

      const nextAccounts: StaffAccount[] = [
        ...fbStaffAccounts.filter((s) => s.uid !== req.uid),
        {
          uid: req.uid,
          ...staffData,
          createdAt: existingAcc?.createdAt || new Date().toISOString(),
        },
      ];
      const nextRequests = fbRoleRequests.map((r) =>
        r.uid === req.uid ? { ...r, status: 'Disetujui' as const } : r
      );
      const authCtx = await getGasAuthContext();
      syncStaffSheetToSpreadsheet(
        buildMergedStaffRows(nextAccounts, fbRoleInvites, nextRequests),
        authCtx
      ).then(captureSheetMeta);
    } catch (error) {
      handleFirestoreError(error, OperationType.WRITE, `approve_role/${req.uid}`);
    }
  };

  const rejectRoleRequest = async (uid: string) => {
    if (!isAdmin) throw new Error('Akses ditolak.');
    if (authSource === 'spreadsheet') {
      const res = await rejectSpreadsheetRoleRequest(sheetSessionTokenRef.current, uid);
      applySheetStaffLists(res);
      return;
    }
    try {
      await updateDoc(doc(db, 'role_requests', uid), {
        status: 'Ditolak',
        updatedAt: serverTimestamp(),
      });
      const nextRequests = fbRoleRequests.map((r) =>
        r.uid === uid ? { ...r, status: 'Ditolak' as const } : r
      );
      const authCtx = await getGasAuthContext();
      syncStaffSheetToSpreadsheet(
        buildMergedStaffRows(fbStaffAccounts, fbRoleInvites, nextRequests),
        authCtx
      ).then(captureSheetMeta);
    } catch (error) {
      handleFirestoreError(error, OperationType.UPDATE, `role_requests/${uid}`);
    }
  };

  const deleteRoleRequest = async (uid: string) => {
    if (!isAdmin) throw new Error('Akses ditolak.');
    if (authSource === 'spreadsheet') {
      const res = await deleteSpreadsheetStaffUser(sheetSessionTokenRef.current, { uid });
      applySheetStaffLists(res);
      return;
    }
    try {
      await deleteDoc(doc(db, 'role_requests', uid));
      const nextRequests = fbRoleRequests.filter((r) => r.uid !== uid);
      const authCtx = await getGasAuthContext();
      syncStaffSheetToSpreadsheet(
        buildMergedStaffRows(fbStaffAccounts, fbRoleInvites, nextRequests),
        authCtx
      ).then(captureSheetMeta);
    } catch (error) {
      handleFirestoreError(error, OperationType.DELETE, `role_requests/${uid}`);
    }
  };

  const seedSampleDataToFirestore = async (): Promise<number> => {
    if (!isAuthorizedStaff) {
      throw new Error('Silakan login sebagai Admin atau Staf HUMAS aktif terlebih dahulu.');
    }

    if (authSource === 'spreadsheet') {
      const authCtx = await getGasAuthContext();
      const res = await syncAllToSpreadsheet(
        {
          mouPartners: sheetMou.length > 0 ? sheetMou : INITIAL_MOU_PARTNERS,
          activityGallery: sheetGallery.length > 0 ? sheetGallery : INITIAL_ACTIVITY_GALLERY,
          publicationProofs:
            sheetPublications.length > 0 ? sheetPublications : INITIAL_PUBLICATION_PROOFS,
          partnershipInquiries: sheetInquiries.length > 0 ? sheetInquiries : INITIAL_INQUIRIES,
          ...(isAdmin
            ? { staffAccounts: buildMergedStaffRows(staffAccounts, roleInvites, roleRequests) }
            : {}),
        },
        authCtx
      );
      if (!res.ok) throw new Error(res.message);
      captureSheetMeta(res);
      await refreshSpreadsheetData(sheetSessionTokenRef.current);
      return INITIAL_MOU_PARTNERS.length + INITIAL_ACTIVITY_GALLERY.length + INITIAL_PUBLICATION_PROOFS.length;
    }

    if (!auth.currentUser) {
      throw new Error('Silakan login terlebih dahulu.');
    }
    const uid = auth.currentUser.uid;
    const batch = writeBatch(db);
    let count = 0;

    if (liveMou.length === 0) {
      for (const item of INITIAL_MOU_PARTNERS) {
        const ref = doc(collection(db, 'mou_partners'));
        batch.set(ref, {
          partnerName: item.partnerName,
          category: item.category,
          mouNumber: item.mouNumber,
          scope: item.scope,
          startDate: item.startDate,
          endDate: item.endDate,
          status: item.status,
          logoDriveId: item.logoDriveId,
          logoUrl: item.logoUrl,
          pdfDriveId: item.pdfDriveId,
          pdfPreviewUrl: item.pdfPreviewUrl,
          createdBy: uid,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
        count++;
      }
    }

    if (liveGallery.length === 0) {
      for (const gal of INITIAL_ACTIVITY_GALLERY.slice(0, 3)) {
        const ref = doc(collection(db, 'activity_gallery'));
        batch.set(ref, {
          title: gal.title,
          category: gal.category,
          eventDate: gal.eventDate,
          location: gal.location,
          description: gal.description,
          images: gal.images.map((img) => ({
            driveId: img.driveId,
            url: img.url.startsWith('/') ? `${window.location.origin}${img.url}` : img.url,
          })),
          createdBy: uid,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
        count++;
      }
    }

    if (livePublications.length === 0) {
      for (const pub of INITIAL_PUBLICATION_PROOFS.slice(0, 2)) {
        const ref = doc(collection(db, 'publication_proofs'));
        batch.set(ref, {
          title: pub.title,
          mediaName: pub.mediaName,
          publishedDate: pub.publishedDate,
          articleUrl: pub.articleUrl,
          screenshotDriveId: pub.screenshotDriveId,
          screenshotUrl: pub.screenshotUrl.startsWith('/')
            ? `${window.location.origin}${pub.screenshotUrl}`
            : pub.screenshotUrl,
          createdBy: uid,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
        count++;
      }
    }

    if (count > 0) {
      try {
        await batch.commit();
      } catch (error) {
        handleFirestoreError(error, OperationType.WRITE, 'batch_seed');
      }
    }
    return count;
  };

  // Idempotent, Spark Free Tier-safe sync from Spreadsheet to Cloud Firestore (skips identical records)
  const syncSpreadsheetToFirebase = async (): Promise<{
    synced: number;
    skipped: number;
    message: string;
  }> => {
    if (!auth.currentUser || !isFirebaseStaff) {
      throw new Error(
        'Hubungkan akun Google Firebase Sekolah terlebih dahulu sebelum menyinkronkan data ke Cloud Firestore.'
      );
    }
    setFirebaseSyncing(true);
    try {
      const uid = auth.currentUser.uid;
      const normalizeDate = (raw: string): string => {
        const clean = String(raw || '').trim().slice(0, 10);
        return /^\d{4}-\d{2}-\d{2}$/.test(clean) ? clean : new Date().toISOString().slice(0, 10);
      };
      const sanitizeDocId = (raw: string, prefix: string, idx: number): string => {
        const cleaned = String(raw || '')
          .replace(/[^a-zA-Z0-9_-]/g, '_')
          .slice(0, 120);
        return cleaned || `${prefix}_${Date.now()}_${idx}`;
      };

      const [mouSnap, galSnap, pubSnap, inqSnap] = await Promise.all([
        getDocs(query(collection(db, 'mou_partners'), limit(100))),
        getDocs(query(collection(db, 'activity_gallery'), limit(100))),
        getDocs(query(collection(db, 'publication_proofs'), limit(100))),
        getDocs(query(collection(db, 'partnership_inquiries'), limit(100))),
      ]);

      const existingMouMap = new Map(mouSnap.docs.map((d) => [d.id, d.data()]));
      const existingGalMap = new Map(galSnap.docs.map((d) => [d.id, d.data()]));
      const existingPubMap = new Map(pubSnap.docs.map((d) => [d.id, d.data()]));
      const existingInqMap = new Map(inqSnap.docs.map((d) => [d.id, d.data()]));

      type BatchOp =
        | { kind: 'set'; ref: ReturnType<typeof doc>; data: Record<string, unknown> }
        | { kind: 'update'; ref: ReturnType<typeof doc>; data: Record<string, unknown> };
      const ops: BatchOp[] = [];
      let skipped = 0;

      const sourceMou = (sheetMou.length > 0 ? sheetMou : mouList).filter((m) => !m.isDemo);
      sourceMou.forEach((m, idx) => {
        const partnerName = m.partnerName.trim().slice(0, 150);
        const mouNumber = m.mouNumber.trim().slice(0, 80);
        const scope = m.scope.trim().slice(0, 600);
        if (partnerName.length < 2 || mouNumber.length < 2 || scope.length < 5) {
          skipped++;
          return;
        }
        const docId = sanitizeDocId(m.id, 'mou', idx);
        const payload = {
          partnerName,
          category: m.category,
          mouNumber,
          scope,
          startDate: normalizeDate(m.startDate),
          endDate: normalizeDate(m.endDate),
          status: m.status,
          logoDriveId: (m.logoDriveId || '').slice(0, 128),
          logoUrl: sanitizeOptionalHttpUrl(m.logoUrl),
          pdfDriveId: (m.pdfDriveId || '').slice(0, 128),
          pdfPreviewUrl: sanitizeOptionalHttpUrl(m.pdfPreviewUrl),
        };
        const existing = existingMouMap.get(docId);
        if (existing) {
          const same =
            existing.partnerName === payload.partnerName &&
            existing.mouNumber === payload.mouNumber &&
            existing.scope === payload.scope &&
            existing.startDate === payload.startDate &&
            existing.endDate === payload.endDate &&
            existing.status === payload.status &&
            existing.logoUrl === payload.logoUrl &&
            existing.pdfPreviewUrl === payload.pdfPreviewUrl;
          if (same) {
            skipped++;
            return;
          }
          ops.push({
            kind: 'update',
            ref: doc(db, 'mou_partners', docId),
            data: { ...payload, updatedAt: serverTimestamp() },
          });
        } else {
          ops.push({
            kind: 'set',
            ref: doc(db, 'mou_partners', docId),
            data: {
              ...payload,
              createdBy: uid,
              createdAt: serverTimestamp(),
              updatedAt: serverTimestamp(),
            },
          });
        }
      });

      const sourceGal = (sheetGallery.length > 0 ? sheetGallery : galleryList).filter((g) => !g.isDemo);
      sourceGal.forEach((g, idx) => {
        const title = g.title.trim().slice(0, 160);
        const location = g.location.trim().slice(0, 120);
        const description = g.description.trim().slice(0, 1000);
        const safeImages = (g.images || [])
          .slice(0, 10)
          .map((img) => ({
            driveId: (img.driveId || '').slice(0, 128),
            url: (img.url || '').trim().slice(0, 500),
          }))
          .filter((img) => /^https?:\/\/.+/i.test(img.url));
        if (title.length < 3 || location.length < 2 || description.length < 5 || safeImages.length === 0) {
          skipped++;
          return;
        }
        const docId = sanitizeDocId(g.id, 'gal', idx);
        const payload = {
          title,
          category: g.category,
          eventDate: normalizeDate(g.eventDate),
          location,
          description,
          images: safeImages,
        };
        const existing = existingGalMap.get(docId);
        if (existing) {
          const same =
            existing.title === payload.title &&
            existing.eventDate === payload.eventDate &&
            existing.location === payload.location &&
            existing.description === payload.description &&
            JSON.stringify(existing.images || []) === JSON.stringify(payload.images);
          if (same) {
            skipped++;
            return;
          }
          ops.push({
            kind: 'update',
            ref: doc(db, 'activity_gallery', docId),
            data: { ...payload, updatedAt: serverTimestamp() },
          });
        } else {
          ops.push({
            kind: 'set',
            ref: doc(db, 'activity_gallery', docId),
            data: {
              ...payload,
              createdBy: uid,
              createdAt: serverTimestamp(),
              updatedAt: serverTimestamp(),
            },
          });
        }
      });

      const sourcePub = (sheetPublications.length > 0 ? sheetPublications : publicationList).filter(
        (p) => !p.isDemo
      );
      sourcePub.forEach((p, idx) => {
        const title = p.title.trim().slice(0, 180);
        const mediaName = p.mediaName.trim().slice(0, 100);
        const articleUrl = (p.articleUrl || '').trim().slice(0, 500);
        if (title.length < 3 || mediaName.length < 2 || !/^https?:\/\/.+/i.test(articleUrl)) {
          skipped++;
          return;
        }
        const docId = sanitizeDocId(p.id, 'pub', idx);
        const payload = {
          title,
          mediaName,
          publishedDate: normalizeDate(p.publishedDate),
          articleUrl,
          screenshotDriveId: (p.screenshotDriveId || '').slice(0, 128),
          screenshotUrl: sanitizeOptionalHttpUrl(p.screenshotUrl),
        };
        const existing = existingPubMap.get(docId);
        if (existing) {
          const same =
            existing.title === payload.title &&
            existing.mediaName === payload.mediaName &&
            existing.publishedDate === payload.publishedDate &&
            existing.articleUrl === payload.articleUrl &&
            existing.screenshotUrl === payload.screenshotUrl;
          if (same) {
            skipped++;
            return;
          }
          ops.push({
            kind: 'update',
            ref: doc(db, 'publication_proofs', docId),
            data: { ...payload, updatedAt: serverTimestamp() },
          });
        } else {
          ops.push({
            kind: 'set',
            ref: doc(db, 'publication_proofs', docId),
            data: {
              ...payload,
              createdBy: uid,
              createdAt: serverTimestamp(),
              updatedAt: serverTimestamp(),
            },
          });
        }
      });

      const sourceInq = (sheetInquiries.length > 0 ? sheetInquiries : inquiryList).filter(
        (q) => !q.isDemo
      );
      sourceInq.forEach((q, idx) => {
        const organizationName = q.organizationName.trim().slice(0, 150);
        const picName = q.picName.trim().slice(0, 120);
        const email = q.email.trim().slice(0, 150);
        const phone = q.phone.trim().slice(0, 30);
        const message = q.message.trim().slice(0, 2000);
        if (
          organizationName.length < 2 ||
          picName.length < 2 ||
          !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) ||
          phone.length < 6 ||
          message.length < 10
        ) {
          skipped++;
          return;
        }
        const docId = sanitizeDocId(q.id, 'inq', idx);
        const existing = existingInqMap.get(docId);
        if (existing) {
          if (existing.status === q.status) {
            skipped++;
            return;
          }
          ops.push({
            kind: 'update',
            ref: doc(db, 'partnership_inquiries', docId),
            data: { status: q.status, updatedAt: serverTimestamp() },
          });
        } else {
          ops.push({
            kind: 'set',
            ref: doc(db, 'partnership_inquiries', docId),
            data: {
              organizationName,
              picName,
              email,
              phone,
              collaborationType: q.collaborationType,
              message,
              status: 'Baru',
              createdAt: serverTimestamp(),
              updatedAt: serverTimestamp(),
            },
          });
        }
      });

      for (let i = 0; i < ops.length; i += 400) {
        const chunk = ops.slice(i, i + 400);
        const batch = writeBatch(db);
        chunk.forEach((op) => {
          if (op.kind === 'set') {
            batch.set(op.ref, op.data);
          } else {
            batch.update(op.ref, op.data);
          }
        });
        await batch.commit();
      }

      await fetchPublicFirestoreData();
      setLastFirebaseSyncAt(
        new Date().toLocaleTimeString('id-ID', {
          hour: '2-digit',
          minute: '2-digit',
          second: '2-digit',
        })
      );

      return {
        synced: ops.length,
        skipped,
        message:
          ops.length > 0
            ? `${ops.length} data berhasil disinkronkan ke Firebase Firestore (hemat kuota Free Tier: ${skipped} data identik dilewati).`
            : `Seluruh data (${skipped} entri) sudah sinkron identik di Firebase Firestore — 0 operasi tulis tambahan digunakan.`,
      };
    } catch (error) {
      handleFirestoreError(error, OperationType.WRITE, 'sync_spreadsheet_to_firebase');
      throw error;
    } finally {
      setFirebaseSyncing(false);
    }
  };

  // Resolved list precedence:
  // - If Spreadsheet auth mode (without active Firebase staff) -> prefer Spreadsheet data so edits sync across devices.
  // - If Firebase staff is active -> prefer Firestore live data (falling back to Spreadsheet if Firestore is empty).
  // - If public visitor -> prefer whichever source is populated, prioritizing Spreadsheet if Spreadsheet has records and Firebase wasn't seeded yet.
  const sheetHasRecords =
    sheetMou.length > 0 ||
    sheetGallery.length > 0 ||
    sheetPublications.length > 0 ||
    sheetInquiries.length > 0;
  const preferSpreadsheetSource =
    (authSource === 'spreadsheet' && !isFirebaseStaff) ||
    (!firebaseUser && sheetDataLoaded && sheetHasRecords && liveMou.length === 0 && liveGallery.length === 0 && livePublications.length === 0);

  const effectiveLiveMou = useMemo(() => {
    if (preferSpreadsheetSource && sheetDataLoaded) return sheetMou;
    if (liveMou.length > 0) return liveMou;
    if (sheetMou.length > 0) return sheetMou;
    return [];
  }, [preferSpreadsheetSource, sheetDataLoaded, sheetMou, liveMou]);

  const effectiveLiveGallery = useMemo(() => {
    if (preferSpreadsheetSource && sheetDataLoaded) return sheetGallery;
    if (liveGallery.length > 0) return liveGallery;
    if (sheetGallery.length > 0) return sheetGallery;
    return [];
  }, [preferSpreadsheetSource, sheetDataLoaded, sheetGallery, liveGallery]);

  const effectiveLivePubs = useMemo(() => {
    if (preferSpreadsheetSource && sheetDataLoaded) return sheetPublications;
    if (livePublications.length > 0) return livePublications;
    if (sheetPublications.length > 0) return sheetPublications;
    return [];
  }, [preferSpreadsheetSource, sheetDataLoaded, sheetPublications, livePublications]);

  const usingFallbackMou = (loadedFlags.mou || sheetDataLoaded) && effectiveLiveMou.length === 0;
  const usingFallbackGallery =
    (loadedFlags.gallery || sheetDataLoaded) && effectiveLiveGallery.length === 0;
  const usingFallbackPublications =
    (loadedFlags.pubs || sheetDataLoaded) && effectiveLivePubs.length === 0;

  const mouList = useMemo(
    () =>
      effectiveLiveMou.length > 0
        ? effectiveLiveMou
        : INITIAL_MOU_PARTNERS.filter((item) => !dismissedDemoIds[item.id]),
    [effectiveLiveMou, dismissedDemoIds]
  );
  const galleryList = useMemo(
    () =>
      effectiveLiveGallery.length > 0
        ? effectiveLiveGallery
        : INITIAL_ACTIVITY_GALLERY.filter((item) => !dismissedDemoIds[item.id]),
    [effectiveLiveGallery, dismissedDemoIds]
  );
  const publicationList = useMemo(
    () =>
      effectiveLivePubs.length > 0
        ? effectiveLivePubs
        : INITIAL_PUBLICATION_PROOFS.filter((item) => !dismissedDemoIds[item.id]),
    [effectiveLivePubs, dismissedDemoIds]
  );
  const inquiryList = useMemo(() => {
    if (authSource === 'spreadsheet' && !isFirebaseStaff) {
      return sheetInquiries.length > 0
        ? sheetInquiries
        : INITIAL_INQUIRIES.filter((item) => !dismissedDemoIds[item.id]);
    }
    if (liveInquiries.length > 0) return liveInquiries;
    if (sheetInquiries.length > 0) return sheetInquiries;
    return INITIAL_INQUIRIES.filter((item) => !dismissedDemoIds[item.id]);
  }, [authSource, isFirebaseStaff, sheetInquiries, liveInquiries, dismissedDemoIds]);

  const loadingData =
    !sheetDataLoaded && (!loadedFlags.mou || !loadedFlags.gallery || !loadedFlags.pubs);

  const firebaseCounts = useMemo(
    () => ({
      mou: liveMou.length,
      gallery: liveGallery.length,
      publications: livePublications.length,
      inquiries: liveInquiries.length,
    }),
    [liveMou.length, liveGallery.length, livePublications.length, liveInquiries.length]
  );

  const syncDatabaseToSpreadsheet = async (): Promise<SpreadsheetSyncResult> => {
    if (!isAuthorizedStaff) {
      return {
        ok: false,
        message: 'Hanya Admin atau Staf HUMAS aktif yang dapat menyinkronkan ke Spreadsheet.',
      };
    }
    setSheetSyncing(true);
    try {
      const mergedStaff = isAdmin
        ? buildMergedStaffRows(staffAccounts, roleInvites, roleRequests)
        : undefined;
      const authCtx = await getGasAuthContext();
      const result = await syncAllToSpreadsheet(
        {
          mouPartners: mouList,
          activityGallery: galleryList,
          publicationProofs: publicationList,
          partnershipInquiries: inquiryList,
          ...(mergedStaff ? { staffAccounts: mergedStaff } : {}),
        },
        authCtx
      );
      if (result.ok) {
        captureSheetMeta(result);
      }
      return result;
    } finally {
      setSheetSyncing(false);
    }
  };

  const syncAllStaffToSpreadsheet = async (): Promise<boolean> => {
    if (!isAdmin) return false;
    setSheetSyncing(true);
    try {
      const authCtx = await getGasAuthContext();
      const meta = await syncStaffSheetToSpreadsheet(
        buildMergedStaffRows(staffAccounts, roleInvites, roleRequests),
        authCtx
      );
      if (meta) {
        captureSheetMeta(meta);
        return true;
      }
      return false;
    } finally {
      setSheetSyncing(false);
    }
  };

  if (listenerError) {
    console.warn('Recoverable listener notice:', listenerError.message);
  }

  return (
    <HumasContext.Provider
      value={{
        isDark,
        toggleDark,
        user,
        authSource,
        authReady,
        staffRole,
        isPrimaryAdmin,
        isAdmin,
        isAuthorizedStaff,
        isAccountDisabled,
        needsVerification,
        myRoleRequest,
        sessionNotice,
        clearSessionNotice,
        gasAuthStatus,
        refreshGasAuthStatus,
        sheetRefreshing,
        lastSheetRefreshAt,
        refreshSpreadsheetNow,
        loginWithEmail,
        registerWithEmail,
        loginWithGoogle,
        loginWithFacebook,
        loginWithSpreadsheet,
        claimPrimaryAdminSpreadsheet,
        registerWithSpreadsheet,
        resendVerification,
        refreshUserStatus,
        requestPasswordReset,
        logout,
        submitRoleRequest,
        mouList,
        galleryList,
        publicationList,
        inquiryList,
        usingFallbackMou,
        usingFallbackGallery,
        usingFallbackPublications,
        loadingData,
        firestoreConnected,
        firestoreHealth,
        firestoreIssue,
        firebaseLinked: isFirebaseStaff,
        firebaseSyncing,
        lastFirebaseSyncAt,
        firebaseCounts,
        connectFirebaseWithGoogle,
        syncSpreadsheetToFirebase,
        driveConnected,
        driveConnectedEmail,
        connectGoogleDrive,
        testGasDriveAccess,
        staffAccounts,
        adminCredentials,
        roleInvites,
        roleRequests,
        uploadAssetToDrive,
        saveMouPartner,
        removeMouPartner,
        addActivityGallery,
        removeActivityGallery,
        addPublicationProof,
        removePublicationProof,
        submitPartnershipInquiry,
        updateInquiryStatus,
        removeInquiry,
        createStaffUserByAdmin,
        inviteStaffByEmail,
        assignStaffByUid,
        assignStaffAuto,
        updateStaffAccount,
        updateStaffCredential,
        deleteStaffCredential,
        removeStaffAccount,
        updateRoleInvite,
        revokeRoleInvite,
        approveRoleRequest,
        rejectRoleRequest,
        deleteRoleRequest,
        seedSampleDataToFirestore,
        spreadsheetUrl,
        lastSheetSyncAt,
        sheetSyncing,
        syncDatabaseToSpreadsheet,
        syncAllStaffToSpreadsheet,
      }}
    >
      {children}
    </HumasContext.Provider>
  );
};

export function useHumas(): HumasContextValue {
  const ctx = useContext(HumasContext);
  if (!ctx) {
    throw new Error('useHumas harus dipanggil di dalam HumasProvider.');
  }
  return ctx;
}
