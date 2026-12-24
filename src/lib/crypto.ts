const VAULT_HEADER = 'ELK1.';
const DEFAULT_VAULT_SECRET = 'Entrelinks-Academy-Corporate-Vault-2026::AES-256-GCM';

function bytesToBase64(bytes: Uint8Array): string {
  let binary = '';
  const chunkSize = 0x8000;
  for (let i = 0; i < bytes.length; i += chunkSize) {
    const sub = bytes.subarray(i, i + chunkSize);
    binary += String.fromCharCode(...sub);
  }
  return btoa(binary);
}

function base64ToBytes(base64: string): Uint8Array {
  const clean = base64.replace(/\s+/g, '');
  const binary = atob(clean);
  const out = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    out[i] = binary.charCodeAt(i);
  }
  return out;
}

async function deriveAesKey(passphrase: string, salt: Uint8Array): Promise<CryptoKey> {
  const enc = new TextEncoder();
  const keyMaterial = await crypto.subtle.importKey(
    'raw',
    enc.encode(passphrase),
    { name: 'PBKDF2' },
    false,
    ['deriveKey']
  );

  return crypto.subtle.deriveKey(
    {
      name: 'PBKDF2',
      salt: salt as unknown as BufferSource,
      iterations: 100_000,
      hash: 'SHA-256',
    },
    keyMaterial,
    { name: 'AES-GCM', length: 256 },
    false,
    ['encrypt', 'decrypt']
  );
}

/**
 * Gera hash SHA-256 com salt do e-mail para nunca gravar senhas em texto puro.
 */
export async function hashUserPassword(email: string, password: string): Promise<string> {
  const normalized = `entrelinks-auth-v2::${email.trim().toLowerCase()}::${password}`;
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(normalized));
  return Array.from(new Uint8Array(digest))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

/**
 * Criptografa qualquer objeto JSON usando AES-256-GCM autenticado.
 * Formato de saída: ELK1.<base64(salt[16] + iv[12] + ciphertext+authTag)>
 */
export async function encryptPayload(
  payload: unknown,
  customKey?: string
): Promise<string> {
  const secret = customKey?.trim() || DEFAULT_VAULT_SECRET;
  const salt = crypto.getRandomValues(new Uint8Array(16));
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const key = await deriveAesKey(secret, salt);

  const plaintext = new TextEncoder().encode(JSON.stringify(payload));
  const encryptedBuf = await crypto.subtle.encrypt(
    { name: 'AES-GCM', iv: iv as unknown as BufferSource },
    key,
    plaintext
  );

  const cipherBytes = new Uint8Array(encryptedBuf);
  const combined = new Uint8Array(salt.length + iv.length + cipherBytes.length);
  combined.set(salt, 0);
  combined.set(iv, salt.length);
  combined.set(cipherBytes, salt.length + iv.length);

  return `${VAULT_HEADER}${bytesToBase64(combined)}`;
}

/**
 * Descriptografa e valida autenticidade GCM de um pacote ELK1.<base64>.
 */
export async function decryptPayload<T>(
  envelope: string,
  customKey?: string
): Promise<T> {
  const trimmed = envelope.trim();
  if (!trimmed.startsWith(VAULT_HEADER)) {
    throw new Error('Formato de pacote criptografado inválido (esperado prefixo ELK1.).');
  }

  const secret = customKey?.trim() || DEFAULT_VAULT_SECRET;
  const combined = base64ToBytes(trimmed.slice(VAULT_HEADER.length));
  if (combined.length < 29) {
    throw new Error('Pacote criptografado corrompido ou incompleto.');
  }

  const salt = combined.slice(0, 16);
  const iv = combined.slice(16, 28);
  const cipherBytes = combined.slice(28);

  const key = await deriveAesKey(secret, salt);
  try {
    const decryptedBuf = await crypto.subtle.decrypt(
      { name: 'AES-GCM', iv: iv as unknown as BufferSource },
      key,
      cipherBytes
    );
    const jsonText = new TextDecoder().decode(decryptedBuf);
    return JSON.parse(jsonText) as T;
  } catch {
    throw new Error('Falha na verificação criptográfica AES-256-GCM (chave incorreta ou arquivo adulterado).');
  }
}
