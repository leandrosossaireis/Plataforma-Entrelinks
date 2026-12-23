import React, { useEffect, useState } from 'react';
import {
  KeyRound,
  LogIn,
  UserPlus,
  Database,
  CheckCircle2,
  AlertCircle,
  Sparkles,
  Building2,
} from 'lucide-react';
import { dataService } from '../services/dataService';
import { RegistrationCheckResult, UserProfile } from '../types/domain';

interface AuthScreenProps {
  initialInviteCode?: string;
  onAuthenticated: (user: UserProfile) => void;
  onOpenSupabaseModal: () => void;
}

export const AuthScreen: React.FC<AuthScreenProps> = ({
  initialInviteCode,
  onAuthenticated,
  onOpenSupabaseModal,
}) => {
  const mode = dataService.getMode();
  const [tab, setTab] = useState<'login' | 'invite'>(initialInviteCode ? 'invite' : 'login');

  // Login state
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');

  // Invite / Registration state
  const [inviteCode, setInviteCode] = useState(initialInviteCode || '');
  const [inviteInfo, setInviteInfo] = useState<RegistrationCheckResult | null>(null);
  const [fullName, setFullName] = useState('');
  const [regEmail, setRegEmail] = useState('');
  const [regPassword, setRegPassword] = useState('');

  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  useEffect(() => {
    if (tab === 'invite') {
      validateCurrentCode(inviteCode);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tab, mode]);

  const validateCurrentCode = async (codeToTest: string) => {
    try {
      const res = await dataService.checkInviteCode(codeToTest);
      setInviteInfo(res);
      if (res.suggestedName && !fullName) setFullName(res.suggestedName);
      if (res.suggestedEmail && !regEmail) setRegEmail(res.suggestedEmail);
    } catch (err: any) {
      setInviteInfo({
        canRegister: false,
        isFirstAdmin: false,
        message: err?.message || 'Erro ao verificar convite.',
      });
    }
  };

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setNotice('');
    setLoading(true);
    try {
      const user = await dataService.signIn(email, password);
      onAuthenticated(user);
    } catch (err: any) {
      setError(err?.message || 'Falha ao entrar.');
    } finally {
      setLoading(false);
    }
  };

  const handleRegister = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setNotice('');
    setLoading(true);
    try {
      const user = await dataService.signUpWithInvite({
        email: regEmail,
        password: regPassword,
        fullName,
        inviteCode,
      });
      onAuthenticated(user);
    } catch (err: any) {
      const msg = err?.message || 'Não foi possível concluir o cadastro.';
      if (msg.includes('Conta criada!')) {
        setNotice(msg);
        setTab('login');
        setEmail(regEmail);
      } else {
        setError(msg);
      }
    } finally {
      setLoading(false);
    }
  };

  const handleQuickDemo = async (demoEmail: string) => {
    setError('');
    setLoading(true);
    try {
      const user = await dataService.quickLocalLogin(demoEmail);
      onAuthenticated(user);
    } catch (err: any) {
      setError(err?.message || 'Erro no acesso rápido.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen bg-slate-950 text-slate-100 flex flex-col justify-between relative overflow-hidden">
      {/* Background subtle grid glow */}
      <div className="pointer-events-none absolute inset-0 bg-[radial-gradient(ellipse_at_top,_var(--tw-gradient-stops))] from-cyan-900/20 via-slate-950 to-slate-950" />

      <header className="relative z-10 mx-auto flex w-full max-w-6xl items-center justify-between px-6 py-5">
        <div className="flex items-center gap-3">
          <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-gradient-to-br from-cyan-400 to-indigo-500 text-slate-950 font-bold shadow-lg shadow-cyan-500/20">
            EL
          </div>
          <div>
            <span className="text-base font-bold tracking-tight text-white">
              Entrelinks <span className="text-cyan-400">Academy</span>
            </span>
            <p className="text-xs text-slate-400">Capacitação & Progresso Corporativo</p>
          </div>
        </div>

        <button
          onClick={onOpenSupabaseModal}
          className={`inline-flex items-center gap-2 rounded-xl border px-3.5 py-2 text-xs font-medium transition ${
            mode === 'supabase'
              ? 'border-emerald-500/30 bg-emerald-950/30 text-emerald-300 hover:bg-emerald-950/50'
              : 'border-slate-800 bg-slate-900/80 text-slate-300 hover:border-cyan-500/40 hover:text-white'
          }`}
        >
          <Database className="h-3.5 w-3.5" />
          {mode === 'supabase' ? 'Supabase Conectado' : 'Conectar Supabase'}
        </button>
      </header>

      <main className="relative z-10 mx-auto flex w-full max-w-md flex-col justify-center px-4 py-8">
        <div className="rounded-2xl border border-slate-800/90 bg-slate-900/85 p-6 sm:p-8 shadow-2xl backdrop-blur">
          <div className="mb-6">
            <h1 className="text-xl font-bold text-white">Acesso à Plataforma</h1>
            <p className="mt-1 text-xs text-slate-400">
              Ambiente interno de treinamentos, atividades e acompanhamento por setor.
            </p>
          </div>

          <div className="mb-6 grid grid-cols-2 rounded-xl bg-slate-950 p-1 border border-slate-800">
            <button
              type="button"
              onClick={() => {
                setTab('login');
                setError('');
              }}
              className={`flex items-center justify-center gap-2 rounded-lg py-2 text-xs font-semibold transition ${
                tab === 'login'
                  ? 'bg-slate-800 text-white shadow'
                  : 'text-slate-400 hover:text-slate-200'
              }`}
            >
              <LogIn className="h-3.5 w-3.5" />
              Entrar
            </button>
            <button
              type="button"
              onClick={() => {
                setTab('invite');
                setError('');
              }}
              className={`flex items-center justify-center gap-2 rounded-lg py-2 text-xs font-semibold transition ${
                tab === 'invite'
                  ? 'bg-slate-800 text-white shadow'
                  : 'text-slate-400 hover:text-slate-200'
              }`}
            >
              <UserPlus className="h-3.5 w-3.5" />
              Ativar Convite
            </button>
          </div>

          {notice && (
            <div className="mb-4 rounded-xl border border-emerald-500/30 bg-emerald-950/30 p-3 text-xs text-emerald-200 flex items-start gap-2">
              <CheckCircle2 className="h-4 w-4 text-emerald-400 shrink-0 mt-0.5" />
              <span>{notice}</span>
            </div>
          )}

          {error && (
            <div className="mb-4 rounded-xl border border-rose-500/30 bg-rose-950/30 p-3 text-xs text-rose-200 flex items-start gap-2">
              <AlertCircle className="h-4 w-4 text-rose-400 shrink-0 mt-0.5" />
              <span>{error}</span>
            </div>
          )}

          {tab === 'login' ? (
            <form onSubmit={handleLogin} className="space-y-4">
              <div>
                <label className="block text-xs font-medium text-slate-300 mb-1.5">
                  E-mail corporativo
                </label>
                <input
                  type="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="nome@entrelinks.com.br"
                  className="w-full rounded-xl border border-slate-700 bg-slate-950 px-3.5 py-2.5 text-sm text-white placeholder-slate-500 focus:border-cyan-500 focus:outline-none"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-300 mb-1.5">Senha</label>
                <input
                  type="password"
                  required
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="••••••••"
                  className="w-full rounded-xl border border-slate-700 bg-slate-950 px-3.5 py-2.5 text-sm text-white placeholder-slate-500 focus:border-cyan-500 focus:outline-none"
                />
              </div>

              <button
                type="submit"
                disabled={loading}
                className="w-full rounded-xl bg-gradient-to-r from-cyan-500 to-indigo-500 py-2.5 text-sm font-semibold text-slate-950 hover:from-cyan-400 hover:to-indigo-400 transition disabled:opacity-50"
              >
                {loading ? 'Autenticando...' : 'Entrar na Plataforma'}
              </button>
            </form>
          ) : (
            <form onSubmit={handleRegister} className="space-y-4">
              {!inviteInfo?.isFirstAdmin && (
                <div>
                  <label className="block text-xs font-medium text-slate-300 mb-1.5">
                    Código de Convite do Administrador
                  </label>
                  <div className="flex gap-2">
                    <div className="relative flex-1">
                      <KeyRound className="h-4 w-4 text-slate-500 absolute left-3 top-3" />
                      <input
                        type="text"
                        value={inviteCode}
                        onChange={(e) => setInviteCode(e.target.value.toUpperCase())}
                        onBlur={() => validateCurrentCode(inviteCode)}
                        placeholder="Ex: ENTRELINKS-2026"
                        className="w-full rounded-xl border border-slate-700 bg-slate-950 pl-9 pr-3 py-2.5 font-mono text-xs uppercase text-white placeholder-slate-500 focus:border-cyan-500 focus:outline-none"
                      />
                    </div>
                    <button
                      type="button"
                      onClick={() => validateCurrentCode(inviteCode)}
                      className="rounded-xl border border-slate-700 bg-slate-800 px-3 text-xs font-medium text-slate-200 hover:bg-slate-700"
                    >
                      Validar
                    </button>
                  </div>
                </div>
              )}

              {inviteInfo && (
                <div
                  className={`rounded-xl border p-3 text-xs ${
                    inviteInfo.canRegister
                      ? 'border-cyan-500/30 bg-cyan-950/20 text-cyan-200'
                      : 'border-amber-500/30 bg-amber-950/20 text-amber-200'
                  }`}
                >
                  {inviteInfo.isFirstAdmin ? (
                    <p className="font-medium">
                      Primeiro cadastro detectado: sua conta será criada automaticamente como{' '}
                      <strong>Administrador Geral</strong>.
                    </p>
                  ) : inviteInfo.canRegister ? (
                    <div className="space-y-1">
                      <div className="font-semibold text-cyan-300 flex items-center gap-1.5">
                        <CheckCircle2 className="h-3.5 w-3.5" />
                        Convite validado!
                      </div>
                      <div className="flex flex-wrap gap-2 pt-0.5 text-slate-300">
                        <span className="inline-flex items-center gap-1 rounded bg-slate-900 px-2 py-0.5 border border-slate-800">
                          <Building2 className="h-3 w-3 text-cyan-400" />
                          Setor: {inviteInfo.departmentName || 'Geral'}
                        </span>
                        {inviteInfo.jobTitle && (
                          <span className="rounded bg-slate-900 px-2 py-0.5 border border-slate-800">
                            Cargo: {inviteInfo.jobTitle}
                          </span>
                        )}
                      </div>
                    </div>
                  ) : (
                    <span>{inviteInfo.message}</span>
                  )}
                </div>
              )}

              <div>
                <label className="block text-xs font-medium text-slate-300 mb-1.5">
                  Seu nome completo
                </label>
                <input
                  type="text"
                  required
                  value={fullName}
                  onChange={(e) => setFullName(e.target.value)}
                  placeholder="Ex: Ana Paula Silva"
                  className="w-full rounded-xl border border-slate-700 bg-slate-950 px-3.5 py-2.5 text-sm text-white placeholder-slate-500 focus:border-cyan-500 focus:outline-none"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-300 mb-1.5">
                  E-mail corporativo
                </label>
                <input
                  type="email"
                  required
                  value={regEmail}
                  onChange={(e) => setRegEmail(e.target.value)}
                  placeholder="voce@entrelinks.com.br"
                  className="w-full rounded-xl border border-slate-700 bg-slate-950 px-3.5 py-2.5 text-sm text-white placeholder-slate-500 focus:border-cyan-500 focus:outline-none"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-300 mb-1.5">
                  Defina sua senha (mín. 6 caracteres)
                </label>
                <input
                  type="password"
                  required
                  minLength={6}
                  value={regPassword}
                  onChange={(e) => setRegPassword(e.target.value)}
                  placeholder="••••••••"
                  className="w-full rounded-xl border border-slate-700 bg-slate-950 px-3.5 py-2.5 text-sm text-white placeholder-slate-500 focus:border-cyan-500 focus:outline-none"
                />
              </div>

              <button
                type="submit"
                disabled={loading || Boolean(inviteInfo && !inviteInfo.canRegister)}
                className="w-full rounded-xl bg-gradient-to-r from-cyan-500 to-indigo-500 py-2.5 text-sm font-semibold text-slate-950 hover:from-cyan-400 hover:to-indigo-400 transition disabled:opacity-40"
              >
                {loading ? 'Criando cadastro...' : 'Concluir Cadastro e Entrar'}
              </button>
            </form>
          )}

          {mode === 'local' && (
            <div className="mt-6 pt-5 border-t border-slate-800/80">
              <div className="flex items-center justify-between mb-2.5">
                <span className="text-[11px] font-semibold uppercase tracking-wider text-cyan-400 flex items-center gap-1.5">
                  <Sparkles className="h-3.5 w-3.5" />
                  Acesso Rápido (Modo Local)
                </span>
                <span className="text-[11px] text-slate-500">Convite demo: ENTRELINKS-2026</span>
              </div>
              <div className="grid grid-cols-1 gap-2">
                {dataService.getLocalDemoAccounts().map((acc) => (
                  <button
                    key={acc.email}
                    type="button"
                    onClick={() => handleQuickDemo(acc.email)}
                    className="flex items-center justify-between rounded-xl border border-slate-800 bg-slate-950/70 px-3.5 py-2 text-left hover:border-cyan-500/40 hover:bg-slate-900 transition"
                  >
                    <div>
                      <div className="text-xs font-semibold text-slate-200">{acc.label}</div>
                      <div className="text-[11px] text-slate-400">{acc.role}</div>
                    </div>
                    <span className="text-[11px] font-mono text-cyan-400">Entrar →</span>
                  </button>
                ))}
              </div>
            </div>
          )}
        </div>
      </main>

      <footer className="relative z-10 py-4 text-center text-xs text-slate-600">
        Entrelinks • Plataforma Interna de Treinamento e Desenvolvimento
      </footer>
    </div>
  );
};
