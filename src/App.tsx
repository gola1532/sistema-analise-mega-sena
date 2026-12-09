import React, { useCallback, useEffect, useState } from 'react';
import { onAuthStateChanged, sendEmailVerification, signOut, type User } from 'firebase/auth';
import {
  BarChart3,
  CheckCircle2,
  Database,
  Layers,
  LayoutDashboard,
  LogOut,
  Menu,
  ShieldAlert,
  Sparkles,
  Trash2,
  UploadCloud,
  X,
} from 'lucide-react';
import { auth } from './lib/firebase';
import {
  addUserFavorite,
  clearUserAllData,
  deleteUserFavorite,
  ensureUserProfile,
  loadImportLogs,
  loadUserDraws,
  loadUserFavorites,
  recordImportLog,
  saveAuditReport,
  saveUserDraws,
} from './services/firestoreService';
import { mergeAndValidateDraws, runDatabaseAudit } from './lib/megasenaEngine';
import type {
  DatabaseAuditReport,
  FavoriteGame,
  GeneratedGame,
  ImportLogEntry,
  MegaSenaDraw,
  UserProfile,
} from './types/megasena';
import { ErrorBoundary } from './components/ErrorBoundary';
import { AuthScreen } from './components/AuthScreen';
import { DashboardView, type NavSection } from './components/DashboardView';
import { ImportAndAuditView } from './components/ImportAndAuditView';
import { NeverDrawnView } from './components/NeverDrawnView';
import { StatisticsView } from './components/StatisticsView';
import { FrequentCombinationsView } from './components/FrequentCombinationsView';
import { GeneratorAndFilterView } from './components/GeneratorAndFilterView';
import { CheckerAndFavoritesView } from './components/CheckerAndFavoritesView';

const NAV_ITEMS: Array<{ id: NavSection; label: string; icon: React.ComponentType<{ className?: string }> }> = [
  { id: 'dashboard', label: 'Painel Principal', icon: LayoutDashboard },
  { id: 'importar', label: 'Importar Resultados', icon: UploadCloud },
  { id: 'ineditas', label: 'Combinações Inéditas', icon: Database },
  { id: 'estatisticas', label: 'Inteligência Estatística', icon: BarChart3 },
  { id: 'combinacoes', label: 'Pares, Trios e Quinas', icon: Layers },
  { id: 'gerador', label: 'Gerador Inteligente', icon: Sparkles },
  { id: 'conferidor', label: 'Conferidor e Favoritos', icon: CheckCircle2 },
];

function MainWorkspace() {
  const [authReady, setAuthReady] = useState(false);
  const [user, setUser] = useState<User | null>(null);
  const [profile, setProfile] = useState<UserProfile | null>(null);

  const [activeSection, setActiveSection] = useState<NavSection>('dashboard');
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  const [draws, setDraws] = useState<MegaSenaDraw[]>([]);
  const [favorites, setFavorites] = useState<FavoriteGame[]>([]);
  const [importLogs, setImportLogs] = useState<ImportLogEntry[]>([]);
  const [auditReport, setAuditReport] = useState<DatabaseAuditReport | null>(null);
  const [lastUpdated, setLastUpdated] = useState<string | null>(null);
  const [dataLoading, setDataLoading] = useState(false);
  const [syncing, setSyncing] = useState(false);
  const [syncNotice, setSyncNotice] = useState<string | null>(null);

  const [generatedGames, setGeneratedGames] = useState<GeneratedGame[]>([]);
  const [checkerPrefill, setCheckerPrefill] = useState<number[][] | null>(null);
  const [resetModalOpen, setResetModalOpen] = useState(false);
  const [resettingAll, setResettingAll] = useState(false);

  useEffect(() => {
    const unsub = onAuthStateChanged(auth, async (firebaseUser) => {
      setUser(firebaseUser);
      setAuthReady(true);
      if (!firebaseUser) {
        setProfile(null);
        setDraws([]);
        setFavorites([]);
        setImportLogs([]);
        setAuditReport(null);
        return;
      }

      setDataLoading(true);
      try {
        const userProf = await ensureUserProfile({
          uid: firebaseUser.uid,
          email: firebaseUser.email,
          displayName: firebaseUser.displayName,
          emailVerified: firebaseUser.emailVerified,
        });
        setProfile(userProf);

        const [loadedDraws, loadedFavs, loadedLogs] = await Promise.all([
          loadUserDraws(firebaseUser.uid),
          loadUserFavorites(firebaseUser.uid),
          loadImportLogs(firebaseUser.uid),
        ]);
        setDraws(loadedDraws);
        setFavorites(loadedFavs);
        setImportLogs(loadedLogs);
        if (loadedDraws.length > 0) {
          setAuditReport(runDatabaseAudit(loadedDraws));
        }
        if (loadedLogs.length > 0) {
          setLastUpdated(loadedLogs[0].createdAt);
        }
      } finally {
        setDataLoading(false);
      }
    });
    return unsub;
  }, []);

  const handleCommitDraws = useCallback(
    async (
      nextDraws: MegaSenaDraw[],
      logEntry: Omit<ImportLogEntry, 'id' | 'ownerId' | 'createdAt'>,
      audit: DatabaseAuditReport
    ) => {
      if (!user) return;
      setDraws(nextDraws);
      setAuditReport(audit);
      if (user.emailVerified) {
        await saveUserDraws(user.uid, nextDraws);
        const savedLog = await recordImportLog(user.uid, logEntry);
        await saveAuditReport(user.uid, audit);
        setImportLogs((prev) => [savedLog, ...prev].slice(0, 40));
        setLastUpdated(savedLog.createdAt);
      } else {
        setLastUpdated(new Date().toISOString());
      }
    },
    [user]
  );

  const handleSaveAudit = useCallback(
    async (audit: DatabaseAuditReport) => {
      setAuditReport(audit);
      if (user && user.emailVerified) {
        await saveAuditReport(user.uid, audit);
      }
    },
    [user]
  );

  const handleSyncLatest = useCallback(async () => {
    if (!user) return;
    setSyncing(true);
    setSyncNotice(null);
    try {
      const resp = await fetch('/api/caixa/latest');
      const data = await resp.json();
      if (!resp.ok || !data.ok || !data.draw) {
        throw new Error(data.error || 'Não foi possível consultar a Caixa.');
      }
      const merge = mergeAndValidateDraws(draws, [data.draw], data.source || 'Caixa API Oficial');
      const audit = runDatabaseAudit(merge.mergedDraws, merge.invalidCount, merge.divergentCount);
      await handleCommitDraws(
        merge.mergedDraws,
        {
          source: data.source || 'Caixa API Oficial',
          totalProcessed: 1,
          addedCount: merge.addedCount,
          duplicateCount: merge.duplicateCount,
          invalidCount: merge.invalidCount,
          divergentCount: merge.divergentCount,
          message:
            merge.addedCount > 0
              ? `Concurso #${data.draw.concurso} importado automaticamente.`
              : `Base já contém o concurso #${data.draw.concurso}.`,
        },
        audit
      );
      setSyncNotice(
        merge.addedCount > 0
          ? `Concurso #${data.draw.concurso} sincronizado e validado.`
          : `Concurso #${data.draw.concurso} já está atualizado na base.`
      );
    } catch (err) {
      setSyncNotice(err instanceof Error ? err.message : 'Falha na sincronização com a Caixa.');
    } finally {
      setSyncing(false);
    }
  }, [user, draws, handleCommitDraws]);

  const handleSaveFavorite = useCallback(
    async (dezenas: number[], label: string, mode: FavoriteGame['mode']) => {
      if (!user) return;
      if (!user.emailVerified) {
        setSyncNotice('Verifique seu e-mail para gravar favoritos na nuvem.');
        return;
      }
      const saved = await addUserFavorite(user.uid, { label, dezenas, mode, notes: '' });
      setFavorites((prev) => [saved, ...prev]);
    },
    [user]
  );

  const handleDeleteFavorite = useCallback(
    async (favId: string) => {
      if (!user || !user.emailVerified) return;
      await deleteUserFavorite(user.uid, favId);
      setFavorites((prev) => prev.filter((f) => f.id !== favId));
    },
    [user]
  );

  const handleResetAll = useCallback(async () => {
    if (!user) return;
    setResettingAll(true);
    try {
      if (user.emailVerified) {
        await clearUserAllData(user.uid);
      }
      setDraws([]);
      setFavorites([]);
      setImportLogs([]);
      setAuditReport(null);
      setLastUpdated(null);
      setGeneratedGames([]);
      setCheckerPrefill(null);
      setResetModalOpen(false);
      setSyncNotice('Todos os dados do sistema foram zerados com sucesso.');
    } finally {
      setResettingAll(false);
    }
  }, [user]);

  if (!authReady) {
    return (
      <div className="min-h-screen bg-[#080d0b] flex items-center justify-center text-sm text-slate-400">
        Inicializando ambiente analítico...
      </div>
    );
  }

  if (!user) {
    return <AuthScreen />;
  }

  const currentNav = NAV_ITEMS.find((item) => item.id === activeSection) ?? NAV_ITEMS[0];

  return (
    <div className="min-h-screen bg-[#080d0b] text-slate-100 flex">
      {/* Mobile Sidebar Backdrop */}
      {mobileMenuOpen && (
        <div
          onClick={() => setMobileMenuOpen(false)}
          className="fixed inset-0 bg-black/60 z-40 lg:hidden"
        />
      )}

      {/* Left Sidebar Navigation */}
      <aside
        className={`fixed lg:sticky top-0 left-0 z-50 h-screen w-[264px] shrink-0 bg-[#0a120f] border-r border-[#18261f] flex flex-col justify-between transition-transform duration-200 no-print ${
          mobileMenuOpen ? 'translate-x-0' : '-translate-x-full lg:translate-x-0'
        }`}
      >
        <div className="p-5 space-y-6 overflow-y-auto">
          <div className="flex items-center justify-between">
            <div className="font-display font-bold text-base tracking-tight text-white leading-tight">
              MEGA SENA
              <span className="block text-xs font-semibold text-[#d4af37] mt-0.5">
                INTELIGÊNCIA 360
              </span>
            </div>
            <button
              type="button"
              onClick={() => setMobileMenuOpen(false)}
              className="lg:hidden p-1.5 text-slate-400 hover:text-white cursor-pointer"
            >
              <X className="w-5 h-5" />
            </button>
          </div>

          <nav className="space-y-1">
            {NAV_ITEMS.map((item) => {
              const Icon = item.icon;
              const active = activeSection === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => {
                    setActiveSection(item.id);
                    setMobileMenuOpen(false);
                  }}
                  className={`w-full flex items-center gap-3 px-3.5 py-2.5 rounded-lg text-sm font-medium transition-colors cursor-pointer text-left ${
                    active
                      ? 'bg-[#13241c] text-white border border-[#d4af37]/40'
                      : 'text-slate-400 hover:text-slate-100 hover:bg-[#0f1a15] border border-transparent'
                  }`}
                >
                  <Icon className={`w-4 h-4 shrink-0 ${active ? 'text-[#d4af37]' : 'text-slate-500'}`} />
                  <span className="truncate">{item.label}</span>
                </button>
              );
            })}
          </nav>
        </div>

        {/* User Footer */}
        <div className="p-4 border-t border-[#18261f] space-y-2.5">
          <div className="space-y-0.5 min-w-0">
            <div className="text-xs font-semibold text-white truncate">
              {profile?.displayName || user.displayName || 'Analista'}
            </div>
            <div className="text-[11px] text-slate-400 truncate">{user.email}</div>
          </div>
          <button
            type="button"
            onClick={() => {
              setMobileMenuOpen(false);
              setResetModalOpen(true);
            }}
            className="w-full flex items-center justify-center gap-2 py-2 px-3 rounded-lg bg-red-950/35 hover:bg-red-900/45 border border-red-800/50 text-xs font-medium text-red-300 cursor-pointer"
          >
            <Trash2 className="w-3.5 h-3.5" />
            <span>Zerar Tudo</span>
          </button>
          <button
            type="button"
            onClick={() => signOut(auth)}
            className="w-full flex items-center justify-center gap-2 py-2 px-3 rounded-lg bg-[#111c17] hover:bg-[#192821] border border-[#1f3028] text-xs text-slate-300 cursor-pointer"
          >
            <LogOut className="w-3.5 h-3.5" />
            <span>Encerrar Sessão</span>
          </button>
        </div>
      </aside>

      {/* Main Content Area */}
      <div className="flex-1 min-w-0 flex flex-col">
        {/* Top Bar Contract */}
        <header className="sticky top-0 z-30 bg-[#080d0b]/95 backdrop-blur-sm border-b border-[#18261f] px-4 sm:px-8 py-3.5 flex items-center justify-between gap-8 no-print">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(true)}
              className="lg:hidden p-2 rounded-lg bg-[#101a16] border border-[#1e2d26] text-slate-200 cursor-pointer"
              aria-label="Abrir menu"
            >
              <Menu className="w-4 h-4" />
            </button>
            <div className="flex items-center gap-2 text-sm min-w-0">
              <span className="text-slate-400 hidden sm:inline whitespace-nowrap">Mega-Sena 360</span>
              <span className="text-slate-600 hidden sm:inline" aria-hidden="true">/</span>
              <h1 className="font-display font-semibold text-white truncate">{currentNav.label}</h1>
            </div>
          </div>

          <div className="flex items-center gap-3 shrink-0">
            <span className="hidden md:inline text-xs font-mono text-slate-400 tabular-nums whitespace-nowrap">
              {draws.length.toLocaleString('pt-BR')} concursos na base
            </span>
            <button
              type="button"
              onClick={() => setActiveSection('gerador')}
              className="px-4 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-medium transition-colors cursor-pointer whitespace-nowrap shrink-0"
            >
              Gerar Jogos
            </button>
          </div>
        </header>

        <main className="flex-1 p-4 sm:p-6 lg:p-8 max-w-[1440px] w-full mx-auto space-y-5">
          {!user.emailVerified && (
            <div className="p-4 rounded-xl bg-amber-950/35 border border-amber-700/50 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs text-amber-200 no-print">
              <div className="flex items-center gap-2.5">
                <ShieldAlert className="w-4 h-4 text-amber-400 shrink-0" />
                <span>
                  Seu e-mail ainda não foi verificado. Confirme o link enviado ou entre com Google para salvar dados na nuvem.
                </span>
              </div>
              <button
                type="button"
                onClick={() => sendEmailVerification(user)}
                className="px-3 py-1.5 rounded-md bg-amber-500/20 hover:bg-amber-500/30 border border-amber-500/40 text-amber-100 font-medium cursor-pointer shrink-0"
              >
                Reenviar E-mail
              </button>
            </div>
          )}

          {syncNotice && (
            <div className="p-3.5 rounded-xl bg-[#0f1c16] border border-emerald-700/50 text-xs text-emerald-200 flex items-center justify-between gap-3 no-print">
              <span>{syncNotice}</span>
              <button
                type="button"
                onClick={() => setSyncNotice(null)}
                className="text-slate-400 hover:text-white cursor-pointer"
              >
                Fechar
              </button>
            </div>
          )}

          {dataLoading ? (
            <div className="space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-4 gap-4">
                {[1, 2, 3, 4].map((k) => (
                  <div key={k} className="h-28 rounded-xl bg-[#0d1612] border border-[#1c2b24] animate-pulse" />
                ))}
              </div>
              <div className="h-64 rounded-xl bg-[#0d1612] border border-[#1c2b24] animate-pulse" />
            </div>
          ) : (
            <>
              {activeSection === 'dashboard' && (
                <DashboardView
                  draws={draws}
                  lastUpdated={lastUpdated}
                  auditReport={auditReport}
                  onNavigate={setActiveSection}
                  onSyncLatest={handleSyncLatest}
                  syncing={syncing}
                />
              )}

              {activeSection === 'importar' && (
                <ImportAndAuditView
                  draws={draws}
                  importLogs={importLogs}
                  auditReport={auditReport}
                  onCommitDraws={handleCommitDraws}
                  onSaveAudit={handleSaveAudit}
                  onRequestResetAll={() => setResetModalOpen(true)}
                />
              )}

              {activeSection === 'ineditas' && (
                <NeverDrawnView
                  draws={draws}
                  onSaveFavorite={handleSaveFavorite}
                />
              )}

              {activeSection === 'estatisticas' && <StatisticsView draws={draws} />}

              {activeSection === 'combinacoes' && <FrequentCombinationsView draws={draws} />}

              {activeSection === 'gerador' && (
                <GeneratorAndFilterView
                  draws={draws}
                  generatedGames={generatedGames}
                  onSetGeneratedGames={setGeneratedGames}
                  onSaveFavorite={handleSaveFavorite}
                  onSendToChecker={(games) => {
                    setCheckerPrefill(games);
                    setActiveSection('conferidor');
                  }}
                />
              )}

              {activeSection === 'conferidor' && (
                <CheckerAndFavoritesView
                  draws={draws}
                  favorites={favorites}
                  prefilledGames={checkerPrefill}
                  onClearPrefilled={() => setCheckerPrefill(null)}
                  onDeleteFavorite={handleDeleteFavorite}
                />
              )}
            </>
          )}
        </main>
      </div>

      {/* Reset All Confirmation Modal */}
      {resetModalOpen && (
        <div className="fixed inset-0 z-50 bg-black/75 flex items-center justify-center p-4 no-print">
          <div className="max-w-md w-full bg-[#0d1612] border border-red-800/60 rounded-xl p-6 space-y-4">
            <div className="flex items-center gap-3 text-red-400">
              <Trash2 className="w-5 h-5 shrink-0" />
              <h2 className="font-display text-base font-semibold text-white">
                Zerar todos os dados do sistema
              </h2>
            </div>
            <p className="text-xs text-slate-300 leading-relaxed">
              Esta ação apagará permanentemente todos os concursos importados, jogos favoritos, histórico de importações,
              jogos gerados e relatórios de auditoria da sua conta. Deseja continuar?
            </p>
            <div className="flex items-center justify-end gap-2.5 pt-2">
              <button
                type="button"
                disabled={resettingAll}
                onClick={() => setResetModalOpen(false)}
                className="px-4 py-2 rounded-lg bg-[#14231c] hover:bg-[#1a2e25] border border-[#24392f] text-xs font-medium text-slate-200 cursor-pointer disabled:opacity-50"
              >
                Cancelar
              </button>
              <button
                type="button"
                disabled={resettingAll}
                onClick={handleResetAll}
                className="px-4 py-2 rounded-lg bg-red-600 hover:bg-red-500 text-white text-xs font-semibold cursor-pointer disabled:opacity-50"
              >
                {resettingAll ? 'Zerando...' : 'Confirmar e Zerar Tudo'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

export default function App() {
  return (
    <ErrorBoundary>
      <MainWorkspace />
    </ErrorBoundary>
  );
}
