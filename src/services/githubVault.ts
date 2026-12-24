import { decryptPayload, encryptPayload } from '../lib/crypto';
import { EncryptedVaultDatabase } from '../lib/seed';
import { EmployeeSyncPacket } from '../types/domain';

const GH_CONFIG_KEY = 'entrelinks_github_sync_cfg_v2';
const LOCAL_TOKEN_SECRET = 'Entrelinks-Local-Token-Guard::Browser-Only';

export interface GitHubRepoConfig {
  owner: string;
  repo: string;
  branch: string;
  token: string;
}

const DEFAULT_REPO = {
  owner: 'leandrosossaireis',
  repo: 'Plataforma-Entrelinks',
  branch: 'main',
};

function utf8ToBase64(str: string): string {
  const bytes = new TextEncoder().encode(str);
  let binary = '';
  for (let i = 0; i < bytes.length; i++) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary);
}

function base64ToUtf8(b64: string): string {
  const clean = b64.replace(/\s+/g, '');
  const binary = atob(clean);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return new TextDecoder().decode(bytes);
}

export const githubVault = {
  async getConfig(): Promise<GitHubRepoConfig> {
    try {
      const raw = localStorage.getItem(GH_CONFIG_KEY);
      if (raw) {
        const parsed = await decryptPayload<GitHubRepoConfig>(raw, LOCAL_TOKEN_SECRET);
        return {
          owner: parsed.owner || DEFAULT_REPO.owner,
          repo: parsed.repo || DEFAULT_REPO.repo,
          branch: parsed.branch || DEFAULT_REPO.branch,
          token: parsed.token || '',
        };
      }
    } catch {
      // fallback
    }
    return { ...DEFAULT_REPO, token: '' };
  },

  async hasToken(): Promise<boolean> {
    const cfg = await this.getConfig();
    return Boolean(cfg.token.trim());
  },

  async saveConfig(cfg: Partial<GitHubRepoConfig> & { token: string }): Promise<void> {
    const full: GitHubRepoConfig = {
      owner: (cfg.owner || DEFAULT_REPO.owner).trim(),
      repo: (cfg.repo || DEFAULT_REPO.repo).trim(),
      branch: (cfg.branch || DEFAULT_REPO.branch).trim(),
      token: cfg.token.trim(),
    };
    const encrypted = await encryptPayload(full, LOCAL_TOKEN_SECRET);
    localStorage.setItem(GH_CONFIG_KEY, encrypted);
  },

  clearConfig(): void {
    localStorage.removeItem(GH_CONFIG_KEY);
  },

  /**
   * Busca o cofre criptografado publicado no GitHub Pages (./data/entrelinks.vault)
   * ou direto do branch main do repositório público caso já exista atualização nova.
   */
  async fetchPublishedVault(): Promise<EncryptedVaultDatabase | null> {
    const cfg = await this.getConfig();
    const cacheBuster = Date.now();

    const candidateUrls: string[] = [];

    // Se houver token do GitHub configurado, lê direto da API oficial sem cache de CDN
    if (cfg.token) {
      try {
        const apiRes = await fetch(
          `https://api.github.com/repos/${cfg.owner}/${cfg.repo}/contents/public/data/entrelinks.vault?ref=${cfg.branch}`,
          {
            headers: {
              Accept: 'application/vnd.github+json',
              Authorization: `Bearer ${cfg.token}`,
            },
          }
        );
        if (apiRes.ok) {
          const json = await apiRes.json();
          if (json?.content) {
            const envelope = base64ToUtf8(json.content);
            return await decryptPayload<EncryptedVaultDatabase>(envelope);
          }
        }
      } catch {
        // continua para URLs estáticas
      }
    }

    candidateUrls.push(
      `https://raw.githubusercontent.com/${cfg.owner}/${cfg.repo}/${cfg.branch}/public/data/entrelinks.vault?t=${cacheBuster}`,
      `./data/entrelinks.vault?t=${cacheBuster}`
    );

    for (const url of candidateUrls) {
      try {
        const res = await fetch(url, { cache: 'no-store' });
        if (!res.ok) continue;
        const text = (await res.text()).trim();
        if (!text.startsWith('ELK1.')) continue;
        return await decryptPayload<EncryptedVaultDatabase>(text);
      } catch {
        // tenta próxima URL
      }
    }

    return null;
  },

  /**
   * Publica o banco criptografado inteiro (public/data/entrelinks.vault) direto no GitHub
   * usando a API REST oficial de Contents do GitHub.
   */
  async pushVaultToGitHub(
    db: EncryptedVaultDatabase,
    commitMessage = 'chore(data): atualizar cofre criptografado Entrelinks Academy'
  ): Promise<{ commitUrl: string; vaultRevision: number }> {
    const cfg = await this.getConfig();
    if (!cfg.token) {
      throw new Error('Configure um Token de Acesso do GitHub para publicar direto no repositório.');
    }

    const nextDb: EncryptedVaultDatabase = {
      ...db,
      vaultRevision: (db.vaultRevision || 1) + 1,
      updatedAt: new Date().toISOString(),
    };

    const encryptedEnvelope = await encryptPayload(nextDb);
    const filePath = 'public/data/entrelinks.vault';
    const endpoint = `https://api.github.com/repos/${cfg.owner}/${cfg.repo}/contents/${filePath}`;

    let currentSha: string | undefined;
    const getRes = await fetch(`${endpoint}?ref=${cfg.branch}`, {
      headers: {
        Accept: 'application/vnd.github+json',
        Authorization: `Bearer ${cfg.token}`,
      },
    });

    if (getRes.ok) {
      const existing = await getRes.json();
      currentSha = existing?.sha;
    }

    const putRes = await fetch(endpoint, {
      method: 'PUT',
      headers: {
        Accept: 'application/vnd.github+json',
        Authorization: `Bearer ${cfg.token}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        message: commitMessage,
        content: utf8ToBase64(encryptedEnvelope),
        branch: cfg.branch,
        ...(currentSha ? { sha: currentSha } : {}),
      }),
    });

    if (!putRes.ok) {
      const errBody = await putRes.json().catch(() => ({}));
      throw new Error(
        errBody?.message || `Falha ao gravar no GitHub (HTTP ${putRes.status}). Verifique as permissões Contents Read/Write do token.`
      );
    }

    const putData = await putRes.json();
    return {
      commitUrl: putData?.commit?.html_url || `https://github.com/${cfg.owner}/${cfg.repo}`,
      vaultRevision: nextDb.vaultRevision,
    };
  },

  /**
   * Publica o pacote individual de progresso de um funcionário em
   * public/data/submissions/<userId>.elk (sem conflito de merge entre colegas)
   */
  async pushEmployeeSubmissionToGitHub(packet: EmployeeSyncPacket): Promise<void> {
    const cfg = await this.getConfig();
    if (!cfg.token) return;

    const encrypted = await encryptPayload(packet);
    const safeId = packet.profile.id.replace(/[^a-zA-Z0-9_-]/g, '_');
    const filePath = `public/data/submissions/${safeId}.elk`;
    const endpoint = `https://api.github.com/repos/${cfg.owner}/${cfg.repo}/contents/${filePath}`;

    let currentSha: string | undefined;
    const getRes = await fetch(`${endpoint}?ref=${cfg.branch}`, {
      headers: {
        Accept: 'application/vnd.github+json',
        Authorization: `Bearer ${cfg.token}`,
      },
    });
    if (getRes.ok) {
      const existing = await getRes.json();
      currentSha = existing?.sha;
    }

    await fetch(endpoint, {
      method: 'PUT',
      headers: {
        Accept: 'application/vnd.github+json',
        Authorization: `Bearer ${cfg.token}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        message: `chore(progress): sincronizar progresso de ${packet.profile.fullName}`,
        content: utf8ToBase64(encrypted),
        branch: cfg.branch,
        ...(currentSha ? { sha: currentSha } : {}),
      }),
    });
  },

  /**
   * Lê todos os arquivos public/data/submissions/*.elk do repositório GitHub
   * para consolidar automaticamente o progresso da equipe no painel Admin.
   */
  async pullAllEmployeeSubmissionsFromGitHub(): Promise<EmployeeSyncPacket[]> {
    const cfg = await this.getConfig();
    const endpoint = `https://api.github.com/repos/${cfg.owner}/${cfg.repo}/contents/public/data/submissions?ref=${cfg.branch}`;
    const headers: Record<string, string> = {
      Accept: 'application/vnd.github+json',
    };
    if (cfg.token) {
      headers.Authorization = `Bearer ${cfg.token}`;
    }

    try {
      const res = await fetch(endpoint, { headers });
      if (!res.ok) return [];
      const list = await res.json();
      if (!Array.isArray(list)) return [];

      const packets: EmployeeSyncPacket[] = [];
      for (const item of list) {
        if (!item?.name?.endsWith('.elk') || !item?.download_url) continue;
        try {
          const fileRes = await fetch(`${item.download_url}?t=${Date.now()}`, {
            cache: 'no-store',
          });
          if (!fileRes.ok) continue;
          const text = (await fileRes.text()).trim();
          const decoded = await decryptPayload<EmployeeSyncPacket>(text);
          if (decoded?.kind === 'entrelinks_employee_progress_v1') {
            packets.push(decoded);
          }
        } catch {
          // ignora arquivo inválido
        }
      }
      return packets;
    } catch {
      return [];
    }
  },
};
