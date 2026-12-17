import React, { useMemo, useState } from 'react';
import {
  Check,
  Copy,
  ExternalLink,
  Eye,
  EyeOff,
  FileSpreadsheet,
  KeyRound,
  Pencil,
  RefreshCw,
  Search,
  Shield,
  ShieldAlert,
  ShieldCheck,
  Trash2,
  UserCheck,
  UserCog,
  UserPlus,
  UserX,
  X,
} from 'lucide-react';
import { useHumas } from '../context/HumasContext';
import { PRIMARY_ADMIN_EMAIL, isGoogleHostedStarterProject } from '../firebase';
import { StaffAccount, StaffRole } from '../types/humas';
import { ConfirmDeleteModal } from './ConfirmDeleteModal';

function getInitials(name: string, email: string): string {
  const source = (name || email || 'US').trim();
  const parts = source.split(/\s+/).filter(Boolean);
  if (parts.length >= 2) {
    return `${parts[0][0]}${parts[1][0]}`.toUpperCase();
  }
  return source.slice(0, 2).toUpperCase();
}

export const RoleManagementPanel: React.FC = () => {
  const {
    user,
    authSource,
    isPrimaryAdmin,
    staffAccounts,
    adminCredentials,
    roleInvites,
    roleRequests,
    createStaffUserByAdmin,
    inviteStaffByEmail,
    assignStaffAuto,
    updateStaffAccount,
    updateStaffCredential,
    deleteStaffCredential,
    requestPasswordReset,
    removeStaffAccount,
    updateRoleInvite,
    revokeRoleInvite,
    approveRoleRequest,
    rejectRoleRequest,
    deleteRoleRequest,
    spreadsheetUrl,
    sheetSyncing,
    syncAllStaffToSpreadsheet,
  } = useHumas();

  const [provisionMode, setProvisionMode] = useState<'password' | 'google'>(
    authSource === 'spreadsheet' || !isGoogleHostedStarterProject ? 'password' : 'google'
  );
  const [nameInput, setNameInput] = useState('');
  const [emailInput, setEmailInput] = useState('');
  const [passwordInput, setPasswordInput] = useState('');
  const [showCreatePass, setShowCreatePass] = useState(true);
  const [uidInput, setUidInput] = useState('');
  const [manualUidMode, setManualUidMode] = useState(false);
  const [roleInput, setRoleInput] = useState<StaffRole>('humas');
  const [saving, setSaving] = useState(false);
  const [feedback, setFeedback] = useState<{ type: 'ok' | 'error'; text: string } | null>(null);
  const [createdShareInfo, setCreatedShareInfo] = useState<{
    name: string;
    email: string;
    role: StaffRole;
    method: 'google' | 'password';
    password?: string;
  } | null>(null);
  const [copiedShare, setCopiedShare] = useState(false);

  // Filter & Search users
  const [searchTerm, setSearchTerm] = useState('');
  const [directoryFilter, setDirectoryFilter] = useState<'all' | 'admin' | 'humas' | 'invites'>('all');

  // Per-row & global password visibility & copy feedback
  const [visiblePasswords, setVisiblePasswords] = useState<Record<string, boolean>>({});
  const [showAllPasswords, setShowAllPasswords] = useState(false);
  const [copiedUid, setCopiedUid] = useState<string | null>(null);

  // Dedicated "Lihat Sandi" Modal state
  const [inspectingAccount, setInspectingAccount] = useState<StaffAccount | null>(null);
  const [inspectPassVisible, setInspectPassVisible] = useState(true);
  const [inspectNewPassword, setInspectNewPassword] = useState('');
  const [inspectMsg, setInspectMsg] = useState<{ type: 'ok' | 'error'; text: string } | null>(null);
  const [inspectSaving, setInspectSaving] = useState(false);

  // Edit User & Role Modal
  const [editingAccount, setEditingAccount] = useState<StaffAccount | null>(null);
  const [editName, setEditName] = useState('');
  const [editRole, setEditRole] = useState<StaffRole>('humas');
  const [editActive, setEditActive] = useState(true);
  const [editPassword, setEditPassword] = useState('');
  const [editSaving, setEditSaving] = useState(false);
  const [editMsg, setEditMsg] = useState('');

  // Confirm Delete Dialog
  const [deleteTarget, setDeleteTarget] = useState<{
    type: 'staff' | 'invite' | 'reject' | 'delete_request';
    id: string;
    email?: string;
    label: string;
    description: string;
  } | null>(null);
  const [deleting, setDeleting] = useState(false);
  const [deleteError, setDeleteError] = useState('');

  const pendingRequests = roleRequests.filter((r) => r.status === 'Menunggu');
  const processedRequests = roleRequests.filter((r) => r.status !== 'Menunggu');

  const activeCount = useMemo(
    () => staffAccounts.filter((acc) => acc.isActive).length,
    [staffAccounts]
  );

  const filteredAccounts = useMemo(() => {
    if (directoryFilter === 'invites') return [];
    const q = searchTerm.trim().toLowerCase();
    return staffAccounts.filter((acc) => {
      if (directoryFilter === 'admin' && acc.role !== 'admin') return false;
      if (directoryFilter === 'humas' && acc.role !== 'humas') return false;
      if (!q) return true;
      return (
        (acc.name || '').toLowerCase().includes(q) ||
        (acc.email || '').toLowerCase().includes(q) ||
        (acc.uid || '').toLowerCase().includes(q)
      );
    });
  }, [staffAccounts, searchTerm, directoryFilter]);

  const filteredInvites = useMemo(() => {
    if (directoryFilter === 'admin' || directoryFilter === 'humas') return [];
    const q = searchTerm.trim().toLowerCase();
    return roleInvites.filter((inv) => {
      if (!q) return true;
      return (inv.name || '').toLowerCase().includes(q) || (inv.email || '').toLowerCase().includes(q);
    });
  }, [roleInvites, searchTerm, directoryFilter]);

  const toggleShowAllPasswords = () => {
    const next = !showAllPasswords;
    setShowAllPasswords(next);
    const updated: Record<string, boolean> = {};
    staffAccounts.forEach((acc) => {
      updated[acc.uid] = next;
    });
    setVisiblePasswords(updated);
  };

  const generateRandomPassword = () => {
    const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnpqrstuvwxyz23456789!@#';
    let pass = 'Humas';
    for (let i = 0; i < 6; i++) {
      pass += chars[Math.floor(Math.random() * chars.length)];
    }
    setPasswordInput(pass);
    setShowCreatePass(true);
  };

  const knownUidDirectory = useMemo(() => {
    const byEmail = new Map<
      string,
      { uid: string; email: string; name: string; source: 'aktif' | 'permintaan' }
    >();
    staffAccounts.forEach((acc) => {
      const cleanEmail = (acc.email || '').trim().toLowerCase();
      if (cleanEmail && cleanEmail !== PRIMARY_ADMIN_EMAIL) {
        byEmail.set(cleanEmail, {
          uid: acc.uid,
          email: cleanEmail,
          name: acc.name || cleanEmail,
          source: 'aktif',
        });
      }
    });
    roleRequests.forEach((req) => {
      const cleanEmail = (req.email || '').trim().toLowerCase();
      if (cleanEmail && cleanEmail !== PRIMARY_ADMIN_EMAIL && !byEmail.has(cleanEmail)) {
        byEmail.set(cleanEmail, {
          uid: req.uid,
          email: cleanEmail,
          name: req.name || cleanEmail,
          source: 'permintaan',
        });
      }
    });
    return Array.from(byEmail.values());
  }, [staffAccounts, roleRequests]);

  const autoMatchedEntry = useMemo(() => {
    const cleanEmail = emailInput.trim().toLowerCase();
    if (!cleanEmail) return null;
    return knownUidDirectory.find((item) => item.email === cleanEmail) || null;
  }, [emailInput, knownUidDirectory]);

  const handleEmailChange = (val: string) => {
    setEmailInput(val);
    const clean = val.trim().toLowerCase();
    const match = knownUidDirectory.find((item) => item.email === clean);
    if (match && !nameInput.trim()) {
      setNameInput(match.name);
    }
  };

  const handleQuickPickKnownUser = (selectedEmail: string) => {
    const match = knownUidDirectory.find((item) => item.email === selectedEmail);
    if (!match) return;
    setEmailInput(match.email);
    setNameInput(match.name);
    setUidInput(match.uid);
  };

  const [staffSyncFeedback, setStaffSyncFeedback] = useState<string>('');

  const handleSyncStaffNow = async () => {
    setStaffSyncFeedback('');
    const ok = await syncAllStaffToSpreadsheet();
    setStaffSyncFeedback(
      ok
        ? 'Seluruh daftar user (aktif, undangan, & permintaan) berhasil disinkronkan ke sheet 05_Daftar_Staf_Role.'
        : 'Gagal menyinkronkan ke Spreadsheet. Pastikan Code.gs terbaru sudah di-deploy di Pengaturan & Integrasi.'
    );
  };

  const handleAssignSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setFeedback(null);
    setCreatedShareInfo(null);
    setSaving(true);
    try {
      const roleLabel = roleInput === 'admin' ? 'Admin Sekolah' : 'Staf HUMAS';
      const cleanEmail = emailInput.trim().toLowerCase();
      const cleanName = nameInput.trim();

      if (manualUidMode && uidInput.trim()) {
        const result = await assignStaffAuto({
          email: cleanEmail,
          name: cleanName,
          role: roleInput,
          uid: uidInput.trim(),
          password: passwordInput,
        });
        setFeedback({
          type: 'ok',
          text: `Akun ${cleanName} (${cleanEmail}) berhasil ditautkan sebagai ${roleLabel} (UID: ${result.uid || uidInput.trim()}).`,
        });
        setCreatedShareInfo({
          name: cleanName,
          email: cleanEmail,
          role: roleInput,
          method: passwordInput.trim().length >= 6 ? 'password' : 'google',
          password: passwordInput.trim().length >= 6 ? passwordInput.trim() : undefined,
        });
      } else if (provisionMode === 'password') {
        const res = await createStaffUserByAdmin(
          cleanName,
          cleanEmail,
          passwordInput,
          roleInput
        );
        if (res.mode === 'created_auth') {
          setFeedback({
            type: 'ok',
            text: `Akun ${cleanName} (${cleanEmail}) berhasil dibuat dengan role ${roleLabel} dan langsung siap dipakai login dengan Email & Sandi.`,
          });
          setCreatedShareInfo({
            name: cleanName,
            email: cleanEmail,
            role: roleInput,
            method: 'password',
            password: passwordInput.trim(),
          });
        } else if (res.mode === 'linked_existing') {
          setFeedback({
            type: 'ok',
            text: `Akun ${cleanName} (${cleanEmail}) sudah terdaftar sebelumnya dan langsung diaktifkan sebagai ${roleLabel}.`,
          });
          setCreatedShareInfo({
            name: cleanName,
            email: cleanEmail,
            role: roleInput,
            method: 'password',
            password: passwordInput.trim(),
          });
        } else {
          setFeedback({
            type: 'ok',
            text: `Role ${roleLabel} untuk ${cleanName} (${cleanEmail}) tersimpan! Karena Email/Password belum diaktifkan di Firebase Console, user dapat langsung masuk via tombol "Lanjutkan Google".`,
          });
          setCreatedShareInfo({
            name: cleanName,
            email: cleanEmail,
            role: roleInput,
            method: 'google',
          });
        }
      } else {
        await inviteStaffByEmail(cleanEmail, cleanName, roleInput);
        setFeedback({
          type: 'ok',
          text: `User ${cleanName} (${cleanEmail}) berhasil diberi akses ${roleLabel}. Begitu user masuk dengan Google atau Facebook memakai email ini, role langsung aktif otomatis.`,
        });
        setCreatedShareInfo({
          name: cleanName,
          email: cleanEmail,
          role: roleInput,
          method: 'google',
        });
      }
      setNameInput('');
      setEmailInput('');
      setPasswordInput('');
      setUidInput('');
      setManualUidMode(false);
    } catch (err) {
      setFeedback({
        type: 'error',
        text: err instanceof Error ? err.message : 'Gagal menyimpan pengaturan pengguna.',
      });
    } finally {
      setSaving(false);
    }
  };

  const handleCopyShareInfo = async (info: {
    name: string;
    email: string;
    role: StaffRole;
    method: 'google' | 'password';
    password?: string;
  }) => {
    const portalUrl = typeof window !== 'undefined' ? window.location.origin : '';
    const roleLabel = info.role === 'admin' ? 'Admin Sekolah' : 'Staf HUMAS';
    const lines = [
      `Akses Portal HumasLoka`,
      `Nama: ${info.name}`,
      `Email: ${info.email}`,
      `Role: ${roleLabel}`,
      info.method === 'password' && info.password
        ? `Metode Masuk: Email & Kata Sandi\nKata Sandi: ${info.password}`
        : `Metode Masuk: Klik "Login Admin / Staf" → "Lanjutkan Google" atau "Lanjutkan Facebook" memakai email di atas`,
      portalUrl ? `Link Portal: ${portalUrl}` : '',
    ].filter(Boolean);
    try {
      await navigator.clipboard.writeText(lines.join('\n'));
      setCopiedShare(true);
      setTimeout(() => setCopiedShare(false), 2000);
    } catch {
      // Ignore clipboard permission errors
    }
  };

  const handleSafeAction = async (task: () => Promise<void>, successText?: string) => {
    setFeedback(null);
    try {
      await task();
      if (successText) {
        setFeedback({ type: 'ok', text: successText });
      }
    } catch (err) {
      setFeedback({
        type: 'error',
        text: err instanceof Error ? err.message : 'Gagal memperbarui pengaturan pengguna.',
      });
    }
  };

  const openInspectPasswordModal = (acc: StaffAccount) => {
    setInspectingAccount(acc);
    setInspectPassVisible(true);
    setInspectNewPassword(adminCredentials[acc.uid]?.initialPassword || '');
    setInspectMsg(null);
  };

  const handleSaveInspectPassword = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!inspectingAccount) return;
    setInspectSaving(true);
    setInspectMsg(null);
    try {
      await updateStaffCredential(
        inspectingAccount.uid,
        inspectingAccount.email,
        inspectNewPassword.trim()
      );
      setInspectMsg({
        type: 'ok',
        text:
          authSource === 'spreadsheet'
            ? 'Kata sandi baru berhasil diperbarui (terenkripsi) di Spreadsheet dan siap dipakai login.'
            : 'Catatan sandi awal berhasil diperbarui dan hanya dapat dilihat oleh Admin.',
      });
    } catch (err) {
      setInspectMsg({
        type: 'error',
        text: err instanceof Error ? err.message : 'Gagal menyimpan catatan sandi.',
      });
    } finally {
      setInspectSaving(false);
    }
  };

  const handleClearInspectPassword = async () => {
    if (!inspectingAccount) return;
    setInspectSaving(true);
    setInspectMsg(null);
    try {
      await deleteStaffCredential(inspectingAccount.uid);
      setInspectNewPassword('');
      setInspectMsg({
        type: 'ok',
        text: 'Catatan sandi awal telah dihapus dari arsip Admin.',
      });
    } catch (err) {
      setInspectMsg({
        type: 'error',
        text: err instanceof Error ? err.message : 'Gagal menghapus catatan sandi.',
      });
    } finally {
      setInspectSaving(false);
    }
  };

  const openEditModal = (acc: StaffAccount) => {
    setEditingAccount(acc);
    setEditName(acc.name);
    setEditRole(acc.role);
    setEditActive(acc.isActive);
    setEditPassword(adminCredentials[acc.uid]?.initialPassword || '');
    setEditMsg('');
  };

  const handleSaveEdit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingAccount) return;
    setEditSaving(true);
    setEditMsg('');
    try {
      await updateStaffAccount(editingAccount.uid, {
        name: editName,
        role: editRole,
        isActive: editActive,
      });
      if (editPassword.trim().length >= 6) {
        await updateStaffCredential(
          editingAccount.uid,
          editingAccount.email,
          editPassword.trim()
        );
      }
      setEditingAccount(null);
    } catch (err) {
      setEditMsg(err instanceof Error ? err.message : 'Gagal memperbarui data pengguna.');
    } finally {
      setEditSaving(false);
    }
  };

  const handleSendResetForUser = async (email: string, inInspectModal = false) => {
    if (inInspectModal) {
      setInspectMsg(null);
    } else {
      setEditMsg('');
    }
    try {
      await requestPasswordReset(email);
      if (inInspectModal) {
        setInspectMsg({
          type: 'ok',
          text: `Tautan atur ulang kata sandi resmi telah dikirim ke ${email}.`,
        });
      } else {
        setEditMsg(`Tautan atur ulang sandi resmi telah dikirim ke ${email}.`);
      }
    } catch (err) {
      const text = err instanceof Error ? err.message : 'Gagal mengirim email reset sandi.';
      if (inInspectModal) {
        setInspectMsg({ type: 'error', text });
      } else {
        setEditMsg(text);
      }
    }
  };

  const handleCopyCredentials = async (acc: StaffAccount, pass?: string) => {
    const portalUrl = typeof window !== 'undefined' ? window.location.origin : '';
    const text = pass
      ? `Portal HumasLoka\nNama: ${acc.name}\nEmail: ${acc.email}\nRole: ${
          acc.role === 'admin' ? 'Admin Sekolah' : 'Staf HUMAS'
        }\nKata Sandi: ${pass}${portalUrl ? `\nLink: ${portalUrl}` : ''}`
      : `Portal HumasLoka\nNama: ${acc.name}\nEmail: ${acc.email}\nRole: ${
          acc.role === 'admin' ? 'Admin Sekolah' : 'Staf HUMAS'
        }\nMetode Masuk: Lanjutkan Google / Facebook${portalUrl ? `\nLink: ${portalUrl}` : ''}`;
    try {
      await navigator.clipboard.writeText(text);
      setCopiedUid(acc.uid);
      setTimeout(() => setCopiedUid(null), 2000);
    } catch {
      // Ignore clipboard permission errors
    }
  };

  const executeConfirmDelete = async () => {
    if (!deleteTarget) return;
    setDeleting(true);
    setDeleteError('');
    try {
      if (deleteTarget.type === 'staff') {
        await removeStaffAccount(deleteTarget.id, deleteTarget.email);
      } else if (deleteTarget.type === 'invite') {
        await revokeRoleInvite(deleteTarget.id);
      } else if (deleteTarget.type === 'reject') {
        await rejectRoleRequest(deleteTarget.id);
      } else {
        await deleteRoleRequest(deleteTarget.id);
      }
      setDeleteTarget(null);
    } catch (err) {
      setDeleteError(err instanceof Error ? err.message : 'Gagal menghapus data.');
    } finally {
      setDeleting(false);
    }
  };

  return (
    <div className="space-y-8">
      {/* 1. Ringkasan Tim & Statistik Singkat */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 flex items-center justify-between gap-4">
          <div>
            <p className="text-xs font-semibold text-slate-500 dark:text-slate-400">
              Pengguna Aktif
            </p>
            <p className="font-display text-2xl font-bold text-[#0F172A] dark:text-white tabular-nums mt-1">
              {activeCount}
            </p>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              Dari {staffAccounts.length} akun terdaftar
            </p>
          </div>
          <div className="w-10 h-10 rounded-xl bg-sky-50 dark:bg-sky-950/50 text-[#0284C7] dark:text-sky-400 flex items-center justify-center shrink-0">
            <ShieldCheck className="w-5 h-5" />
          </div>
        </div>

        <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 flex items-center justify-between gap-4">
          <div>
            <p className="text-xs font-semibold text-slate-500 dark:text-slate-400">
              Undangan Menunggu Login
            </p>
            <p className="font-display text-2xl font-bold text-[#0F172A] dark:text-white tabular-nums mt-1">
              {roleInvites.length}
            </p>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              Aktif otomatis saat login pertama
            </p>
          </div>
          <div className="w-10 h-10 rounded-xl bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 flex items-center justify-center shrink-0">
            <UserPlus className="w-5 h-5" />
          </div>
        </div>

        <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 flex items-center justify-between gap-4">
          <div>
            <p className="text-xs font-semibold text-slate-500 dark:text-slate-400">
              Permintaan Akun Baru
            </p>
            <p className="font-display text-2xl font-bold text-[#0F172A] dark:text-white tabular-nums mt-1">
              {pendingRequests.length}
            </p>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              {isPrimaryAdmin ? 'Mode Admin Utama' : 'Mode Admin Sekolah'}
            </p>
          </div>
          <div className="w-10 h-10 rounded-xl bg-emerald-50 dark:bg-emerald-950/40 text-emerald-600 dark:text-emerald-400 flex items-center justify-center shrink-0">
            <UserCheck className="w-5 h-5" />
          </div>
        </div>
      </div>

      {/* 2. Permintaan Akses Masuk (Jika Ada Pendaftar Baru) */}
      {pendingRequests.length > 0 && (
        <div className="rounded-2xl border border-sky-200 dark:border-sky-900/50 bg-sky-50/40 dark:bg-sky-950/20 p-6">
          <div className="flex items-center justify-between gap-4 mb-4">
            <div>
              <h3 className="font-display text-lg font-bold text-[#0F172A] dark:text-white">
                Persetujuan Akun Baru
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                Pengguna yang baru mendaftar melalui halaman login dan menunggu ditetapkan rolenya.
              </p>
            </div>
            <span className="font-mono tabular-nums text-xs font-semibold text-[#0284C7] dark:text-sky-400">
              {pendingRequests.length} menunggu
            </span>
          </div>

          <div className="divide-y divide-slate-200 dark:divide-slate-800 border-t border-slate-200 dark:border-slate-800">
            {pendingRequests.map((req) => {
              const askedAdmin = (req.requestedNote || '').toLowerCase().includes('admin');
              return (
                <div
                  key={req.uid}
                  className="py-4 flex flex-col lg:flex-row lg:items-center justify-between gap-4"
                >
                  <div className="flex items-start gap-3 min-w-0">
                    <div className="w-10 h-10 rounded-full bg-[#0F172A] dark:bg-[#0284C7] text-white font-display font-bold text-xs flex items-center justify-center shrink-0">
                      {getInitials(req.name, req.email)}
                    </div>
                    <div className="min-w-0">
                      <p className="font-semibold text-sm text-[#0F172A] dark:text-white">
                        {req.name}
                      </p>
                      <p className="text-xs font-mono text-slate-500 dark:text-slate-400 truncate">
                        {req.email}
                      </p>
                      <p className="text-xs text-slate-600 dark:text-slate-300 mt-1">
                        {req.requestedNote}
                      </p>
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-2 shrink-0">
                    <button
                      type="button"
                      onClick={() =>
                        handleSafeAction(
                          () => approveRoleRequest(req, 'humas'),
                          `${req.name} resmi disetujui sebagai Staf HUMAS.`
                        )
                      }
                      className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-semibold cursor-pointer ${
                        !askedAdmin
                          ? 'bg-[#0284C7] hover:bg-[#0369A1] text-white'
                          : 'border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-[#0F172A] dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800'
                      }`}
                    >
                      <Check className="w-3.5 h-3.5" />
                      <span>Terima sebagai HUMAS</span>
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        handleSafeAction(
                          () => approveRoleRequest(req, 'admin'),
                          `${req.name} resmi disetujui sebagai Admin Sekolah.`
                        )
                      }
                      className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-semibold cursor-pointer ${
                        askedAdmin
                          ? 'bg-[#0284C7] hover:bg-[#0369A1] text-white'
                          : 'border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-[#0F172A] dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800'
                      }`}
                    >
                      <Shield className="w-3.5 h-3.5" />
                      <span>Terima sebagai Admin</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setDeleteError('');
                        setDeleteTarget({
                          type: 'reject',
                          id: req.uid,
                          label: req.name,
                          description: `Permintaan akses dari ${req.email} akan ditolak.`,
                        });
                      }}
                      className="inline-flex items-center gap-1 px-3 py-2 rounded-xl text-xs font-semibold text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/30 cursor-pointer"
                    >
                      <X className="w-3.5 h-3.5" />
                      <span>Tolak</span>
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* 3. Buat Akun Pengguna & Tetapkan Role (Modern Admin Provisioning) */}
      <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 sm:p-7">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4 pb-5 border-b border-slate-100 dark:border-slate-800">
          <div>
            <h3 className="font-display text-lg font-bold text-[#0F172A] dark:text-white">
              Buat Akun Pengguna &amp; Tetapkan Role
            </h3>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              Daftarkan anggota tim baru beserta rolenya agar dapat langsung masuk seperti akun email modern atau login Google/Facebook.
            </p>
          </div>

          {authSource !== 'spreadsheet' && (
            <div className="flex items-center gap-1 p-1 bg-slate-100 dark:bg-slate-800 rounded-xl w-fit">
              <button
                type="button"
                onClick={() => {
                  setProvisionMode('password');
                  setFeedback(null);
                }}
                className={`px-3.5 py-1.5 rounded-lg text-xs font-semibold cursor-pointer transition-colors whitespace-nowrap ${
                  provisionMode === 'password'
                    ? 'bg-white dark:bg-slate-900 text-[#0F172A] dark:text-white shadow-xs'
                    : 'text-slate-600 dark:text-slate-300'
                }`}
              >
                Akun Email &amp; Sandi
              </button>
              <button
                type="button"
                onClick={() => {
                  setProvisionMode('google');
                  setFeedback(null);
                }}
                className={`px-3.5 py-1.5 rounded-lg text-xs font-semibold cursor-pointer transition-colors whitespace-nowrap ${
                  provisionMode === 'google'
                    ? 'bg-white dark:bg-slate-900 text-[#0F172A] dark:text-white shadow-xs'
                    : 'text-slate-600 dark:text-slate-300'
                }`}
              >
                Undangan Google / Facebook
              </button>
            </div>
          )}
        </div>

        <form onSubmit={handleAssignSubmit} className="space-y-6 pt-5">
          {/* Identitas & Kredensial */}
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
            <div>
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
                Nama Lengkap Pengguna
              </label>
              <input
                type="text"
                required
                minLength={2}
                maxLength={100}
                value={nameInput}
                onChange={(e) => setNameInput(e.target.value)}
                placeholder="Contoh: Siti Rahma, S.Pd"
                className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm focus:outline-none focus:border-[#0284C7]"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
                Alamat Email
              </label>
              <input
                type="email"
                required
                maxLength={150}
                value={emailInput}
                onChange={(e) => handleEmailChange(e.target.value)}
                placeholder="nama@sekolah.sch.id"
                className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm focus:outline-none focus:border-[#0284C7]"
              />
              {autoMatchedEntry && (
                <p className="mt-1 text-[11px] font-medium text-[#0284C7] dark:text-sky-400">
                  Email sudah tercatat ({autoMatchedEntry.source}) — role langsung diperbarui &amp; diaktifkan.
                </p>
              )}
            </div>

            {provisionMode === 'password' && (
              <div>
                <div className="flex items-center justify-between mb-1.5">
                  <label className="text-xs font-semibold text-slate-700 dark:text-slate-300">
                    Kata Sandi Awal
                  </label>
                  <button
                    type="button"
                    onClick={generateRandomPassword}
                    className="inline-flex items-center gap-1 text-[11px] font-semibold text-[#0284C7] hover:underline cursor-pointer"
                  >
                    <RefreshCw className="w-3 h-3" />
                    <span>Acak Sandi</span>
                  </button>
                </div>
                <div className="relative">
                  <input
                    type={showCreatePass ? 'text' : 'password'}
                    required={!manualUidMode}
                    minLength={6}
                    maxLength={128}
                    value={passwordInput}
                    onChange={(e) => setPasswordInput(e.target.value)}
                    placeholder="Minimal 6 karakter"
                    className="w-full pl-3.5 pr-10 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm font-mono focus:outline-none focus:border-[#0284C7]"
                  />
                  <button
                    type="button"
                    onClick={() => setShowCreatePass((p) => !p)}
                    aria-label="Lihat atau sembunyikan kata sandi"
                    className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 cursor-pointer"
                  >
                    {showCreatePass ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                  </button>
                </div>
              </div>
            )}
          </div>

          {/* Pemilihan Role Visual */}
          <div>
            <p className="text-xs font-semibold text-slate-700 dark:text-slate-300 mb-2">
              Pilih Role &amp; Hak Akses
            </p>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              <button
                type="button"
                onClick={() => setRoleInput('humas')}
                className={`p-4 rounded-xl border text-left transition-colors cursor-pointer ${
                  roleInput === 'humas'
                    ? 'border-[#0284C7] bg-sky-50/70 dark:bg-sky-950/30'
                    : 'border-slate-200 dark:border-slate-800 bg-slate-50/40 dark:bg-slate-950 hover:border-slate-300 dark:hover:border-slate-700'
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2 font-display font-bold text-sm text-[#0F172A] dark:text-white">
                    <UserCheck className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
                    <span>Staf HUMAS Sekolah</span>
                  </div>
                  {roleInput === 'humas' && <Check className="w-4 h-4 text-[#0284C7]" />}
                </div>
                <p className="mt-1.5 text-xs text-slate-600 dark:text-slate-400 leading-relaxed">
                  Kelola repositori MoU, unggah galeri dokumentasi, bukti publikasi media, dan tindak lanjuti pengajuan mitra.
                </p>
              </button>

              <button
                type="button"
                onClick={() => setRoleInput('admin')}
                className={`p-4 rounded-xl border text-left transition-colors cursor-pointer ${
                  roleInput === 'admin'
                    ? 'border-[#0284C7] bg-sky-50/70 dark:bg-sky-950/30'
                    : 'border-slate-200 dark:border-slate-800 bg-slate-50/40 dark:bg-slate-950 hover:border-slate-300 dark:hover:border-slate-700'
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2 font-display font-bold text-sm text-[#0F172A] dark:text-white">
                    <Shield className="w-4 h-4 text-[#0284C7]" />
                    <span>Admin Sekolah</span>
                  </div>
                  {roleInput === 'admin' && <Check className="w-4 h-4 text-[#0284C7]" />}
                </div>
                <p className="mt-1.5 text-xs text-slate-600 dark:text-slate-400 leading-relaxed">
                  Akses penuh termasuk buat &amp; hapus user, atur role, lihat/ubah catatan sandi awal, serta integrasi Drive.
                </p>
              </button>
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
            <button
              type="button"
              onClick={() => {
                setManualUidMode((prev) => !prev);
                setUidInput('');
              }}
              className="text-xs font-medium text-slate-500 dark:text-slate-400 hover:text-[#0284C7] cursor-pointer"
            >
              {manualUidMode ? 'Tutup opsi tautkan UID manual' : 'Opsi lanjutan: Tautkan UID akun manual'}
            </button>

            <button
              type="submit"
              disabled={saving}
              className="inline-flex items-center justify-center gap-2 px-5 py-2.5 rounded-xl bg-[#0F172A] dark:bg-[#0284C7] text-white text-xs font-semibold hover:opacity-90 disabled:opacity-60 cursor-pointer"
            >
              <UserPlus className="w-4 h-4" />
              <span>
                {saving
                  ? 'Menyimpan...'
                  : provisionMode === 'password'
                    ? 'Buat Akun & Aktifkan Role'
                    : 'Simpan Undangan Role'}
              </span>
            </button>
          </div>

          {manualUidMode && (
            <div className="p-4 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 space-y-3">
              <div className="flex flex-col sm:flex-row sm:items-center gap-3">
                <label className="text-xs font-semibold text-slate-700 dark:text-slate-300 shrink-0">
                  UID Akun:
                </label>
                <input
                  type="text"
                  required={manualUidMode}
                  maxLength={128}
                  value={uidInput}
                  onChange={(e) => setUidInput(e.target.value)}
                  placeholder="Tempel UID akun pengguna"
                  className="flex-1 px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-mono"
                />
              </div>
              {knownUidDirectory.length > 0 && (
                <select
                  value={autoMatchedEntry?.email || ''}
                  onChange={(e) => handleQuickPickKnownUser(e.target.value)}
                  className="w-full sm:w-auto px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs"
                >
                  <option value="">Atau pilih cepat dari akun yang pernah login...</option>
                  {knownUidDirectory.map((item) => (
                    <option key={item.uid} value={item.email}>
                      {item.name} ({item.email})
                    </option>
                  ))}
                </select>
              )}
            </div>
          )}
        </form>

        {feedback && (
          <div
            className={`mt-5 rounded-xl border p-4 text-xs ${
              feedback.type === 'error'
                ? 'border-rose-200 dark:border-rose-900/50 bg-rose-50 dark:bg-rose-950/30 text-rose-700 dark:text-rose-300 font-medium'
                : 'border-emerald-200 dark:border-emerald-900/50 bg-emerald-50 dark:bg-emerald-950/30 text-emerald-800 dark:text-emerald-200 space-y-3'
            }`}
          >
            <p className="font-medium leading-relaxed">{feedback.text}</p>
            {feedback.type === 'ok' && createdShareInfo && (
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pt-3 border-t border-emerald-200/70 dark:border-emerald-800/60">
                <div className="text-[11px] space-y-0.5">
                  <p className="font-bold">
                    Kartu Akses: {createdShareInfo.name} ·{' '}
                    {createdShareInfo.role === 'admin' ? 'Admin Sekolah' : 'Staf HUMAS'}
                  </p>
                  <p className="font-mono">
                    {createdShareInfo.email}
                    {createdShareInfo.password ? ` · Sandi: ${createdShareInfo.password}` : ''}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => handleCopyShareInfo(createdShareInfo)}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-emerald-700 hover:bg-emerald-800 text-white text-xs font-semibold cursor-pointer shrink-0"
                >
                  {copiedShare ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                  <span>{copiedShare ? 'Info Login Tersalin!' : 'Salin Kartu Info Login'}</span>
                </button>
              </div>
            )}
          </div>
        )}
      </div>

      {/* 4. Direktori Pengguna, Undangan & Menu Lihat Sandi */}
      <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-hidden">
        <div className="px-6 py-4 border-b border-slate-200 dark:border-slate-800 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div className="flex items-center gap-2.5">
            <UserCog className="w-5 h-5 text-[#0284C7] shrink-0" />
            <div>
              <h3 className="font-display text-base font-bold text-[#0F172A] dark:text-white">
                Direktori Pengguna &amp; Pengaturan Role
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Ubah role, aktif/nonaktifkan akses, lihat sandi awal, atau hapus pengguna dalam satu tempat.
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              disabled={sheetSyncing}
              onClick={handleSyncStaffNow}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-emerald-300 dark:border-emerald-800 bg-emerald-50/70 dark:bg-emerald-950/30 text-xs font-semibold text-emerald-700 dark:text-emerald-300 hover:opacity-90 disabled:opacity-60 cursor-pointer"
            >
              <FileSpreadsheet className="w-3.5 h-3.5" />
              <span>{sheetSyncing ? 'Menyinkronkan...' : 'Rekap ke Spreadsheet'}</span>
            </button>
            {spreadsheetUrl && (
              <a
                href={spreadsheetUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-semibold text-[#0F172A] dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800"
              >
                <span>Buka Sheet</span>
                <ExternalLink className="w-3.5 h-3.5" />
              </a>
            )}
            {authSource !== 'spreadsheet' && (
              <button
                type="button"
                onClick={toggleShowAllPasswords}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs font-semibold text-[#0F172A] dark:text-white hover:bg-slate-100 dark:hover:bg-slate-700 cursor-pointer"
              >
                {showAllPasswords ? (
                  <EyeOff className="w-3.5 h-3.5 text-[#0284C7]" />
                ) : (
                  <Eye className="w-3.5 h-3.5 text-[#0284C7]" />
                )}
                <span>{showAllPasswords ? 'Tutup Semua Sandi' : 'Lihat Semua Sandi'}</span>
              </button>
            )}
          </div>
        </div>

        {staffSyncFeedback && (
          <div className="px-6 py-2.5 border-b border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 text-xs font-medium text-[#0284C7] dark:text-sky-400">
            {staffSyncFeedback}
          </div>
        )}

        {/* Filter Segmented Tabs + Search */}
        <div className="px-6 py-3 border-b border-slate-100 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/40 flex flex-col lg:flex-row lg:items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-1 p-1 bg-slate-200/70 dark:bg-slate-800 rounded-xl w-fit">
            {[
              { id: 'all', label: `Semua (${staffAccounts.length + roleInvites.length})` },
              { id: 'admin', label: 'Admin Sekolah' },
              { id: 'humas', label: 'Staf HUMAS' },
              { id: 'invites', label: `Undangan (${roleInvites.length})` },
            ].map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() =>
                  setDirectoryFilter(tab.id as 'all' | 'admin' | 'humas' | 'invites')
                }
                className={`px-3 py-1.5 rounded-lg text-xs font-semibold cursor-pointer transition-colors whitespace-nowrap ${
                  directoryFilter === tab.id
                    ? 'bg-white dark:bg-slate-900 text-[#0F172A] dark:text-white shadow-xs'
                    : 'text-slate-600 dark:text-slate-300 hover:text-[#0F172A] dark:hover:text-white'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>

          <div className="relative w-full lg:w-72">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="search"
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              placeholder="Cari nama atau email..."
              className="w-full pl-9 pr-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs text-[#0F172A] dark:text-white"
            />
          </div>
        </div>

        {/* Active & Registered Users Table */}
        {directoryFilter !== 'invites' && (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="border-b border-slate-200 dark:border-slate-800 text-xs text-slate-500 dark:text-slate-400">
                <tr>
                  <th className="px-5 py-3.5 font-semibold">Pengguna</th>
                  <th className="px-5 py-3.5 font-semibold">Sandi Awal</th>
                  <th className="px-5 py-3.5 font-semibold">Role</th>
                  <th className="px-5 py-3.5 font-semibold">Status</th>
                  <th className="px-5 py-3.5 font-semibold text-right">Aksi</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {filteredAccounts.length === 0 ? (
                  <tr>
                    <td
                      colSpan={5}
                      className="px-5 py-8 text-center text-xs text-slate-500 dark:text-slate-400"
                    >
                      Tidak ada akun aktif yang cocok dengan filter pencarian.
                    </td>
                  </tr>
                ) : (
                  filteredAccounts.map((acc) => {
                    const isRootAdmin = acc.email === PRIMARY_ADMIN_EMAIL;
                    const isSelf = acc.uid === user?.uid;
                    const isPeerAdminLocked = acc.role === 'admin' && !isPrimaryAdmin;
                    const canManageTarget = !isRootAdmin && !isSelf && !isPeerAdminLocked;
                    const cred = adminCredentials[acc.uid];
                    const isShown = Boolean(visiblePasswords[acc.uid]);

                    return (
                      <tr key={acc.uid} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40">
                        <td className="px-5 py-4">
                          <div className="flex items-center gap-3">
                            <div className="w-9 h-9 rounded-full bg-[#0F172A] dark:bg-[#0284C7] text-white font-display font-bold text-xs flex items-center justify-center shrink-0">
                              {getInitials(acc.name, acc.email)}
                            </div>
                            <div className="min-w-0">
                              <p className="font-semibold text-[#0F172A] dark:text-white truncate">
                                {acc.name}
                                {isRootAdmin
                                  ? ' · Admin Utama'
                                  : isSelf
                                    ? ' · Akun Anda'
                                    : ''}
                              </p>
                              <p className="text-xs font-mono text-slate-500 dark:text-slate-400 truncate">
                                {acc.email}
                              </p>
                            </div>
                          </div>
                        </td>

                        <td className="px-5 py-4">
                          {cred?.initialPassword ? (
                            <div className="flex flex-wrap items-center gap-1.5">
                              <code className="px-2 py-1 rounded bg-slate-100 dark:bg-slate-800 text-xs font-mono text-[#0F172A] dark:text-slate-100">
                                {isShown ? cred.initialPassword : '••••••••'}
                              </code>
                              <button
                                type="button"
                                onClick={() =>
                                  setVisiblePasswords((prev) => ({
                                    ...prev,
                                    [acc.uid]: !prev[acc.uid],
                                  }))
                                }
                                aria-label={isShown ? 'Sembunyikan sandi' : 'Lihat sandi'}
                                className="inline-flex items-center gap-1 px-2 py-1 rounded-md border border-slate-200 dark:border-slate-700 text-[11px] font-semibold text-slate-700 dark:text-slate-200 hover:border-[#0284C7] hover:text-[#0284C7] cursor-pointer"
                              >
                                {isShown ? <EyeOff className="w-3 h-3" /> : <Eye className="w-3 h-3" />}
                                <span>{isShown ? 'Tutup' : 'Lihat'}</span>
                              </button>
                              <button
                                type="button"
                                onClick={() => handleCopyCredentials(acc, cred.initialPassword)}
                                aria-label={`Salin kredensial ${acc.email}`}
                                className="p-1.5 rounded-md text-slate-500 hover:text-[#0284C7] hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                              >
                                {copiedUid === acc.uid ? (
                                  <Check className="w-3.5 h-3.5 text-emerald-600" />
                                ) : (
                                  <Copy className="w-3.5 h-3.5" />
                                )}
                              </button>
                            </div>
                          ) : (
                            <button
                              type="button"
                              onClick={() => openInspectPasswordModal(acc)}
                              className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md border border-slate-200 dark:border-slate-700 text-[11px] font-semibold text-slate-600 dark:text-slate-300 hover:border-[#0284C7] hover:text-[#0284C7] cursor-pointer"
                            >
                              <KeyRound className="w-3.5 h-3.5" />
                              <span>
                                {authSource === 'spreadsheet' ? 'Atur Sandi Baru' : 'Lihat / Catat Sandi'}
                              </span>
                            </button>
                          )}
                        </td>

                        <td className="px-5 py-4">
                          <select
                            value={acc.role}
                            disabled={!canManageTarget}
                            aria-label={`Ubah role untuk ${acc.email}`}
                            onChange={(e) =>
                              handleSafeAction(() =>
                                updateStaffAccount(acc.uid, {
                                  name: acc.name,
                                  role: e.target.value as StaffRole,
                                  isActive: acc.isActive,
                                })
                              )
                            }
                            className="px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs font-semibold disabled:opacity-60 cursor-pointer"
                          >
                            <option value="humas">Staf HUMAS</option>
                            <option value="admin">Admin Sekolah</option>
                          </select>
                        </td>

                        <td className="px-5 py-4">
                          <button
                            type="button"
                            disabled={!canManageTarget}
                            onClick={() =>
                              handleSafeAction(() =>
                                updateStaffAccount(acc.uid, {
                                  name: acc.name,
                                  role: acc.role,
                                  isActive: !acc.isActive,
                                })
                              )
                            }
                            className={`inline-flex items-center gap-1.5 text-xs font-semibold disabled:opacity-60 cursor-pointer ${
                              acc.isActive
                                ? 'text-emerald-700 dark:text-emerald-400'
                                : 'text-rose-600 dark:text-rose-400'
                            }`}
                          >
                            {acc.isActive ? (
                              <>
                                <UserCheck className="w-3.5 h-3.5" />
                                <span>Aktif</span>
                              </>
                            ) : (
                              <>
                                <UserX className="w-3.5 h-3.5" />
                                <span>Nonaktif</span>
                              </>
                            )}
                          </button>
                        </td>

                        <td className="px-5 py-4 text-right">
                          <div className="inline-flex flex-wrap items-center justify-end gap-1.5">
                            <button
                              type="button"
                              onClick={() => openInspectPasswordModal(acc)}
                              aria-label={`Lihat sandi ${acc.name}`}
                              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:border-[#0284C7] hover:text-[#0284C7] cursor-pointer"
                            >
                              <KeyRound className="w-3.5 h-3.5" />
                              <span>Sandi</span>
                            </button>

                            {!canManageTarget ? (
                              <span className="inline-flex items-center gap-1 px-2 py-1 text-xs text-slate-400">
                                <ShieldAlert className="w-3.5 h-3.5" />
                                <span>{isPeerAdminLocked ? 'Admin Utama' : 'Terlindungi'}</span>
                              </span>
                            ) : (
                              <>
                                <button
                                  type="button"
                                  onClick={() => openEditModal(acc)}
                                  aria-label={`Ubah user ${acc.name}`}
                                  className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs font-semibold text-slate-600 dark:text-slate-300 hover:text-[#0284C7] hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                                >
                                  <Pencil className="w-3.5 h-3.5" />
                                  <span>Edit</span>
                                </button>

                                <button
                                  type="button"
                                  onClick={() => {
                                    setDeleteError('');
                                    setDeleteTarget({
                                      type: 'staff',
                                      id: acc.uid,
                                      email: acc.email,
                                      label: `${acc.name} (${acc.email})`,
                                      description:
                                        'Akun akan langsung kehilangan seluruh akses Portal Admin/HUMAS beserta catatan sandinya.',
                                    });
                                  }}
                                  aria-label={`Hapus user ${acc.email}`}
                                  className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-rose-50 dark:bg-rose-950/30 border border-rose-200 dark:border-rose-900/50 text-xs font-semibold text-rose-600 dark:text-rose-400 hover:bg-rose-100 dark:hover:bg-rose-950/60 cursor-pointer"
                                >
                                  <Trash2 className="w-3.5 h-3.5" />
                                  <span>Hapus</span>
                                </button>
                              </>
                            )}
                          </div>
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        )}

        {/* Undangan Aktif (Menunggu Login Pertama via Google / Facebook / Email) */}
        {(directoryFilter === 'all' || directoryFilter === 'invites') &&
          filteredInvites.length > 0 && (
            <div className="p-6 border-t border-slate-200 dark:border-slate-800 bg-slate-50/50 dark:bg-slate-950/40">
              <h4 className="text-xs font-semibold text-slate-600 dark:text-slate-300 mb-3">
                Undangan Role Siap Masuk ({filteredInvites.length}) — Otomatis aktif saat login pertama
              </h4>
              <div className="space-y-2">
                {filteredInvites.map((inv) => (
                  <div
                    key={inv.email}
                    className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 px-4 py-3 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 text-xs"
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      <div className="w-8 h-8 rounded-full bg-slate-200 dark:bg-slate-800 text-slate-700 dark:text-slate-200 font-display font-bold text-[11px] flex items-center justify-center shrink-0">
                        {getInitials(inv.name, inv.email)}
                      </div>
                      <div className="min-w-0">
                        <p className="font-semibold text-[#0F172A] dark:text-white truncate">
                          {inv.name}
                        </p>
                        <p className="font-mono text-slate-500 dark:text-slate-400 truncate">
                          {inv.email}
                        </p>
                      </div>
                    </div>
                    <div className="flex flex-wrap items-center gap-2 shrink-0">
                      <select
                        value={inv.role}
                        aria-label={`Ubah role undangan ${inv.email}`}
                        onChange={(e) =>
                          handleSafeAction(() =>
                            updateRoleInvite(inv.email, inv.name, e.target.value as StaffRole)
                          )
                        }
                        className="px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs font-semibold cursor-pointer"
                      >
                        <option value="humas">Staf HUMAS</option>
                        <option value="admin">Admin Sekolah</option>
                      </select>
                      <button
                        type="button"
                        onClick={() =>
                          handleCopyShareInfo({
                            name: inv.name,
                            email: inv.email,
                            role: inv.role,
                            method: 'google',
                          })
                        }
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:border-[#0284C7] hover:text-[#0284C7] cursor-pointer"
                      >
                        <Copy className="w-3.5 h-3.5" />
                        <span>Salin Info</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setDeleteError('');
                          setDeleteTarget({
                            type: 'invite',
                            id: inv.email,
                            label: inv.email,
                            description: `Undangan role ${inv.role} untuk ${inv.name} akan dibatalkan.`,
                          });
                        }}
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/30 cursor-pointer font-semibold"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                        <span>Batalkan</span>
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}

        {directoryFilter === 'invites' && filteredInvites.length === 0 && (
          <div className="px-6 py-10 text-center text-xs text-slate-500 dark:text-slate-400">
            Tidak ada undangan role yang menunggu login.
          </div>
        )}
      </div>

      {/* 5. Riwayat Permintaan Akses */}
      {processedRequests.length > 0 && (
        <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6">
          <div className="flex items-center justify-between gap-4 mb-4">
            <h3 className="font-display text-sm font-bold text-[#0F172A] dark:text-white">
              Riwayat Permintaan Akses ({processedRequests.length})
            </h3>
          </div>
          <div className="divide-y divide-slate-100 dark:divide-slate-800">
            {processedRequests.map((req) => (
              <div
                key={req.uid}
                className="py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs"
              >
                <div>
                  <span className="font-semibold text-[#0F172A] dark:text-white">{req.name}</span>{' '}
                  · <span className="font-mono text-slate-500">{req.email}</span> ·{' '}
                  <span
                    className={`font-semibold ${
                      req.status === 'Disetujui'
                        ? 'text-emerald-600 dark:text-emerald-400'
                        : 'text-rose-600 dark:text-rose-400'
                    }`}
                  >
                    {req.status}
                  </span>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    setDeleteError('');
                    setDeleteTarget({
                      type: 'delete_request',
                      id: req.uid,
                      label: `${req.name} (${req.email})`,
                      description: 'Riwayat permintaan akses ini akan dihapus dari daftar Admin.',
                    });
                  }}
                  className="inline-flex items-center gap-1 text-rose-600 hover:underline font-semibold cursor-pointer self-start sm:self-auto"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  <span>Hapus Riwayat</span>
                </button>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* MODAL MENU LIHAT SANDI & DETAIL KREDENSIAL */}
      {inspectingAccount && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Menu Lihat Sandi Pengguna"
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/75 backdrop-blur-xs"
          onClick={() => !inspectSaving && setInspectingAccount(null)}
        >
          <div
            className="w-full max-w-md rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 shadow-2xl space-y-5"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start justify-between gap-4">
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 rounded-xl bg-sky-50 dark:bg-sky-950/50 border border-sky-200 dark:border-sky-900/60 flex items-center justify-center text-[#0284C7] dark:text-sky-400 shrink-0">
                  <KeyRound className="w-5 h-5" />
                </div>
                <div>
                  <h3 className="font-display text-base font-bold text-[#0F172A] dark:text-white">
                    Menu Lihat Sandi Pengguna
                  </h3>
                  <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                    Hanya dapat dibuka oleh Admin Sekolah aktif.
                  </p>
                </div>
              </div>
              <button
                type="button"
                disabled={inspectSaving}
                onClick={() => setInspectingAccount(null)}
                className="p-1.5 rounded-lg text-slate-400 hover:text-slate-900 dark:hover:text-white cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="p-4 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 space-y-2 text-xs">
              <div className="flex justify-between gap-2">
                <span className="text-slate-500">Nama Pengguna</span>
                <span className="font-semibold text-[#0F172A] dark:text-white text-right">
                  {inspectingAccount.name}
                </span>
              </div>
              <div className="flex justify-between gap-2">
                <span className="text-slate-500">Email Login</span>
                <span className="font-mono text-[#0F172A] dark:text-white text-right">
                  {inspectingAccount.email}
                </span>
              </div>
              <div className="flex justify-between gap-2">
                <span className="text-slate-500">Role &amp; Status</span>
                <span className="font-semibold text-[#0284C7] dark:text-sky-400 text-right">
                  {inspectingAccount.role === 'admin' ? 'Admin Sekolah' : 'Staf HUMAS'} ·{' '}
                  {inspectingAccount.isActive ? 'Aktif' : 'Nonaktif'}
                </span>
              </div>
              <div className="pt-2 border-t border-slate-200 dark:border-slate-800">
                <span className="text-slate-500 block mb-1.5">Sandi Awal Tercatat</span>
                {adminCredentials[inspectingAccount.uid]?.initialPassword ? (
                  <div className="flex items-center justify-between gap-2 p-2.5 rounded-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700">
                    <code className="font-mono text-sm font-semibold text-[#0F172A] dark:text-white select-all">
                      {inspectPassVisible
                        ? adminCredentials[inspectingAccount.uid].initialPassword
                        : '••••••••••••'}
                    </code>
                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => setInspectPassVisible((v) => !v)}
                        className="p-1.5 rounded text-slate-500 hover:text-[#0284C7] cursor-pointer"
                        aria-label="Tampilkan atau sembunyikan sandi"
                      >
                        {inspectPassVisible ? (
                          <EyeOff className="w-4 h-4" />
                        ) : (
                          <Eye className="w-4 h-4" />
                        )}
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          handleCopyCredentials(
                            inspectingAccount,
                            adminCredentials[inspectingAccount.uid].initialPassword
                          )
                        }
                        className="inline-flex items-center gap-1 px-2 py-1 rounded bg-[#0284C7] text-white text-[11px] font-semibold cursor-pointer"
                      >
                        {copiedUid === inspectingAccount.uid ? (
                          <Check className="w-3 h-3" />
                        ) : (
                          <Copy className="w-3 h-3" />
                        )}
                        <span>{copiedUid === inspectingAccount.uid ? 'Tersalin' : 'Salin'}</span>
                      </button>
                    </div>
                  </div>
                ) : (
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    {authSource === 'spreadsheet'
                      ? 'Kata sandi tersimpan dalam bentuk hash terenkripsi di Spreadsheet. Anda dapat menetapkan sandi baru di bawah.'
                      : 'Belum ada catatan sandi lokal (pengguna masuk via Google/Facebook atau belum dicatat).'}
                  </p>
                )}
              </div>
            </div>

            <form onSubmit={handleSaveInspectPassword} className="space-y-3">
              <div>
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                  {authSource === 'spreadsheet'
                    ? 'Atur Kata Sandi Baru di Spreadsheet (Min. 6 Karakter)'
                    : 'Simpan / Perbarui Catatan Sandi Awal (Min. 6 Karakter)'}
                </label>
                <div className="flex gap-2">
                  <input
                    type="text"
                    required
                    minLength={6}
                    maxLength={128}
                    value={inspectNewPassword}
                    onChange={(e) => setInspectNewPassword(e.target.value)}
                    placeholder="Masukkan kata sandi (min. 6 karakter)"
                    className="flex-1 px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs font-mono"
                  />
                  <button
                    type="submit"
                    disabled={inspectSaving}
                    className="px-3.5 py-2 rounded-lg bg-[#0F172A] dark:bg-[#0284C7] text-white text-xs font-semibold cursor-pointer disabled:opacity-60"
                  >
                    {inspectSaving ? 'Menyimpan...' : 'Simpan'}
                  </button>
                </div>
              </div>

              {authSource !== 'spreadsheet' && (
                <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                  <button
                    type="button"
                    onClick={() => handleSendResetForUser(inspectingAccount.email, true)}
                    className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#0284C7] hover:underline cursor-pointer"
                  >
                    <KeyRound className="w-3.5 h-3.5" />
                    <span>Kirim Email Reset Sandi</span>
                  </button>

                  {adminCredentials[inspectingAccount.uid]?.initialPassword && (
                    <button
                      type="button"
                      disabled={inspectSaving}
                      onClick={handleClearInspectPassword}
                      className="inline-flex items-center gap-1 text-xs font-semibold text-rose-600 hover:underline cursor-pointer disabled:opacity-50"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                      <span>Hapus Catatan Sandi</span>
                    </button>
                  )}
                </div>
              )}
            </form>

            {inspectMsg && (
              <p
                className={`text-xs font-medium ${
                  inspectMsg.type === 'error'
                    ? 'text-rose-600 dark:text-rose-400'
                    : 'text-emerald-600 dark:text-emerald-400'
                }`}
              >
                {inspectMsg.text}
              </p>
            )}
          </div>
        </div>
      )}

      {/* MODAL EDIT USER & CATATAN SANDI */}
      {editingAccount && (
        <div
          role="dialog"
          aria-modal="true"
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/75 backdrop-blur-xs"
          onClick={() => !editSaving && setEditingAccount(null)}
        >
          <div
            className="w-full max-w-md rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between mb-5">
              <div>
                <h3 className="font-display text-lg font-bold text-[#0F172A] dark:text-white">
                  Edit User &amp; Role
                </h3>
                <p className="text-xs font-mono text-slate-500 mt-0.5">
                  {editingAccount.email}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setEditingAccount(null)}
                className="p-1.5 rounded-lg text-slate-400 hover:text-slate-900 dark:hover:text-white"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleSaveEdit} className="space-y-4">
              <div>
                <label className="block text-xs font-semibold mb-1">Nama Lengkap</label>
                <input
                  type="text"
                  required
                  minLength={2}
                  maxLength={100}
                  value={editName}
                  onChange={(e) => setEditName(e.target.value)}
                  className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold mb-1">Role</label>
                  <select
                    value={editRole}
                    onChange={(e) => setEditRole(e.target.value as StaffRole)}
                    className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm"
                  >
                    <option value="humas">Staf HUMAS</option>
                    <option value="admin">Admin Sekolah</option>
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-semibold mb-1">Status Akun</label>
                  <select
                    value={editActive ? 'aktif' : 'nonaktif'}
                    onChange={(e) => setEditActive(e.target.value === 'aktif')}
                    className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm"
                  >
                    <option value="aktif">Aktif</option>
                    <option value="nonaktif">Nonaktif</option>
                  </select>
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold mb-1">
                  {authSource === 'spreadsheet'
                    ? 'Atur Ulang Kata Sandi (Opsional)'
                    : 'Catatan Sandi Awal (Terlihat Admin)'}
                </label>
                <input
                  type="text"
                  minLength={6}
                  maxLength={128}
                  value={editPassword}
                  onChange={(e) => setEditPassword(e.target.value)}
                  placeholder={
                    authSource === 'spreadsheet'
                      ? 'Kosongkan jika sandi tetap, atau isi min. 6 karakter'
                      : 'Isi min. 6 karakter untuk mencatat sandi'
                  }
                  className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm font-mono"
                />
                {authSource !== 'spreadsheet' && (
                  <button
                    type="button"
                    onClick={() => handleSendResetForUser(editingAccount.email)}
                    className="mt-2 inline-flex items-center gap-1.5 text-xs font-semibold text-[#0284C7] hover:underline cursor-pointer"
                  >
                    <KeyRound className="w-3.5 h-3.5" />
                    <span>Kirim Email Reset Sandi Resmi ke Staf</span>
                  </button>
                )}
              </div>

              {editMsg && (
                <p className="text-xs font-medium text-[#0284C7] dark:text-sky-400">{editMsg}</p>
              )}

              <div className="flex justify-end gap-2.5 pt-2">
                <button
                  type="button"
                  onClick={() => setEditingAccount(null)}
                  className="px-4 py-2 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-semibold cursor-pointer"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  disabled={editSaving}
                  className="px-4 py-2 rounded-lg bg-[#0F172A] dark:bg-[#0284C7] text-white text-xs font-semibold cursor-pointer"
                >
                  {editSaving ? 'Menyimpan...' : 'Simpan Perubahan'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* KONFIRMASI HAPUS USER / UNDANGAN / PENOLAKAN / RIWAYAT */}
      <ConfirmDeleteModal
        isOpen={Boolean(deleteTarget)}
        title={
          deleteTarget?.type === 'staff'
            ? 'Hapus User Secara Permanen?'
            : deleteTarget?.type === 'invite'
              ? 'Batalkan & Hapus Undangan Role?'
              : deleteTarget?.type === 'delete_request'
                ? 'Hapus Riwayat Permintaan Akses?'
                : 'Tolak Permintaan Akses?'
        }
        itemName={deleteTarget?.label || ''}
        description={deleteTarget?.description}
        loading={deleting}
        error={deleteError}
        confirmLabel={
          deleteTarget?.type === 'reject'
            ? 'Ya, Tolak'
            : deleteTarget?.type === 'staff'
              ? 'Ya, Hapus User'
              : 'Ya, Hapus'
        }
        onConfirm={executeConfirmDelete}
        onCancel={() => !deleting && setDeleteTarget(null)}
      />
    </div>
  );
};
