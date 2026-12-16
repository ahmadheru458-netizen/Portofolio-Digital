import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import {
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
  auth,
  checkFirestoreHealth,
  db,
  facebookProvider,
  getSecondaryAuth,
  googleProvider,
  handleFirestoreError,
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
  SpreadsheetStaffRowPayload,
  SpreadsheetSyncResult,
  deleteDriveFile,
  getStoredSpreadsheetMeta,
  syncAllToSpreadsheet,
  syncRecordToSpreadsheet,
  syncStaffSheetToSpreadsheet,
} from '../utils/driveUploader';

interface HumasContextValue {
  // Theme
  isDark: boolean;
  toggleDark: () => void;

  // Auth & RBAC
  user: User | null;
  authReady: boolean;
  staffRole: StaffRole | null;
  isPrimaryAdmin: boolean; // True only for verified Primary Admin email
  isAdmin: boolean; // True only for verified active role === 'admin'
  isAuthorizedStaff: boolean; // True for active 'admin' or 'humas'
  isAccountDisabled: boolean;
  needsVerification: boolean;
  myRoleRequest: RoleRequest | null;
  loginWithEmail: (email: string, password: string) => Promise<boolean>;
  registerWithEmail: (name: string, email: string, password: string) => Promise<void>;
  loginWithGoogle: (loginHint?: string) => Promise<boolean>;
  loginWithFacebook: () => Promise<boolean>;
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

  // Admin Role Management Data
  staffAccounts: StaffAccount[];
  adminCredentials: Record<string, AdminCredential>;
  roleInvites: RoleInvite[];
  roleRequests: RoleRequest[];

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

export const HumasProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  // Theme
  const [isDark, setIsDark] = useState<boolean>(() => {
    if (typeof window === 'undefined') return false;
    return window.localStorage.getItem('humasloka_theme') === 'dark';
  });

  useEffect(() => {
    const root = document.documentElement;
    if (isDark) {
      root.classList.add('dark');
      window.localStorage.setItem('humasloka_theme', 'dark');
    } else {
      root.classList.remove('dark');
      window.localStorage.setItem('humasloka_theme', 'light');
    }
  }, [isDark]);

  const toggleDark = () => setIsDark((prev) => !prev);

  // Auth & RBAC state
  const [user, setUser] = useState<User | null>(null);
  const [authReady, setAuthReady] = useState(false);
  const [roleReady, setRoleReady] = useState(false);
  const [staffRole, setStaffRole] = useState<StaffRole | null>(null);
  const [isAccountDisabled, setIsAccountDisabled] = useState(false);
  const [myRoleRequest, setMyRoleRequest] = useState<RoleRequest | null>(null);
  const [firestoreConnected, setFirestoreConnected] = useState(true);
  const [firestoreHealth, setFirestoreHealth] = useState<FirestoreHealthResult>({ connected: true });
  const [firestoreIssue, setFirestoreIssue] = useState('');
  const [listenerError, setListenerError] = useState<Error | null>(null);
  const [, setUserRevision] = useState(0);
  const bootstrapInFlightRef = useRef<Record<string, Promise<boolean>>>({});
  const resolveRoleInFlightRef = useRef<Record<string, Promise<boolean>>>({});

  const reportListenerError = useCallback(
    (error: unknown, operationType: OperationType, path: string | null) => {
      try {
        handleFirestoreError(error, operationType, path);
      } catch (wrapped) {
        setListenerError(wrapped instanceof Error ? wrapped : new Error(String(wrapped)));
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

  useEffect(() => {
    checkFirestoreHealth().then((health) => {
      setFirestoreHealth(health);
      setFirestoreConnected(health.connected);
      if (!health.connected && health.message) {
        setFirestoreIssue(health.message);
      }
    });
  }, []);

  const resolveUserRole = useCallback(async (firebaseUser: User | null): Promise<boolean> => {
    if (!firebaseUser) {
      setStaffRole(null);
      setIsAccountDisabled(false);
      setMyRoleRequest(null);
      setRoleReady(true);
      return false;
    }

    const existingPromise = resolveRoleInFlightRef.current[firebaseUser.uid];
    if (existingPromise) {
      return existingPromise;
    }

    const normalizedEmail = (
      firebaseUser.email ||
      firebaseUser.providerData?.find((p) => Boolean(p?.email))?.email ||
      ''
    )
      .trim()
      .toLowerCase();

    if (!normalizedEmail) {
      setStaffRole(null);
      setIsAccountDisabled(false);
      setMyRoleRequest(null);
      setRoleReady(true);
      return false;
    }

    const task = (async (): Promise<boolean> => {

    try {
      const roleRef = doc(db, 'admins', firebaseUser.uid);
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
        if (normalizedEmail === PRIMARY_ADMIN_EMAIL && firebaseUser.emailVerified) {
          if (data.role !== 'admin' || data.isActive !== true) {
            const rawName = (data.name || firebaseUser.displayName || 'Admin Utama Sekolah').trim().slice(0, 100);
            updateDoc(roleRef, {
              name: rawName.length >= 2 ? rawName : 'Admin Utama Sekolah',
              role: 'admin',
              isActive: true,
              assignedBy: firebaseUser.uid,
              updatedAt: serverTimestamp(),
            }).catch((err) => console.error('Gagal menyinkronkan role Admin Utama:', err));
          }
          setStaffRole('admin');
          setIsAccountDisabled(false);
          setMyRoleRequest(null);
          return true;
        }
        if (recordEmail && recordEmail !== normalizedEmail) {
          setStaffRole(null);
          setIsAccountDisabled(false);
          setMyRoleRequest(null);
          return false;
        }
        if (data.isActive === false) {
          setStaffRole(null);
          setIsAccountDisabled(true);
          setMyRoleRequest(null);
          return false;
        }
        if (data.role === 'admin' && !firebaseUser.emailVerified) {
          setStaffRole(null);
          setIsAccountDisabled(false);
          setMyRoleRequest(null);
          return false;
        }
        const resolvedRole: StaffRole = data.role === 'admin' ? 'admin' : 'humas';
        setStaffRole(resolvedRole);
        setIsAccountDisabled(false);
        setMyRoleRequest(null);
        return true;
      }

      if (!firebaseUser.emailVerified) {
        setStaffRole(null);
        setIsAccountDisabled(false);
        setMyRoleRequest(null);
        return false;
      }

      // Primary admin bootstrap if record doesn't exist yet (verified email required)
      if (normalizedEmail === PRIMARY_ADMIN_EMAIL) {
        const key = firebaseUser.uid;
        const rawAdminName = (firebaseUser.displayName || 'Admin Utama Sekolah').trim().slice(0, 100);
        const safeAdminName = rawAdminName.length >= 2 ? rawAdminName : 'Admin Utama Sekolah';
        if (!bootstrapInFlightRef.current[key]) {
          bootstrapInFlightRef.current[key] = setDoc(roleRef, {
            email: normalizedEmail,
            name: safeAdminName,
            role: 'admin',
            isActive: true,
            assignedBy: firebaseUser.uid,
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
        setStaffRole('admin');
        setIsAccountDisabled(false);
        setMyRoleRequest(null);
        setRoleReady(true);
        return true;
      }

      // Check if Admin pre-authorized this email via role_invites
      if (normalizedEmail) {
        try {
          const inviteRef = doc(db, 'role_invites', normalizedEmail);
          const inviteSnap = await getDoc(inviteRef);
          if (inviteSnap.exists()) {
            const invite = inviteSnap.data() as RoleInvite;
            const rawInviteName = (
              invite.name ||
              firebaseUser.displayName ||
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
            batch.delete(doc(db, 'role_requests', firebaseUser.uid));
            await batch.commit();
            setStaffRole(invite.role);
            setIsAccountDisabled(false);
            setMyRoleRequest(null);
            return true;
          }
        } catch (err) {
          console.error('Gagal mengklaim undangan role:', err);
        }
      }

      // Check existing role request if user already asked for access
      try {
        const reqSnap = await getDoc(doc(db, 'role_requests', firebaseUser.uid));
        if (reqSnap.exists()) {
          setMyRoleRequest(reqSnap.data() as RoleRequest);
        } else {
          setMyRoleRequest(null);
        }
      } catch {
        setMyRoleRequest(null);
      }

      setStaffRole(null);
      setIsAccountDisabled(false);
      setRoleReady(true);
      return false;
    } catch {
      const fallbackAdmin =
        normalizedEmail === PRIMARY_ADMIN_EMAIL && firebaseUser.emailVerified;
      setStaffRole(fallbackAdmin ? 'admin' : null);
      setIsAccountDisabled(false);
      return fallbackAdmin;
    } finally {
      setRoleReady(true);
      delete resolveRoleInFlightRef.current[firebaseUser.uid];
    }
    })();

    resolveRoleInFlightRef.current[firebaseUser.uid] = task;
    return task;
  }, []);

  useEffect(() => {
    getRedirectResult(auth).catch(() => {
      // Ignore redirect fallback errors on boot
    });
    const unsubscribe = onAuthStateChanged(
      auth,
      async (firebaseUser) => {
        setRoleReady(false);
        setUser(firebaseUser);
        try {
          await resolveUserRole(firebaseUser);
        } finally {
          setRoleReady(true);
          setAuthReady(true);
        }
      },
      (err) => {
        console.error('Auth listener error:', err);
        setUser(null);
        setStaffRole(null);
        setRoleReady(true);
        setAuthReady(true);
      }
    );
    return unsubscribe;
  }, [resolveUserRole]);

  // Live role watcher for logged-in staff so role edits or revocations take effect immediately
  useEffect(() => {
    if (!authReady || !roleReady || !user) return;
    const unsubRole = onSnapshot(
      doc(db, 'admins', user.uid),
      (snap) => {
        const normalizedEmail = (
          user.email ||
          user.providerData?.find((p) => Boolean(p?.email))?.email ||
          ''
        )
          .trim()
          .toLowerCase();
        if (normalizedEmail === PRIMARY_ADMIN_EMAIL && user.emailVerified) {
          setStaffRole('admin');
          setIsAccountDisabled(false);
          return;
        }
        if (snap.exists()) {
          const data = snap.data() as Omit<StaffAccount, 'uid'>;
          const recordEmail = (data.email || '').trim().toLowerCase();
          if (recordEmail && recordEmail !== normalizedEmail) {
            setStaffRole(null);
            setIsAccountDisabled(false);
            return;
          }
          if (data.isActive === false) {
            setStaffRole(null);
            setIsAccountDisabled(true);
          } else if (data.role === 'admin' && !user.emailVerified) {
            setStaffRole(null);
            setIsAccountDisabled(false);
          } else {
            setStaffRole(data.role === 'admin' ? 'admin' : 'humas');
            setIsAccountDisabled(false);
          }
        } else {
          setStaffRole(null);
          setIsAccountDisabled(false);
        }
      },
      () => {
        // Ignore read error when user has no role record yet
      }
    );
    return unsubRole;
  }, [authReady, roleReady, user]);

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
      (isPrimaryAdmin || (staffRole === 'admin' && user.emailVerified))
  );
  const isAuthorizedStaff = Boolean(
    user && !isAccountDisabled && (isAdmin || staffRole === 'humas')
  );
  const needsVerification = Boolean(
    user && !user.emailVerified && !isAuthorizedStaff && !isAccountDisabled
  );

  // Collections state
  const [liveMou, setLiveMou] = useState<MouPartner[]>([]);
  const [liveGallery, setLiveGallery] = useState<ActivityGallery[]>([]);
  const [livePublications, setLivePublications] = useState<PublicationProof[]>([]);
  const [liveInquiries, setLiveInquiries] = useState<PartnershipInquiry[]>([]);
  const [staffAccounts, setStaffAccounts] = useState<StaffAccount[]>([]);
  const [adminCredentials, setAdminCredentials] = useState<Record<string, AdminCredential>>({});
  const [roleInvites, setRoleInvites] = useState<RoleInvite[]>([]);
  const [roleRequests, setRoleRequests] = useState<RoleRequest[]>([]);
  const [dismissedDemoIds, setDismissedDemoIds] = useState<Record<string, boolean>>({});
  const [loadedFlags, setLoadedFlags] = useState({
    mou: false,
    gallery: false,
    pubs: false,
  });

  // Public real-time listeners
  useEffect(() => {
    const qMou = query(collection(db, 'mou_partners'), orderBy('createdAt', 'desc'), limit(50));
    const unsubMou = onSnapshot(
      qMou,
      (snap) => {
        setLiveMou(snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<MouPartner, 'id'>) })));
        setLoadedFlags((prev) => ({ ...prev, mou: true }));
      },
      () => setLoadedFlags((prev) => ({ ...prev, mou: true }))
    );

    const qGal = query(collection(db, 'activity_gallery'), orderBy('eventDate', 'desc'), limit(50));
    const unsubGal = onSnapshot(
      qGal,
      (snap) => {
        setLiveGallery(
          snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<ActivityGallery, 'id'>) }))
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
          snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<PublicationProof, 'id'>) }))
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
  }, []);

  // Staff-only real-time listener for partnership inquiries (Admin + HUMAS)
  useEffect(() => {
    if (!authReady || !roleReady || !isAuthorizedStaff) {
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
          snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<PartnershipInquiry, 'id'>) }))
        );
      },
      (error) => {
        reportListenerError(error, OperationType.LIST, 'partnership_inquiries');
      }
    );
    return unsubInq;
  }, [authReady, roleReady, isAuthorizedStaff, reportListenerError]);

  // Strict Admin-only listeners for Pengaturan Role & Credentials
  useEffect(() => {
    if (!authReady || !roleReady || !isAdmin) {
      setStaffAccounts([]);
      setAdminCredentials({});
      setRoleInvites([]);
      setRoleRequests([]);
      return;
    }

    const unsubStaff = onSnapshot(
      query(collection(db, 'admins'), limit(50)),
      (snap) => {
        setStaffAccounts(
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
        setRoleInvites(snap.docs.map((d) => d.data() as RoleInvite));
      },
      (error) => reportListenerError(error, OperationType.LIST, 'role_invites')
    );

    const unsubRequests = onSnapshot(
      query(collection(db, 'role_requests'), orderBy('createdAt', 'desc'), limit(50)),
      (snap) => {
        setRoleRequests(snap.docs.map((d) => d.data() as RoleRequest));
      },
      (error) => reportListenerError(error, OperationType.LIST, 'role_requests')
    );

    return () => {
      unsubStaff();
      unsubCreds();
      unsubInvites();
      unsubRequests();
    };
  }, [authReady, roleReady, isAdmin, reportListenerError]);

  // Auth actions
  const loginWithEmail = async (email: string, password: string): Promise<boolean> => {
    const cred = await signInWithEmailAndPassword(auth, email.trim().toLowerCase(), password);
    setUser(cred.user);
    return resolveUserRole(cred.user);
  };

  const registerWithEmail = async (name: string, email: string, password: string) => {
    const cleanEmail = email.trim().toLowerCase();
    const cleanName = name.trim().slice(0, 100);
    const cred = await createUserWithEmailAndPassword(auth, cleanEmail, password);
    if (cleanName) {
      await updateProfile(cred.user, { displayName: cleanName }).catch(() => {});
    }
    await sendEmailVerification(cred.user).catch(() => {});
    setUser(cred.user);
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
    setUser(cred.user);
    return resolveUserRole(cred.user);
  };

  const loginWithFacebook = async (): Promise<boolean> => {
    const cred = await signInWithPopup(auth, facebookProvider);
    setUser(cred.user);
    return resolveUserRole(cred.user);
  };

  const resendVerification = async () => {
    if (auth.currentUser && !auth.currentUser.emailVerified) {
      await sendEmailVerification(auth.currentUser);
    }
  };

  const refreshUserStatus = async (): Promise<boolean> => {
    if (!auth.currentUser) return false;
    await auth.currentUser.reload();
    await auth.currentUser.getIdToken(true).catch(() => {});
    setUser(auth.currentUser);
    setUserRevision((prev) => prev + 1);
    return resolveUserRole(auth.currentUser);
  };

  const requestPasswordReset = async (email: string) => {
    await sendPasswordResetEmail(auth, email.trim().toLowerCase());
  };

  const logout = async () => {
    resolveRoleInFlightRef.current = {};
    await signOut(auth);
    setUser(null);
    setStaffRole(null);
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

  // Content Mutations (Authorized Admin or HUMAS)
  const saveMouPartner = async (
    data: Omit<MouPartner, 'id' | 'createdAt' | 'updatedAt' | 'createdBy'>,
    existingId?: string
  ) => {
    if (!auth.currentUser || !isAuthorizedStaff) {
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
      logoUrl: data.logoUrl.slice(0, 500),
      pdfDriveId: data.pdfDriveId.slice(0, 128),
      pdfPreviewUrl: data.pdfPreviewUrl.slice(0, 500),
    };

    try {
      let savedId = existingId;
      if (existingId && !existingId.startsWith('demo-')) {
        await updateDoc(doc(db, 'mou_partners', existingId), {
          ...cleanPayload,
          updatedAt: serverTimestamp(),
        });
      } else {
        const ref = await addDoc(collection(db, 'mou_partners'), {
          ...cleanPayload,
          createdBy: auth.currentUser.uid,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
        savedId = ref.id;
      }
      if (savedId) {
        syncRecordToSpreadsheet('mou_partners', 'upsert', {
          record: { id: savedId, ...cleanPayload },
        }).then(captureSheetMeta);
      }
    } catch (error) {
      handleFirestoreError(
        error,
        existingId ? OperationType.UPDATE : OperationType.CREATE,
        'mou_partners'
      );
    }
  };

  const removeMouPartner = async (partner: MouPartner) => {
    if (!isAuthorizedStaff) throw new Error('Akses ditolak.');
    if (partner.isDemo) {
      setDismissedDemoIds((prev) => ({ ...prev, [partner.id]: true }));
      return;
    }
    try {
      await deleteDoc(doc(db, 'mou_partners', partner.id));
      await Promise.all([
        deleteDriveFile(partner.pdfDriveId),
        deleteDriveFile(partner.logoDriveId),
      ]);
      syncRecordToSpreadsheet('mou_partners', 'delete', { id: partner.id }).then(captureSheetMeta);
    } catch (error) {
      handleFirestoreError(error, OperationType.DELETE, `mou_partners/${partner.id}`);
    }
  };

  const addActivityGallery = async (
    data: Omit<ActivityGallery, 'id' | 'createdAt' | 'updatedAt' | 'createdBy'>
  ) => {
    if (!auth.currentUser || !isAuthorizedStaff) {
      throw new Error('Hanya Admin atau Staf HUMAS aktif yang dapat mengunggah dokumentasi.');
    }
    const cleanPayload = {
      title: data.title.trim().slice(0, 160),
      category: data.category,
      eventDate: data.eventDate,
      location: data.location.trim().slice(0, 120),
      description: data.description.trim().slice(0, 1000),
      images: data.images.slice(0, 10),
    };
    try {
      const ref = await addDoc(collection(db, 'activity_gallery'), {
        ...cleanPayload,
        createdBy: auth.currentUser.uid,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      syncRecordToSpreadsheet('activity_gallery', 'upsert', {
        record: { id: ref.id, ...cleanPayload },
      }).then(captureSheetMeta);
    } catch (error) {
      handleFirestoreError(error, OperationType.CREATE, 'activity_gallery');
    }
  };

  const removeActivityGallery = async (item: ActivityGallery) => {
    if (!isAuthorizedStaff) throw new Error('Akses ditolak.');
    if (item.isDemo) {
      setDismissedDemoIds((prev) => ({ ...prev, [item.id]: true }));
      return;
    }
    try {
      await deleteDoc(doc(db, 'activity_gallery', item.id));
      await Promise.all(item.images.map((img) => deleteDriveFile(img.driveId)));
      syncRecordToSpreadsheet('activity_gallery', 'delete', { id: item.id }).then(captureSheetMeta);
    } catch (error) {
      handleFirestoreError(error, OperationType.DELETE, `activity_gallery/${item.id}`);
    }
  };

  const addPublicationProof = async (
    data: Omit<PublicationProof, 'id' | 'createdAt' | 'updatedAt' | 'createdBy'>
  ) => {
    if (!auth.currentUser || !isAuthorizedStaff) {
      throw new Error('Hanya Admin atau Staf HUMAS aktif yang dapat menambah bukti publikasi.');
    }
    const cleanPayload = {
      title: data.title.trim().slice(0, 180),
      mediaName: data.mediaName.trim().slice(0, 100),
      publishedDate: data.publishedDate,
      articleUrl: data.articleUrl.trim().slice(0, 500),
      screenshotDriveId: data.screenshotDriveId.slice(0, 128),
      screenshotUrl: data.screenshotUrl.slice(0, 500),
    };
    try {
      const ref = await addDoc(collection(db, 'publication_proofs'), {
        ...cleanPayload,
        createdBy: auth.currentUser.uid,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      syncRecordToSpreadsheet('publication_proofs', 'upsert', {
        record: { id: ref.id, ...cleanPayload },
      }).then(captureSheetMeta);
    } catch (error) {
      handleFirestoreError(error, OperationType.CREATE, 'publication_proofs');
    }
  };

  const removePublicationProof = async (item: PublicationProof) => {
    if (!isAuthorizedStaff) throw new Error('Akses ditolak.');
    if (item.isDemo) {
      setDismissedDemoIds((prev) => ({ ...prev, [item.id]: true }));
      return;
    }
    try {
      await deleteDoc(doc(db, 'publication_proofs', item.id));
      await deleteDriveFile(item.screenshotDriveId);
      syncRecordToSpreadsheet('publication_proofs', 'delete', { id: item.id }).then(captureSheetMeta);
    } catch (error) {
      handleFirestoreError(error, OperationType.DELETE, `publication_proofs/${item.id}`);
    }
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
    try {
      const ref = await addDoc(collection(db, 'partnership_inquiries'), {
        ...cleanPayload,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      syncRecordToSpreadsheet('partnership_inquiries', 'upsert', {
        record: { id: ref.id, ...cleanPayload },
      }).then(captureSheetMeta);
    } catch (error) {
      handleFirestoreError(error, OperationType.CREATE, 'partnership_inquiries');
    }
  };

  const updateInquiryStatus = async (id: string, status: InquiryStatus) => {
    if (!isAuthorizedStaff) throw new Error('Akses ditolak.');
    if (id.startsWith('demo-')) return;
    try {
      await updateDoc(doc(db, 'partnership_inquiries', id), {
        status,
        updatedAt: serverTimestamp(),
      });
      const existingInq = liveInquiries.find((q) => q.id === id);
      if (existingInq) {
        syncRecordToSpreadsheet('partnership_inquiries', 'upsert', {
          record: { ...existingInq, status },
        }).then(captureSheetMeta);
      }
    } catch (error) {
      handleFirestoreError(error, OperationType.UPDATE, `partnership_inquiries/${id}`);
    }
  };

  const removeInquiry = async (id: string) => {
    if (!isAuthorizedStaff) throw new Error('Akses ditolak.');
    if (id.startsWith('demo-')) {
      setDismissedDemoIds((prev) => ({ ...prev, [id]: true }));
      return;
    }
    try {
      await deleteDoc(doc(db, 'partnership_inquiries', id));
      syncRecordToSpreadsheet('partnership_inquiries', 'delete', { id }).then(captureSheetMeta);
    } catch (error) {
      handleFirestoreError(error, OperationType.DELETE, `partnership_inquiries/${id}`);
    }
  };

  const buildMergedStaffRows = useCallback(
    (
      accounts: StaffAccount[],
      invites: RoleInvite[],
      requests: RoleRequest[]
    ): SpreadsheetStaffRowPayload[] => {
      const seenEmails = new Set<string>();
      const rows: SpreadsheetStaffRowPayload[] = [];

      accounts.forEach((acc) => {
        const cleanEmail = acc.email.trim().toLowerCase();
        if (cleanEmail) seenEmails.add(cleanEmail);
        rows.push({
          uid: acc.uid,
          name: acc.name,
          email: cleanEmail,
          role: acc.role,
          isActive: acc.isActive,
          statusLabel: acc.isActive ? 'Aktif' : 'Nonaktif',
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
    []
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
    if (!auth.currentUser || !isAdmin) {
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
        // Fallback mulus: simpan sebagai undangan Login Google & sinkronkan ke Spreadsheet
        await inviteStaffByEmail(cleanEmail, cleanName, role);
        return { uid: '', mode: 'invited_google' };
      }
      if (msg.includes('auth/email-already-in-use')) {
        const existingUid =
          staffAccounts.find((s) => s.email.trim().toLowerCase() === cleanEmail)?.uid ||
          roleRequests.find((r) => r.email.trim().toLowerCase() === cleanEmail)?.uid ||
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
      if (roleRequests.some((r) => r.uid === newUid && r.status !== 'Disetujui')) {
        batch.update(doc(db, 'role_requests', newUid), {
          status: 'Disetujui',
          updatedAt: serverTimestamp(),
        });
      }
      if (roleInvites.some((inv) => inv.email.toLowerCase() === cleanEmail)) {
        batch.delete(doc(db, 'role_invites', cleanEmail));
      }
      await batch.commit();

      const nextAccounts: StaffAccount[] = [
        ...staffAccounts.filter((s) => s.uid !== newUid),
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
      const nextInvites = roleInvites.filter((inv) => inv.email.toLowerCase() !== cleanEmail);
      const nextRequests = roleRequests.map((r) =>
        r.uid === newUid ? { ...r, status: 'Disetujui' as const } : r
      );
      syncStaffSheetToSpreadsheet(
        buildMergedStaffRows(nextAccounts, nextInvites, nextRequests)
      ).then(captureSheetMeta);

      return { uid: newUid, mode: 'created_auth' };
    } catch (error) {
      handleFirestoreError(error, OperationType.WRITE, `admins/${newUid}`);
      return { uid: newUid, mode: 'created_auth' };
    }
  };

  const inviteStaffByEmail = async (email: string, name: string, role: StaffRole) => {
    if (!auth.currentUser || !isAdmin) {
      throw new Error('Hanya Admin Sekolah yang berhak mengatur role.');
    }
    const cleanEmail = email.trim().toLowerCase();
    const rawName = name.trim().slice(0, 100);
    const cleanName = rawName.length >= 2 ? rawName : 'Staf Sekolah';
    if (cleanEmail === PRIMARY_ADMIN_EMAIL) {
      throw new Error('Akun Admin Utama sudah memiliki akses admin permanen.');
    }

    // Jika user sudah punya akun aktif / tercatat di admins atau role_requests, langsung aktifkan
    const existingStaff = staffAccounts.find((s) => s.email.trim().toLowerCase() === cleanEmail);
    if (existingStaff) {
      await assignStaffByUid(existingStaff.uid, cleanEmail, cleanName, role);
      return;
    }
    const existingReq = roleRequests.find((r) => r.email.trim().toLowerCase() === cleanEmail);
    if (existingReq) {
      await assignStaffByUid(existingReq.uid, cleanEmail, cleanName, role);
      return;
    }

    const alreadyInvited = roleInvites.some((inv) => inv.email.trim().toLowerCase() === cleanEmail);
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
        ...roleInvites.filter((inv) => inv.email.toLowerCase() !== cleanEmail),
        {
          email: cleanEmail,
          name: cleanName,
          role,
          createdBy: auth.currentUser.uid,
          createdAt: new Date().toISOString(),
        },
      ];
      syncStaffSheetToSpreadsheet(
        buildMergedStaffRows(staffAccounts, nextInvites, roleRequests)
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
    if (!auth.currentUser || !isAdmin) {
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
    const existingAccount = staffAccounts.find((s) => s.uid === cleanUid);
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
      if (roleRequests.some((r) => r.uid === cleanUid && r.status !== 'Disetujui')) {
        batch.update(doc(db, 'role_requests', cleanUid), {
          status: 'Disetujui',
          updatedAt: serverTimestamp(),
        });
      }
      if (roleInvites.some((inv) => inv.email.toLowerCase() === resolvedEmail)) {
        batch.delete(doc(db, 'role_invites', resolvedEmail));
      }
      await batch.commit();

      const nextAccounts: StaffAccount[] = [
        ...staffAccounts.filter((s) => s.uid !== cleanUid),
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
      const nextInvites = roleInvites.filter((inv) => inv.email.toLowerCase() !== resolvedEmail);
      const nextRequests = roleRequests.map((r) =>
        r.uid === cleanUid ? { ...r, status: 'Disetujui' as const } : r
      );
      syncStaffSheetToSpreadsheet(
        buildMergedStaffRows(nextAccounts, nextInvites, nextRequests)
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
    if (!auth.currentUser || !isAdmin) {
      throw new Error('Hanya Admin Sekolah yang berhak menetapkan role.');
    }
    const cleanEmail = params.email.trim().toLowerCase();
    const cleanName = params.name.trim().slice(0, 100);
    const manualUid = params.uid?.trim() || '';
    const cleanPass = params.password?.trim() || '';

    if (cleanEmail === PRIMARY_ADMIN_EMAIL) {
      throw new Error('Akun Admin Utama sudah memiliki akses admin permanen.');
    }

    // 1. Auto-resolve UID dari pengguna terdaftar (staffAccounts atau roleRequests)
    const matchedStaff = staffAccounts.find((s) => s.email.trim().toLowerCase() === cleanEmail);
    const matchedRequest = roleRequests.find((r) => r.email.trim().toLowerCase() === cleanEmail);
    const resolvedUid = manualUid || matchedStaff?.uid || matchedRequest?.uid || '';

    if (resolvedUid) {
      await assignStaffByUid(resolvedUid, cleanEmail, cleanName, params.role, cleanPass);
      return { mode: 'uid_linked', uid: resolvedUid };
    }

    // 2. Jika sandi awal diisi, coba buat akun Firebase Auth sekaligus untuk memperoleh UID otomatis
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

    // 3. Jika belum pernah login, simpan undangan email agar UID otomatis tertaut saat login pertama
    await inviteStaffByEmail(cleanEmail, cleanName, params.role);
    return { mode: 'invited_auto_bind' };
  };

  const updateStaffAccount = async (
    uid: string,
    updates: { name: string; role: StaffRole; isActive: boolean }
  ) => {
    if (!auth.currentUser || !isAdmin) {
      throw new Error('Hanya Admin Sekolah yang berhak mengubah role.');
    }
    if (uid === auth.currentUser.uid) {
      throw new Error('Anda tidak dapat mengubah role atau menonaktifkan akun Anda sendiri.');
    }
    const target = staffAccounts.find((s) => s.uid === uid);
    if (target?.email === PRIMARY_ADMIN_EMAIL) {
      throw new Error('Akun Admin Utama tidak dapat diubah role atau dinonaktifkan.');
    }
    if (target?.role === 'admin' && (updates.role !== 'admin' || !updates.isActive) && !isPrimaryAdmin) {
      throw new Error('Hanya Admin Utama yang dapat menurunkan atau menonaktifkan Admin lain.');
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
      const nextAccounts = staffAccounts.map((s) =>
        s.uid === uid
          ? { ...s, name: cleanName, role: updates.role, isActive: updates.isActive }
          : s
      );
      syncStaffSheetToSpreadsheet(
        buildMergedStaffRows(nextAccounts, roleInvites, roleRequests)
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
    if (!auth.currentUser || !isAdmin) {
      throw new Error('Hanya Admin Sekolah yang berhak menyimpan catatan sandi.');
    }
    if (initialPassword.trim().length < 6) {
      throw new Error('Sandi minimal 6 karakter.');
    }
    try {
      const credRef = doc(db, 'admin_credentials', uid);
      if (adminCredentials[uid]) {
        await updateDoc(credRef, {
          initialPassword: initialPassword.trim().slice(0, 128),
          updatedBy: auth.currentUser.uid,
          updatedAt: serverTimestamp(),
        });
      } else {
        await setDoc(credRef, {
          email: email.trim().toLowerCase(),
          initialPassword: initialPassword.trim().slice(0, 128),
          updatedBy: auth.currentUser.uid,
          updatedAt: serverTimestamp(),
        });
      }
    } catch (error) {
      handleFirestoreError(error, OperationType.WRITE, `admin_credentials/${uid}`);
    }
  };

  const deleteStaffCredential = async (uid: string) => {
    if (!auth.currentUser || !isAdmin) {
      throw new Error('Hanya Admin Sekolah yang berhak menghapus catatan sandi.');
    }
    try {
      await deleteDoc(doc(db, 'admin_credentials', uid));
    } catch (error) {
      handleFirestoreError(error, OperationType.DELETE, `admin_credentials/${uid}`);
    }
  };

  const removeStaffAccount = async (uid: string, email?: string) => {
    if (!auth.currentUser || !isAdmin) {
      throw new Error('Hanya Admin Sekolah yang berhak menghapus user.');
    }
    if (uid === auth.currentUser.uid) {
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
    try {
      const batch = writeBatch(db);
      batch.delete(doc(db, 'admins', uid));
      batch.delete(doc(db, 'admin_credentials', uid));
      batch.delete(doc(db, 'role_requests', uid));
      if (targetEmail) {
        batch.delete(doc(db, 'role_invites', targetEmail));
      }
      await batch.commit();
      const nextAccounts = staffAccounts.filter((s) => s.uid !== uid);
      const nextInvites = roleInvites.filter((inv) => inv.email.toLowerCase() !== targetEmail);
      const nextRequests = roleRequests.filter((r) => r.uid !== uid);
      syncStaffSheetToSpreadsheet(
        buildMergedStaffRows(nextAccounts, nextInvites, nextRequests)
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
    try {
      await updateDoc(doc(db, 'role_invites', cleanEmail), {
        name: cleanName,
        role,
      });
      const nextInvites = roleInvites.map((inv) =>
        inv.email.toLowerCase() === cleanEmail ? { ...inv, name: cleanName, role } : inv
      );
      syncStaffSheetToSpreadsheet(
        buildMergedStaffRows(staffAccounts, nextInvites, roleRequests)
      ).then(captureSheetMeta);
    } catch (error) {
      handleFirestoreError(error, OperationType.UPDATE, `role_invites/${cleanEmail}`);
    }
  };

  const revokeRoleInvite = async (email: string) => {
    if (!isAdmin) throw new Error('Akses ditolak.');
    const cleanEmail = email.trim().toLowerCase();
    try {
      await deleteDoc(doc(db, 'role_invites', cleanEmail));
      const nextInvites = roleInvites.filter((inv) => inv.email.toLowerCase() !== cleanEmail);
      syncStaffSheetToSpreadsheet(
        buildMergedStaffRows(staffAccounts, nextInvites, roleRequests)
      ).then(captureSheetMeta);
    } catch (error) {
      handleFirestoreError(error, OperationType.DELETE, `role_invites/${cleanEmail}`);
    }
  };

  const approveRoleRequest = async (req: RoleRequest, role: StaffRole) => {
    if (!auth.currentUser || !isAdmin) {
      throw new Error('Hanya Admin Sekolah yang dapat menyetujui akses.');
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
      const existingAcc = staffAccounts.find((s) => s.uid === req.uid);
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
        ...staffAccounts.filter((s) => s.uid !== req.uid),
        {
          uid: req.uid,
          ...staffData,
          createdAt: existingAcc?.createdAt || new Date().toISOString(),
        },
      ];
      const nextRequests = roleRequests.map((r) =>
        r.uid === req.uid ? { ...r, status: 'Disetujui' as const } : r
      );
      syncStaffSheetToSpreadsheet(
        buildMergedStaffRows(nextAccounts, roleInvites, nextRequests)
      ).then(captureSheetMeta);
    } catch (error) {
      handleFirestoreError(error, OperationType.WRITE, `approve_role/${req.uid}`);
    }
  };

  const rejectRoleRequest = async (uid: string) => {
    if (!isAdmin) throw new Error('Akses ditolak.');
    try {
      await updateDoc(doc(db, 'role_requests', uid), {
        status: 'Ditolak',
        updatedAt: serverTimestamp(),
      });
      const nextRequests = roleRequests.map((r) =>
        r.uid === uid ? { ...r, status: 'Ditolak' as const } : r
      );
      syncStaffSheetToSpreadsheet(
        buildMergedStaffRows(staffAccounts, roleInvites, nextRequests)
      ).then(captureSheetMeta);
    } catch (error) {
      handleFirestoreError(error, OperationType.UPDATE, `role_requests/${uid}`);
    }
  };

  const deleteRoleRequest = async (uid: string) => {
    if (!isAdmin) throw new Error('Akses ditolak.');
    try {
      await deleteDoc(doc(db, 'role_requests', uid));
      const nextRequests = roleRequests.filter((r) => r.uid !== uid);
      syncStaffSheetToSpreadsheet(
        buildMergedStaffRows(staffAccounts, roleInvites, nextRequests)
      ).then(captureSheetMeta);
    } catch (error) {
      handleFirestoreError(error, OperationType.DELETE, `role_requests/${uid}`);
    }
  };

  const seedSampleDataToFirestore = async (): Promise<number> => {
    if (!auth.currentUser || !isAuthorizedStaff) {
      throw new Error('Silakan login sebagai Admin atau Staf HUMAS aktif terlebih dahulu.');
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

  const usingFallbackMou = loadedFlags.mou && liveMou.length === 0;
  const usingFallbackGallery = loadedFlags.gallery && liveGallery.length === 0;
  const usingFallbackPublications = loadedFlags.pubs && livePublications.length === 0;

  const mouList = useMemo(
    () =>
      liveMou.length > 0
        ? liveMou
        : INITIAL_MOU_PARTNERS.filter((item) => !dismissedDemoIds[item.id]),
    [liveMou, dismissedDemoIds]
  );
  const galleryList = useMemo(
    () =>
      liveGallery.length > 0
        ? liveGallery
        : INITIAL_ACTIVITY_GALLERY.filter((item) => !dismissedDemoIds[item.id]),
    [liveGallery, dismissedDemoIds]
  );
  const publicationList = useMemo(
    () =>
      livePublications.length > 0
        ? livePublications
        : INITIAL_PUBLICATION_PROOFS.filter((item) => !dismissedDemoIds[item.id]),
    [livePublications, dismissedDemoIds]
  );
  const inquiryList = useMemo(
    () =>
      liveInquiries.length > 0
        ? liveInquiries
        : INITIAL_INQUIRIES.filter((item) => !dismissedDemoIds[item.id]),
    [liveInquiries, dismissedDemoIds]
  );

  const loadingData = !loadedFlags.mou || !loadedFlags.gallery || !loadedFlags.pubs;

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
      const result = await syncAllToSpreadsheet({
        mouPartners: mouList,
        activityGallery: galleryList,
        publicationProofs: publicationList,
        partnershipInquiries: inquiryList,
        ...(mergedStaff ? { staffAccounts: mergedStaff } : {}),
      });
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
      const meta = await syncStaffSheetToSpreadsheet(
        buildMergedStaffRows(staffAccounts, roleInvites, roleRequests)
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
    throw listenerError;
  }

  return (
    <HumasContext.Provider
      value={{
        isDark,
        toggleDark,
        user,
        authReady,
        staffRole,
        isPrimaryAdmin,
        isAdmin,
        isAuthorizedStaff,
        isAccountDisabled,
        needsVerification,
        myRoleRequest,
        loginWithEmail,
        registerWithEmail,
        loginWithGoogle,
        loginWithFacebook,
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
        staffAccounts,
        adminCredentials,
        roleInvites,
        roleRequests,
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
