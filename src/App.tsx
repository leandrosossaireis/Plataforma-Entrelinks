import React, { useCallback, useEffect, useState } from 'react';
import {
  Github,
  Lock,
  LogOut,
  Shield,
  GraduationCap,
  RefreshCw,
  Share2,
} from 'lucide-react';
import { AppSnapshot, UserProfile } from './types/domain';
import { dataService } from './services/dataService';
import { AuthScreen } from './components/AuthScreen';
import { EmployeeWorkspace } from './components/EmployeeWorkspace';
import { AdminWorkspace } from './components/AdminWorkspace';
import { GitHubSyncModal } from './components/GitHubSyncModal';

function parseInviteFromHash(): string | undefined {
  const hash = window.location.hash || '';
  const match = hash.match(/convite=([A-Za-z0-9_-]+)/i);
  return match?.[1] ? decodeURIComponent(match[1]).toUpperCase() : undefined;
}

export const App: React.FC = () => {
  const [user, setUser] = useState<UserProfile | null>(null);
  const [snapshot, setSnapshot] = useState<AppSnapshot | null>(null);
  const [booting, setBooting] = useState(true);
  const [adminViewMode, setAdminViewMode] = useState<'admin' | 'student'>('admin');
  const [githubModalOpen, setGithubModalOpen] = useState(false);
  const [inviteFromUrl, setInviteFromUrl] = useState<string | undefined>(() =>
    parseInviteFromHash()
  );

  useEffect(() => {
    const onHashChange = () => {
      const code = parseInviteFromHash();
      if (code) setInviteFromUrl(code);
    };
    window.addEventListener('hashchange', onHashChange);
    return () => window.removeEventListener('hashchange', onHashChange);
  }, []);

  const refreshData = useCallback(
    async (activeUser?: UserProfile | null) => {
      const targetUser = activeUser ?? user;
      if (!targetUser) return;
      const snap = await dataService.loadSnapshot(targetUser);
      setSnapshot(snap);
    },
    [user]
  );

  const bootstrap = useCallback(async () => {
    setBooting(true);
    try {
      // Sincroniza versão mais recente publicada no GitHub antes de abrir
      await dataService.syncFromGitHub(false).catch(() => {});
      const current = await dataService.getCurrentUser();
      setUser(current);
      if (current) {
        setAdminViewMode(current.role === 'admin' ? 'admin' : 'student');
        if (current.role === 'admin') {
          await dataService.syncFromGitHub(true).catch(() => {});
        }
        const snap = await dataService.loadSnapshot(current);
        setSnapshot(snap);
      } else {
        setSnapshot(null);
      }
    } catch {
      setUser(null);
      setSnapshot(null);
    } finally {
      setBooting(false);
    }
  }, []);

  useEffect(() => {
    bootstrap();
  }, [bootstrap]);

  const handleAuthenticated = async (loggedUser: UserProfile) => {
    if (window.location.hash.includes('convite=')) {
      window.history.replaceState(null, '', window.location.pathname);
    }
    setUser(loggedUser);
    setAdminViewMode(loggedUser.role === 'admin' ? 'admin' : 'student');
    if (loggedUser.role === 'admin') {
      await dataService.syncFromGitHub(true).catch(() => {});
    }
    const snap = await dataService.loadSnapshot(loggedUser);
    setSnapshot(snap);
  };

  const handleSignOut = async () => {
    await dataService.signOut();
    setUser(null);
    setSnapshot(null);
  };

  if (booting) {
    return (
      <div className="min-h-screen bg-slate-950 flex items-center justify-center text-slate-400 text-sm gap-2">
        <RefreshCw className="h-4 w-4 animate-spin text-cyan-400" />
        Descriptografando cofre Entrelinks Academy...
      </div>
    );
  }

  if (!user || !snapshot) {
    return (
      <>
        <AuthScreen
          initialInviteCode={inviteFromUrl}
          onAuthenticated={handleAuthenticated}
          onOpenGitHubModal={() => setGithubModalOpen(true)}
        />
        <GitHubSyncModal
          open={githubModalOpen}
          user={null}
          vaultRevision={1}
          onClose={() => setGithubModalOpen(false)}
          onSynced={bootstrap}
        />
      </>
    );
  }

  const userDept = snapshot.departments.find((d) => d.id === user.departmentId);

  return (
    <div className="min-h-screen bg-slate-950 text-slate-100 flex flex-col">
      <header className="sticky top-0 z-30 border-b border-slate-800/90 bg-slate-950/90 backdrop-blur">
        <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-4 px-4 sm:px-6 py-3.5">
          <div className="flex items-center gap-3">
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-gradient-to-br from-cyan-400 to-indigo-500 text-slate-950 text-sm font-bold shadow shadow-cyan-500/20">
              EL
            </div>
            <div>
              <div className="flex items-center gap-2">
                <span className="text-sm sm:text-base font-bold text-white tracking-tight">
                  Entrelinks <span className="text-cyan-400">Academy</span>
                </span>
                <span className="inline-flex items-center gap-1 rounded-full border border-emerald-500/30 bg-emerald-950/30 px-2 py-0.5 font-mono text-[10px] font-medium text-emerald-300">
                  <Lock className="h-2.5 w-2.5" />
                  AES-256 • Rev #{snapshot.vaultRevision}
                </span>
              </div>
              <p className="text-[11px] text-slate-400 hidden sm:block">
                {user.role === 'admin'
                  ? 'Gestão Corporativa 100% GitHub'
                  : `Setor: ${userDept?.name || 'Geral'}`}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2.5">
            <button
              onClick={() => setGithubModalOpen(true)}
              className={`inline-flex items-center gap-1.5 rounded-xl border px-3 py-2 text-xs font-semibold transition ${
                user.role === 'admin'
                  ? 'border-cyan-500/40 bg-cyan-500/10 text-cyan-300 hover:bg-cyan-500/20'
                  : 'border-slate-700 bg-slate-900 text-slate-200 hover:border-cyan-500/40'
              }`}
            >
              {user.role === 'admin' ? (
                <>
                  <Github className="h-3.5 w-3.5 text-cyan-400" />
                  Sincronizar GitHub
                </>
              ) : (
                <>
                  <Share2 className="h-3.5 w-3.5 text-cyan-400" />
                  Exportar / Sincronizar
                </>
              )}
            </button>

            {user.role === 'admin' && (
              <div className="flex rounded-xl border border-slate-800 bg-slate-900 p-1">
                <button
                  onClick={() => setAdminViewMode('admin')}
                  className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold transition ${
                    adminViewMode === 'admin'
                      ? 'bg-cyan-500 text-slate-950'
                      : 'text-slate-400 hover:text-white'
                  }`}
                >
                  <Shield className="h-3.5 w-3.5" />
                  <span className="hidden sm:inline">Painel Admin</span>
                </button>
                <button
                  onClick={() => setAdminViewMode('student')}
                  className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold transition ${
                    adminViewMode === 'student'
                      ? 'bg-cyan-500 text-slate-950'
                      : 'text-slate-400 hover:text-white'
                  }`}
                >
                  <GraduationCap className="h-3.5 w-3.5" />
                  <span className="hidden sm:inline">Visão Aluno</span>
                </button>
              </div>
            )}

            <div className="hidden lg:block text-right pl-1">
              <div className="text-xs font-semibold text-white">{user.fullName}</div>
              <div className="text-[11px] text-slate-400">
                {user.jobTitle || (user.role === 'admin' ? 'Administrador' : 'Colaborador')}
              </div>
            </div>

            <button
              onClick={handleSignOut}
              className="inline-flex items-center gap-1.5 rounded-xl border border-slate-800 bg-slate-900 px-3 py-2 text-xs font-medium text-slate-300 hover:border-rose-500/40 hover:text-rose-300 transition"
              title="Sair da conta"
            >
              <LogOut className="h-4 w-4" />
            </button>
          </div>
        </div>
      </header>

      <main className="flex-1">
        {user.role === 'admin' && adminViewMode === 'admin' ? (
          <AdminWorkspace
            currentUser={user}
            snapshot={snapshot}
            onRefresh={() => refreshData(user)}
          />
        ) : (
          <EmployeeWorkspace
            user={user}
            snapshot={snapshot}
            onRefresh={() => refreshData(user)}
          />
        )}
      </main>

      <GitHubSyncModal
        open={githubModalOpen}
        user={user}
        vaultRevision={snapshot.vaultRevision}
        onClose={() => setGithubModalOpen(false)}
        onSynced={() => refreshData(user)}
      />
    </div>
  );
};

export default App;
