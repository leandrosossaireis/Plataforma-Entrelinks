import React, { useState } from 'react';
import { Database, CheckCircle2, X, Unplug, ShieldCheck } from 'lucide-react';
import {
  clearRuntimeSupabaseConfig,
  getSupabaseConfig,
  saveRuntimeSupabaseConfig,
} from '../lib/supabase';

interface SupabaseConfigModalProps {
  open: boolean;
  onClose: () => void;
  onChanged: () => void;
}

export const SupabaseConfigModal: React.FC<SupabaseConfigModalProps> = ({
  open,
  onClose,
  onChanged,
}) => {
  const current = getSupabaseConfig();
  const [url, setUrl] = useState(current.url);
  const [anonKey, setAnonKey] = useState(current.anonKey);
  const [error, setError] = useState('');

  if (!open) return null;

  const handleSave = (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    if (!url.trim().startsWith('https://') || !anonKey.trim()) {
      setError('Informe a Project URL (https://...) e a chave pública anon/publishable do Supabase.');
      return;
    }
    saveRuntimeSupabaseConfig(url, anonKey);
    onChanged();
    onClose();
  };

  const handleDisconnect = () => {
    clearRuntimeSupabaseConfig();
    setUrl('');
    setAnonKey('');
    onChanged();
    onClose();
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/80 backdrop-blur-sm p-4">
      <div className="w-full max-w-xl rounded-2xl border border-slate-800 bg-slate-900 shadow-2xl overflow-hidden">
        <div className="flex items-center justify-between border-b border-slate-800 px-6 py-4">
          <div className="flex items-center gap-2.5">
            <div className="rounded-lg bg-cyan-500/10 p-2 text-cyan-400 border border-cyan-500/20">
              <Database className="h-5 w-5" />
            </div>
            <div>
              <h2 className="text-base font-semibold text-white">Conexão com Banco Supabase</h2>
              <p className="text-xs text-slate-400">
                Sincronização em nuvem gratuita para o GitHub Pages
              </p>
            </div>
          </div>
          <button
            onClick={onClose}
            className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-800 hover:text-white"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="p-6 space-y-5 max-h-[82vh] overflow-y-auto">
          <div className="rounded-xl border border-slate-800 bg-slate-950/70 p-4 text-xs text-slate-300 space-y-2">
            <div className="font-semibold text-slate-100 flex items-center gap-1.5">
              <ShieldCheck className="h-4 w-4 text-cyan-400" />
              Passo a passo rápido (2 minutos):
            </div>
            <ol className="list-decimal pl-4 space-y-1.5 text-slate-400">
              <li>
                Crie um projeto gratuito em <span className="text-slate-200">supabase.com</span>.
              </li>
              <li>
                Abra o <strong className="text-slate-200">SQL Editor</strong> no Supabase, cole todo o
                conteúdo do arquivo <code className="text-cyan-300">supabase/schema.sql</code> do
                repositório e clique em <strong className="text-slate-200">Run</strong>.
              </li>
              <li>
                Em <strong className="text-slate-200">Authentication → Providers → Email</strong>,
                desative <em>Confirm email</em> caso queira login imediato no convite.
              </li>
              <li>
                Para fixar para todos os funcionários no GitHub Pages, adicione{' '}
                <code className="text-cyan-300">VITE_SUPABASE_URL</code> e{' '}
                <code className="text-cyan-300">VITE_SUPABASE_ANON_KEY</code> em{' '}
                <strong className="text-slate-200">Settings → Secrets and variables → Actions</strong>{' '}
                do repositório GitHub — ou cole abaixo para testar neste navegador agora.
              </li>
            </ol>
          </div>

          {current.source === 'env' ? (
            <div className="rounded-xl border border-emerald-500/30 bg-emerald-950/20 p-4 text-sm text-emerald-200 flex items-center gap-3">
              <CheckCircle2 className="h-5 w-5 text-emerald-400 shrink-0" />
              <div>
                Conectado globalmente via variáveis de ambiente do build (
                <code className="font-mono text-xs">{current.url}</code>).
              </div>
            </div>
          ) : (
            <form onSubmit={handleSave} className="space-y-4">
              <div>
                <label className="block text-xs font-medium text-slate-300 mb-1.5">
                  Supabase Project URL
                </label>
                <input
                  type="url"
                  value={url}
                  onChange={(e) => setUrl(e.target.value)}
                  placeholder="https://xxxxxxxxxxxx.supabase.co"
                  className="w-full rounded-xl border border-slate-700 bg-slate-950 px-3.5 py-2.5 text-sm text-white placeholder-slate-500 focus:border-cyan-500 focus:outline-none"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-300 mb-1.5">
                  Supabase Anon / Publishable Key
                </label>
                <textarea
                  rows={3}
                  value={anonKey}
                  onChange={(e) => setAnonKey(e.target.value)}
                  placeholder="eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9..."
                  className="w-full rounded-xl border border-slate-700 bg-slate-950 px-3.5 py-2.5 font-mono text-xs text-white placeholder-slate-500 focus:border-cyan-500 focus:outline-none"
                />
              </div>

              {error && (
                <div className="rounded-lg border border-rose-500/30 bg-rose-950/30 px-3.5 py-2 text-xs text-rose-300">
                  {error}
                </div>
              )}

              <div className="flex items-center justify-between pt-2 gap-3">
                {current.source === 'runtime' ? (
                  <button
                    type="button"
                    onClick={handleDisconnect}
                    className="inline-flex items-center gap-1.5 rounded-xl border border-slate-700 px-3.5 py-2 text-xs font-medium text-slate-300 hover:bg-slate-800"
                  >
                    <Unplug className="h-3.5 w-3.5" />
                    Voltar ao Modo Local
                  </button>
                ) : (
                  <span className="text-xs text-slate-500">
                    Modo atual: Demonstração Local Persistente
                  </span>
                )}

                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={onClose}
                    className="rounded-xl px-4 py-2 text-xs font-medium text-slate-400 hover:text-white"
                  >
                    Cancelar
                  </button>
                  <button
                    type="submit"
                    className="rounded-xl bg-cyan-500 px-4 py-2 text-xs font-semibold text-slate-950 hover:bg-cyan-400 transition"
                  >
                    Salvar e Conectar
                  </button>
                </div>
              </div>
            </form>
          )}
        </div>
      </div>
    </div>
  );
};
