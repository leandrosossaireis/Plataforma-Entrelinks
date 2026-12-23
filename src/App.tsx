import React, { useCallback, useEffect, useState } from 'react';
import {
  Database,
  LogOut,
  Shield,
  GraduationCap,
  RefreshCw,
} from 'lucide-react';
import { AppSnapshot, UserProfile } from './types/domain';
import { dataService } from './services/dataService';
import { AuthScreen } from './components/AuthScreen';
import { EmployeeWorkspace } from './components/EmployeeWorkspace';
import { AdminWorkspace } from './components/AdminWorkspace';
import { SupabaseConfigModal } from './components/SupabaseConfigModal';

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
  const [supabaseModalOpen, setSupabaseModalOpen] = useState(false);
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

  const refreshData = useCallback(async (activeUser?: UserProfile | null) => {
    const targetUser = activeUser ?? user;
    if (!targetUser) return;
    const snap = await dataService.loadSnapshot(targetUser);
    setSnapshot(snap);
  }, [user]);

  const bootstrap = useCallback(async () => {
    setBooting(true);
    try {
      const current = await dataService.getCurrentUser();
      setUser(current);
      if (current) {
        setAdminViewMode(current.role === 'admin' ? 'admin' : 'student');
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
        Carregando Entrelinks Academy...
      </div>
    );
  }

  if (!user || !snapshot) {
    return (
      <>
        <AuthScreen
          initialInviteCode={inviteFromUrl}
          onAuthenticated={handleAuthenticated}
          onOpenSupabaseModal={() => setSupabaseModalOpen(true)}
        />
        <SupabaseConfigModal
          open={supabaseModalOpen}
          onClose={() => setSupabaseModalOpen(false)}
          onChanged={bootstrap}
        />
      </>
    );
  }

  const userDept = snapshot.departments.find((d) => d.id === user.departmentId);

  return (
    <div className="min-h-screen bg-slate-950 text-slate-100 flex flex-col">
      {/* Barra Superior Global */}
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
                <button
                  onClick={() => setSupabaseModalOpen(true)}
                  className={`inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[10px] font-medium transition ${
                    snapshot.mode === 'supabase'
                      ? 'border-emerald-500/30 bg-emerald-950/40 text-emerald-300'
                      : 'border-slate-700 bg-slate-900 text-slate-400 hover:text-white'
                  }`}
                  title="Configurar conexão com banco Supabase"
                >
                  <Database className="h-3 w-3" />
                  {snapshot.mode === 'supabase' ? 'Supabase Cloud' : 'Modo Local'}
                </button>
              </div>
              <p className="text-[11px] text-slate-400 hidden sm:block">
                {user.role === 'admin'
                  ? 'Gestão de Treinamentos e Desempenho'
                  : `Setor: ${userDept?.name || 'Geral'}`}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-3">
            {/* Alternador de Visão para Administradores */}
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
                  Painel Admin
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
                  Visão Aluno
                </button>
              </div>
            )}

            <div className="hidden md:block text-right">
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
              <span className="hidden sm:inline">Sair</span>
            </button>
          </div>
        </div>
      </header>

      {/* Área Principal */}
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

      <SupabaseConfigModal
        open={supabaseModalOpen}
        onClose={() => setSupabaseModalOpen(false)}
        onChanged={bootstrap}
      />
    </div>
  );
};

export default App;
