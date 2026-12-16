/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useState } from 'react';
import { ErrorBoundary } from './components/ErrorBoundary';
import { HumasProvider, useHumas } from './context/HumasContext';
import { Navbar } from './components/Navbar';
import { HeroAndStats } from './components/HeroAndStats';
import { MouRepositorySection } from './components/MouRepositorySection';
import { ActivityGallerySection } from './components/ActivityGallerySection';
import { PublicationProofsSection } from './components/PublicationProofsSection';
import { InquiryFormSection } from './components/InquiryFormSection';
import { AdminWorkspace } from './components/AdminWorkspace';
import { AdminLoginModal } from './components/AdminLoginModal';
import { Footer } from './components/Footer';

const HumasShell: React.FC = () => {
  const { isAuthorizedStaff, sessionNotice, clearSessionNotice } = useHumas();
  const [viewMode, setViewMode] = useState<'public' | 'admin'>('public');
  const [loginModalOpen, setLoginModalOpen] = useState(false);

  const effectiveView = viewMode === 'admin' && isAuthorizedStaff ? 'admin' : 'public';

  return (
    <div className="min-h-screen flex flex-col bg-[#F8FAFC] dark:bg-[#0B1120] text-[#0F172A] dark:text-slate-100">
      <Navbar
        viewMode={effectiveView}
        onSetViewMode={setViewMode}
        onOpenLogin={() => setLoginModalOpen(true)}
      />

      {sessionNotice && !isAuthorizedStaff && !loginModalOpen && (
        <div
          role="status"
          className="bg-amber-50 dark:bg-amber-950/60 border-b border-amber-200 dark:border-amber-900/70 px-4 py-2.5 text-xs text-amber-900 dark:text-amber-200"
        >
          <div className="max-w-7xl mx-auto flex flex-wrap items-center justify-between gap-3">
            <span>{sessionNotice}</span>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setLoginModalOpen(true)}
                className="px-3 py-1 rounded-lg bg-[#0F172A] dark:bg-[#0284C7] text-white font-semibold hover:opacity-90 cursor-pointer"
              >
                Masuk Kembali
              </button>
              <button
                type="button"
                onClick={clearSessionNotice}
                className="px-2 py-1 rounded-lg border border-amber-300 dark:border-amber-800 font-medium hover:bg-amber-100 dark:hover:bg-amber-900/40 cursor-pointer"
              >
                Tutup
              </button>
            </div>
          </div>
        </div>
      )}

      {effectiveView === 'admin' ? (
        <AdminWorkspace onBackToPublic={() => setViewMode('public')} />
      ) : (
        <main className="flex-1">
          <HeroAndStats />
          <MouRepositorySection />
          <ActivityGallerySection />
          <PublicationProofsSection />
          <InquiryFormSection />
        </main>
      )}

      <Footer
        onOpenAdmin={() => {
          if (isAuthorizedStaff) {
            setViewMode('admin');
          } else {
            setLoginModalOpen(true);
          }
        }}
      />

      <AdminLoginModal
        isOpen={loginModalOpen}
        onClose={() => setLoginModalOpen(false)}
        onSuccess={() => {
          setLoginModalOpen(false);
          setViewMode('admin');
        }}
      />
    </div>
  );
};

export default function App() {
  return (
    <ErrorBoundary>
      <HumasProvider>
        <HumasShell />
      </HumasProvider>
    </ErrorBoundary>
  );
}
