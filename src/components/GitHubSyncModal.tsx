import React, { useEffect, useState } from 'react';
import {
  Github,
  Lock,
  UploadCloud,
  RefreshCw,
  Download,
  Upload,
  Copy,
  CheckCircle2,
  X,
  AlertCircle,
  ExternalLink,
  KeyRound,
} from 'lucide-react';
import { UserProfile } from '../types/domain';
import { githubVault } from '../services/githubVault';
import { dataService } from '../services/dataService';

interface GitHubSyncModalProps {
  open: boolean;
  user: UserProfile | null;
  vaultRevision: number;
  onClose: () => void;
  onSynced: () => Promise<void>;
}

export const GitHubSyncModal: React.FC<GitHubSyncModalProps> = ({
  open,
  user,
  vaultRevision,
  onClose,
  onSynced,
}) => {
  const isAdmin = user?.role === 'admin';

  const [owner, setOwner] = useState('leandrosossaireis');
  const [repo, setRepo] = useState('Plataforma-Entrelinks');
  const [branch, setBranch] = useState('main');
  const [token, setToken] = useState('');
  const [hasSavedToken, setHasSavedToken] = useState(false);

  const [importText, setImportText] = useState('');
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  const [commitUrl, setCommitUrl] = useState('');
  const [error, setError] = useState('');
  const [copiedPacket, setCopiedPacket] = useState(false);

  useEffect(() => {
    if (!open) return;
    setMessage('');
    setError('');
    setCommitUrl('');
    githubVault.getConfig().then((cfg) => {
      setOwner(cfg.owner);
      setRepo(cfg.repo);
      setBranch(cfg.branch);
      setToken(cfg.token);
      setHasSavedToken(Boolean(cfg.token));
    });
  }, [open]);

  if (!open) return null;

  const handleSaveToken = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setMessage('');
    try {
      await githubVault.saveConfig({ owner, repo, branch, token });
      setHasSavedToken(Boolean(token.trim()));
      setMessage('Configuração do GitHub salva com criptografia AES-256-GCM neste navegador.');
      await onSynced();
    } catch (err: any) {
      setError(err?.message || 'Erro ao salvar token.');
    }
  };

  const handlePublishToGitHub = async () => {
    setError('');
    setMessage('');
    setCommitUrl('');
    setBusy(true);
    try {
      if (token.trim()) {
        await githubVault.saveConfig({ owner, repo, branch, token });
        setHasSavedToken(true);
      }
      const res = await dataService.publishVaultToGitHub(
        `chore(vault): atualizar cursos, convites e progresso (rev #${vaultRevision + 1})`
      );
      setCommitUrl(res.commitUrl);
      setMessage(
        `Cofre criptografado publicado no GitHub (Revisão #${res.vaultRevision})! O GitHub Pages atualizará em instantes.`
      );
      await onSynced();
    } catch (err: any) {
      setError(err?.message || 'Falha ao publicar no GitHub.');
    } finally {
      setBusy(false);
    }
  };

  const handlePullFromGitHub = async () => {
    setError('');
    setMessage('');
    setBusy(true);
    try {
      const res = await dataService.syncFromGitHub(Boolean(isAdmin));
      await onSynced();
      setMessage(
        res.updated
          ? `Dados sincronizados do GitHub (Revisão #${res.revision}).`
          : `Você já está na revisão mais recente publicada no GitHub (#${res.revision}).`
      );
    } catch (err: any) {
      setError(err?.message || 'Erro ao buscar dados do GitHub.');
    } finally {
      setBusy(false);
    }
  };

  const handleDownloadFullVault = async () => {
    setError('');
    try {
      const envelope = await dataService.exportEncryptedVaultEnvelope();
      const blob = new Blob([envelope], { type: 'text/plain;charset=utf-8' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = 'entrelinks.vault';
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      URL.revokeObjectURL(url);
      setMessage('Arquivo entrelinks.vault baixado (para public/data/entrelinks.vault).');
    } catch (err: any) {
      setError(err?.message || 'Erro ao exportar cofre.');
    }
  };

  const handleExportEmployeeProgress = async (mode: 'copy' | 'download') => {
    if (!user) return;
    setError('');
    try {
      const { filename, envelope } = await dataService.exportEmployeeProgressEnvelope(user.id);
      if (mode === 'copy') {
        await navigator.clipboard.writeText(envelope);
        setCopiedPacket(true);
        setTimeout(() => setCopiedPacket(false), 2500);
        setMessage('Código criptografado copiado! Envie ao Administrador para registrar suas notas.');
      } else {
        const blob = new Blob([envelope], { type: 'text/plain;charset=utf-8' });
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = filename;
        document.body.appendChild(a);
        a.click();
        document.body.removeChild(a);
        URL.revokeObjectURL(url);
        setMessage(`Pacote criptografado ${filename} baixado.`);
      }
    } catch (err: any) {
      setError(err?.message || 'Erro ao gerar comprovante criptografado.');
    }
  };

  const handleImportCode = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!importText.trim()) return;
    setError('');
    setMessage('');
    setBusy(true);
    try {
      const msg = await dataService.importEncryptedEnvelope(importText.trim());
      setImportText('');
      await onSynced();
      setMessage(msg);
    } catch (err: any) {
      setError(err?.message || 'Pacote inválido ou adulterado.');
    } finally {
      setBusy(false);
    }
  };

  const handleImportFiles = async (files: FileList | null) => {
    if (!files || files.length === 0) return;
    setError('');
    setMessage('');
    setBusy(true);
    try {
      let count = 0;
      for (const file of Array.from(files)) {
        const text = await file.text();
        await dataService.importEncryptedEnvelope(text.trim());
        count += 1;
      }
      await onSynced();
      setMessage(`${count} pacote(s) criptografado(s) validado(s) e importado(s) com sucesso.`);
    } catch (err: any) {
      setError(err?.message || 'Erro ao importar arquivo criptografado.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/80 backdrop-blur-sm p-4">
      <div className="w-full max-w-2xl rounded-2xl border border-slate-800 bg-slate-900 shadow-2xl overflow-hidden">
        <div className="flex items-center justify-between border-b border-slate-800 px-6 py-4">
          <div className="flex items-center gap-3">
            <div className="rounded-xl bg-cyan-500/10 p-2 text-cyan-400 border border-cyan-500/20">
              <Github className="h-5 w-5" />
            </div>
            <div>
              <h2 className="text-base font-bold text-white flex items-center gap-2">
                Cofre Criptografado GitHub
                <span className="inline-flex items-center gap-1 rounded-full bg-emerald-500/10 border border-emerald-500/30 px-2 py-0.5 font-mono text-[10px] text-emerald-300">
                  <Lock className="h-2.5 w-2.5" /> AES-256-GCM • Rev #{vaultRevision}
                </span>
              </h2>
              <p className="text-xs text-slate-400">
                100% hospedado e criptografado em {owner}/{repo} (sem banco externo)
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

        <div className="p-6 space-y-6 max-h-[82vh] overflow-y-auto">
          {message && (
            <div className="rounded-xl border border-emerald-500/30 bg-emerald-950/30 p-3.5 text-xs text-emerald-200 flex items-start justify-between gap-3">
              <div className="flex items-start gap-2">
                <CheckCircle2 className="h-4 w-4 text-emerald-400 shrink-0 mt-0.5" />
                <span>{message}</span>
              </div>
              {commitUrl && (
                <a
                  href={commitUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1 shrink-0 font-semibold text-cyan-300 hover:underline"
                >
                  Ver Commit <ExternalLink className="h-3 w-3" />
                </a>
              )}
            </div>
          )}

          {error && (
            <div className="rounded-xl border border-rose-500/30 bg-rose-950/30 p-3.5 text-xs text-rose-200 flex items-start gap-2">
              <AlertCircle className="h-4 w-4 text-rose-400 shrink-0 mt-0.5" />
              <span>{error}</span>
            </div>
          )}

          {/* AÇÃO RÁPIDA: BUSCAR ATUALIZAÇÕES PUBLICADAS NO GITHUB */}
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-800 bg-slate-950/75 p-4">
            <div>
              <div className="text-xs font-semibold text-white">
                Buscar Cursos e Correções Publicadas no GitHub
              </div>
              <div className="text-[11px] text-slate-400">
                Sincroniza o cofre <code className="text-cyan-300">entrelinks.vault</code> mais
                recente do repositório.
              </div>
            </div>
            <button
              type="button"
              disabled={busy}
              onClick={handlePullFromGitHub}
              className="inline-flex items-center gap-1.5 rounded-xl border border-slate-700 bg-slate-800 px-3.5 py-2 text-xs font-semibold text-white hover:bg-slate-700 transition"
            >
              <RefreshCw className={`h-3.5 w-3.5 text-cyan-400 ${busy ? 'animate-spin' : ''}`} />
              Atualizar do GitHub
            </button>
          </div>

          {/* SEÇÃO EXCLUSIVA DO FUNCIONÁRIO: EXPORTAR PROGRESSO CRIPTOGRAFADO */}
          {user && !isAdmin && (
            <div className="rounded-xl border border-cyan-500/25 bg-cyan-950/15 p-4 space-y-3">
              <div>
                <div className="text-xs font-bold text-white">
                  Enviar Meu Progresso ao Administrador (Pacote Criptografado .elk)
                </div>
                <p className="text-[11px] text-slate-400 mt-0.5">
                  Gera um pacote assinado com AES-256-GCM contendo suas notas e atividades
                  dissertativas para o Admin importar no painel dele.
                </p>
              </div>
              <div className="flex flex-wrap gap-2.5">
                <button
                  type="button"
                  onClick={() => handleExportEmployeeProgress('copy')}
                  className="inline-flex items-center gap-1.5 rounded-xl bg-cyan-500 px-4 py-2 text-xs font-semibold text-slate-950 hover:bg-cyan-400 transition"
                >
                  <Copy className="h-3.5 w-3.5" />
                  {copiedPacket ? 'Código Copiado!' : 'Copiar Código de Progresso'}
                </button>
                <button
                  type="button"
                  onClick={() => handleExportEmployeeProgress('download')}
                  className="inline-flex items-center gap-1.5 rounded-xl border border-slate-700 bg-slate-800 px-4 py-2 text-xs font-semibold text-slate-200 hover:bg-slate-700 transition"
                >
                  <Download className="h-3.5 w-3.5 text-cyan-400" />
                  Baixar Arquivo .elk
                </button>
              </div>
            </div>
          )}

          {/* SEÇÃO DO ADMIN: PUBLICAR DIRETO NO GITHUB */}
          {(isAdmin || !user) && (
            <div className="rounded-xl border border-slate-800 bg-slate-950/75 p-4 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h3 className="text-xs font-bold text-white flex items-center gap-1.5">
                    <KeyRound className="h-3.5 w-3.5 text-cyan-400" />
                    Publicação Direta no Repositório GitHub (1 Clique)
                  </h3>
                  <p className="text-[11px] text-slate-400 mt-0.5">
                    Com um Fine-Grained Token do GitHub (permissão <em>Contents: Read & Write</em>{' '}
                    no repo), o painel grava <code className="text-cyan-300">entrelinks.vault</code>{' '}
                    direto no branch <code className="text-cyan-300">{branch}</code>.
                  </p>
                </div>
                {hasSavedToken && (
                  <button
                    type="button"
                    onClick={() => {
                      githubVault.clearConfig();
                      setToken('');
                      setHasSavedToken(false);
                      onSynced();
                    }}
                    className="text-[11px] text-rose-400 hover:underline"
                  >
                    Remover token salvo
                  </button>
                )}
              </div>

              <form onSubmit={handleSaveToken} className="space-y-3">
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                  <input
                    type="text"
                    value={owner}
                    onChange={(e) => setOwner(e.target.value)}
                    placeholder="Owner"
                    className="rounded-xl border border-slate-800 bg-slate-900 px-3 py-2 text-xs text-white focus:border-cyan-500 focus:outline-none"
                  />
                  <input
                    type="text"
                    value={repo}
                    onChange={(e) => setRepo(e.target.value)}
                    placeholder="Repositório"
                    className="rounded-xl border border-slate-800 bg-slate-900 px-3 py-2 text-xs text-white focus:border-cyan-500 focus:outline-none"
                  />
                  <input
                    type="text"
                    value={branch}
                    onChange={(e) => setBranch(e.target.value)}
                    placeholder="Branch"
                    className="rounded-xl border border-slate-800 bg-slate-900 px-3 py-2 text-xs text-white focus:border-cyan-500 focus:outline-none"
                  />
                </div>

                <div className="flex gap-2">
                  <input
                    type="password"
                    value={token}
                    onChange={(e) => setToken(e.target.value)}
                    placeholder="github_pat_... (salvo criptografado apenas no seu navegador)"
                    className="flex-1 rounded-xl border border-slate-700 bg-slate-900 px-3.5 py-2 font-mono text-xs text-white placeholder-slate-500 focus:border-cyan-500 focus:outline-none"
                  />
                  <button
                    type="submit"
                    className="rounded-xl border border-slate-700 bg-slate-800 px-3.5 py-2 text-xs font-semibold text-slate-200 hover:bg-slate-700"
                  >
                    Salvar Token
                  </button>
                </div>
              </form>

              {isAdmin && (
                <div className="flex flex-wrap items-center justify-between gap-2.5 pt-2 border-t border-slate-800">
                  <button
                    type="button"
                    onClick={handleDownloadFullVault}
                    className="inline-flex items-center gap-1.5 rounded-xl border border-slate-700 bg-slate-900 px-3.5 py-2 text-xs font-medium text-slate-300 hover:text-white"
                  >
                    <Download className="h-3.5 w-3.5 text-indigo-400" />
                    Baixar entrelinks.vault
                  </button>

                  <button
                    type="button"
                    disabled={busy || (!token.trim() && !hasSavedToken)}
                    onClick={handlePublishToGitHub}
                    className="inline-flex items-center gap-2 rounded-xl bg-gradient-to-r from-cyan-500 to-indigo-500 px-5 py-2.5 text-xs font-bold text-slate-950 hover:from-cyan-400 hover:to-indigo-400 transition disabled:opacity-40"
                  >
                    <UploadCloud className="h-4 w-4" />
                    {busy ? 'Publicando no GitHub...' : 'Publicar Alterações no GitHub Agora'}
                  </button>
                </div>
              )}
            </div>
          )}

          {/* IMPORTAÇÃO DE PACOTE CRIPTOGRAFADO (.elk ou código ELK1.) */}
          <div className="rounded-xl border border-slate-800 bg-slate-950/75 p-4 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h3 className="text-xs font-bold text-white">
                  {isAdmin
                    ? 'Importar Progresso de Funcionários (.elk ou Código ELK1.)'
                    : 'Importar Pacote Criptografado'}
                </h3>
                <p className="text-[11px] text-slate-400">
                  Cole o código <code className="text-cyan-300">ELK1...</code> ou selecione arquivos{' '}
                  <code className="text-cyan-300">.elk</code> /{' '}
                  <code className="text-cyan-300">.vault</code>.
                </p>
              </div>

              <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-xl border border-slate-700 bg-slate-800 px-3 py-1.5 text-xs font-semibold text-slate-200 hover:bg-slate-700">
                <Upload className="h-3.5 w-3.5 text-cyan-400" />
                Selecionar Arquivo(s)
                <input
                  type="file"
                  multiple
                  accept=".elk,.vault,.txt"
                  className="hidden"
                  onChange={(e) => handleImportFiles(e.target.files)}
                />
              </label>
            </div>

            <form onSubmit={handleImportCode} className="flex gap-2">
              <input
                type="text"
                value={importText}
                onChange={(e) => setImportText(e.target.value)}
                placeholder="Cole aqui o código ELK1...."
                className="flex-1 rounded-xl border border-slate-700 bg-slate-900 px-3.5 py-2 font-mono text-xs text-white placeholder-slate-500 focus:border-cyan-500 focus:outline-none"
              />
              <button
                type="submit"
                disabled={busy || !importText.trim()}
                className="rounded-xl bg-cyan-500 px-4 py-2 text-xs font-semibold text-slate-950 hover:bg-cyan-400 disabled:opacity-40"
              >
                Importar
              </button>
            </form>
          </div>
        </div>
      </div>
    </div>
  );
};
