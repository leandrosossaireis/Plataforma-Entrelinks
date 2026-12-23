import { createClient, SupabaseClient } from '@supabase/supabase-js';

const RUNTIME_CONFIG_KEY = 'entrelinks_supabase_config_v1';

export interface SupabaseRuntimeConfig {
  url: string;
  anonKey: string;
  source: 'env' | 'runtime' | 'none';
}

let cachedClient: SupabaseClient | null = null;
let cachedSignature = '';

export function getSupabaseConfig(): SupabaseRuntimeConfig {
  const envUrl = (import.meta.env.VITE_SUPABASE_URL || '').trim();
  const envKey = (import.meta.env.VITE_SUPABASE_ANON_KEY || '').trim();

  if (envUrl && envKey && !envUrl.includes('seu-projeto.supabase.co')) {
    return { url: envUrl, anonKey: envKey, source: 'env' };
  }

  try {
    const raw = localStorage.getItem(RUNTIME_CONFIG_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as { url?: string; anonKey?: string };
      if (parsed.url?.trim() && parsed.anonKey?.trim()) {
        return {
          url: parsed.url.trim(),
          anonKey: parsed.anonKey.trim(),
          source: 'runtime',
        };
      }
    }
  } catch {
    // ignore storage errors
  }

  return { url: '', anonKey: '', source: 'none' };
}

export function saveRuntimeSupabaseConfig(url: string, anonKey: string): void {
  localStorage.setItem(
    RUNTIME_CONFIG_KEY,
    JSON.stringify({ url: url.trim(), anonKey: anonKey.trim() })
  );
  cachedClient = null;
  cachedSignature = '';
}

export function clearRuntimeSupabaseConfig(): void {
  localStorage.removeItem(RUNTIME_CONFIG_KEY);
  cachedClient = null;
  cachedSignature = '';
}

export function getSupabaseClient(): SupabaseClient | null {
  const cfg = getSupabaseConfig();
  if (cfg.source === 'none') return null;

  const sig = `${cfg.url}::${cfg.anonKey}`;
  if (!cachedClient || cachedSignature !== sig) {
    cachedClient = createClient(cfg.url, cfg.anonKey, {
      auth: {
        persistSession: true,
        autoRefreshToken: true,
      },
    });
    cachedSignature = sig;
  }

  return cachedClient;
}
