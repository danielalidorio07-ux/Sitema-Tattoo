import 'dotenv/config';
import express, { Request, Response } from 'express';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  isSupabaseConfigured,
  loadStudioDataFromSupabase,
  saveStudioDataToSupabase,
} from './server/supabase.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT) || 3000;
const HOST = '0.0.0.0';
const IS_PRODUCTION = process.env.NODE_ENV === 'production';

const DATA_DIR = path.resolve(__dirname, 'data');
const AUTH_FILE = path.join(DATA_DIR, 'auth.json');

const SESSION_TTL_MS = 24 * 60 * 60 * 1000; // 24 hours
const RATE_LIMIT_WINDOW_MS = 15 * 60 * 1000; // 15 minutes
const RATE_LIMIT_MAX_ATTEMPTS = 8;
const SCRYPT_KEYLEN = 64;
const MIN_PASSWORD_LENGTH = 6;
const MAX_PASSWORD_LENGTH = 128;
const MIN_USERNAME_LENGTH = 2;
const MAX_USERNAME_LENGTH = 64;

interface StoredAuthRecord {
  username: string;
  salt: string;
  hash: string;
  updatedAt: string;
}

interface SessionEntry {
  username: string;
  expiresAt: number;
}

interface RateLimitEntry {
  count: number;
  resetAt: number;
}

const sessions = new Map<string, SessionEntry>();
const failedAttempts = new Map<string, RateLimitEntry>();

function isEnvAuthConfigured(): boolean {
  const envPass = process.env.ADMIN_PASSWORD;
  return typeof envPass === 'string' && envPass.length > 0;
}

function getEnvUsername(): string {
  const raw = process.env.ADMIN_USERNAME;
  const trimmed = typeof raw === 'string' ? raw.trim() : '';
  return trimmed.length > 0 ? trimmed : 'admin';
}

function readAuthFile(): StoredAuthRecord | null {
  try {
    if (!fs.existsSync(AUTH_FILE)) return null;
    const raw = fs.readFileSync(AUTH_FILE, 'utf8');
    const parsed = JSON.parse(raw) as Partial<StoredAuthRecord>;
    if (
      typeof parsed.username !== 'string' ||
      typeof parsed.salt !== 'string' ||
      typeof parsed.hash !== 'string' ||
      !parsed.username ||
      !parsed.salt ||
      !parsed.hash
    ) {
      return null;
    }
    return {
      username: parsed.username,
      salt: parsed.salt,
      hash: parsed.hash,
      updatedAt: typeof parsed.updatedAt === 'string' ? parsed.updatedAt : '',
    };
  } catch {
    return null;
  }
}

function writeAuthFileAtomic(record: StoredAuthRecord): void {
  fs.mkdirSync(DATA_DIR, { recursive: true, mode: 0o700 });
  const tempPath = path.join(DATA_DIR, `.auth.${crypto.randomBytes(6).toString('hex')}.tmp`);
  // Confine path inside DATA_DIR
  if (!tempPath.startsWith(DATA_DIR + path.sep)) {
    throw new Error('Caminho inválido para armazenamento de credenciais.');
  }
  fs.writeFileSync(tempPath, JSON.stringify(record, null, 2), { encoding: 'utf8', mode: 0o600 });
  fs.renameSync(tempPath, AUTH_FILE);
}

function scryptHash(password: string, saltHex: string): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    crypto.scrypt(password, saltHex, SCRYPT_KEYLEN, (err, derivedKey) => {
      if (err) reject(err);
      else resolve(derivedKey);
    });
  });
}

async function createPasswordHash(password: string): Promise<{ salt: string; hash: string }> {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = await scryptHash(password, salt);
  return { salt, hash: derived.toString('hex') };
}

function safeEqualText(a: string, b: string): boolean {
  const digestA = crypto.createHash('sha256').update(a, 'utf8').digest();
  const digestB = crypto.createHash('sha256').update(b, 'utf8').digest();
  return crypto.timingSafeEqual(digestA, digestB);
}

async function verifyStoredPassword(password: string, saltHex: string, hashHex: string): Promise<boolean> {
  try {
    const derived = await scryptHash(password, saltHex);
    const expected = Buffer.from(hashHex, 'hex');
    if (derived.length !== expected.length) return false;
    return crypto.timingSafeEqual(derived, expected);
  } catch {
    return false;
  }
}

function extractBearerToken(req: Request): string | null {
  const auth = req.headers.authorization;
  if (typeof auth !== 'string' || !auth.startsWith('Bearer ')) return null;
  const token = auth.slice(7).trim();
  return token.length > 0 ? token : null;
}

function cleanupExpiredSessions(): void {
  const now = Date.now();
  for (const [token, entry] of sessions) {
    if (entry.expiresAt <= now) {
      sessions.delete(token);
    }
  }
}

function getActiveSession(req: Request): { token: string; entry: SessionEntry } | null {
  cleanupExpiredSessions();
  const token = extractBearerToken(req);
  if (!token) return null;
  const entry = sessions.get(token);
  if (!entry || entry.expiresAt <= Date.now()) {
    sessions.delete(token);
    return null;
  }
  return { token, entry };
}

function issueSession(username: string): string {
  cleanupExpiredSessions();
  const token = crypto.randomBytes(32).toString('base64url');
  sessions.set(token, {
    username,
    expiresAt: Date.now() + SESSION_TTL_MS,
  });
  return token;
}

function getClientKey(req: Request): string {
  return req.ip || req.socket.remoteAddress || 'unknown';
}

function isRateLimited(clientKey: string): boolean {
  const entry = failedAttempts.get(clientKey);
  if (!entry) return false;
  if (entry.resetAt <= Date.now()) {
    failedAttempts.delete(clientKey);
    return false;
  }
  return entry.count >= RATE_LIMIT_MAX_ATTEMPTS;
}

function recordFailedAttempt(clientKey: string): void {
  const now = Date.now();
  const entry = failedAttempts.get(clientKey);
  if (!entry || entry.resetAt <= now) {
    failedAttempts.set(clientKey, { count: 1, resetAt: now + RATE_LIMIT_WINDOW_MS });
  } else {
    entry.count += 1;
  }
}

function clearFailedAttempts(clientKey: string): void {
  failedAttempts.delete(clientKey);
}

function validateUsername(raw: unknown): string | null {
  if (typeof raw !== 'string') return null;
  const trimmed = raw.trim();
  if (trimmed.length < MIN_USERNAME_LENGTH || trimmed.length > MAX_USERNAME_LENGTH) return null;
  if (/[\r\n\t\0]/.test(trimmed)) return null;
  return trimmed;
}

function validatePassword(raw: unknown): string | null {
  if (typeof raw !== 'string') return null;
  if (raw.length < MIN_PASSWORD_LENGTH || raw.length > MAX_PASSWORD_LENGTH) return null;
  return raw;
}

async function startServer(): Promise<void> {
  const app = express();
  app.disable('x-powered-by');
  app.set('trust proxy', 1);
  app.use('/api/auth', express.json({ limit: '16kb' }));

  // Auth endpoints — strictly same-origin, no wildcard CORS
  app.get('/api/auth/status', (req: Request, res: Response) => {
    const envManaged = isEnvAuthConfigured();
    const configured = envManaged || readAuthFile() !== null;
    const active = getActiveSession(req);
    res.setHeader('Cache-Control', 'no-store');
    res.json({
      configured,
      envManaged,
      authenticated: active !== null,
      username: active ? active.entry.username : null,
    });
  });

  app.post('/api/auth/setup', async (req: Request, res: Response) => {
    res.setHeader('Cache-Control', 'no-store');
    if (isEnvAuthConfigured() || readAuthFile() !== null) {
      res.status(409).json({ error: 'O acesso já foi configurado.' });
      return;
    }

    const username = validateUsername(req.body?.username);
    const password = validatePassword(req.body?.password);
    if (!username) {
      res.status(400).json({ error: `O login deve ter entre ${MIN_USERNAME_LENGTH} e ${MAX_USERNAME_LENGTH} caracteres.` });
      return;
    }
    if (!password) {
      res.status(400).json({ error: `A senha deve ter pelo menos ${MIN_PASSWORD_LENGTH} caracteres.` });
      return;
    }

    try {
      const { salt, hash } = await createPasswordHash(password);
      writeAuthFileAtomic({
        username,
        salt,
        hash,
        updatedAt: new Date().toISOString(),
      });
      const token = issueSession(username);
      res.status(201).json({
        token,
        username,
        envManaged: false,
      });
    } catch {
      res.status(500).json({ error: 'Não foi possível salvar as credenciais.' });
    }
  });

  app.post('/api/auth/login', async (req: Request, res: Response) => {
    res.setHeader('Cache-Control', 'no-store');
    const clientKey = getClientKey(req);
    if (isRateLimited(clientKey)) {
      res.status(429).json({ error: 'Muitas tentativas. Aguarde alguns minutos e tente novamente.' });
      return;
    }

    const rawUsername = typeof req.body?.username === 'string' ? req.body.username.trim() : '';
    const rawPassword = typeof req.body?.password === 'string' ? req.body.password : '';
    if (!rawUsername || !rawPassword) {
      res.status(400).json({ error: 'Informe login e senha.' });
      return;
    }

    const envManaged = isEnvAuthConfigured();
    if (envManaged) {
      const expectedUser = getEnvUsername();
      const expectedPass = process.env.ADMIN_PASSWORD ?? '';
      const userOk = safeEqualText(rawUsername.toLowerCase(), expectedUser.toLowerCase());
      const passOk = safeEqualText(rawPassword, expectedPass);
      if (!userOk || !passOk) {
        recordFailedAttempt(clientKey);
        res.status(401).json({ error: 'Login ou senha incorretos.' });
        return;
      }
      clearFailedAttempts(clientKey);
      const token = issueSession(expectedUser);
      res.json({ token, username: expectedUser, envManaged: true });
      return;
    }

    const stored = readAuthFile();
    if (!stored) {
      res.status(409).json({ error: 'Acesso ainda não configurado.' });
      return;
    }

    const userOk = safeEqualText(rawUsername.toLowerCase(), stored.username.toLowerCase());
    const passOk = await verifyStoredPassword(rawPassword, stored.salt, stored.hash);
    if (!userOk || !passOk) {
      recordFailedAttempt(clientKey);
      res.status(401).json({ error: 'Login ou senha incorretos.' });
      return;
    }

    clearFailedAttempts(clientKey);
    const token = issueSession(stored.username);
    res.json({ token, username: stored.username, envManaged: false });
  });

  app.post('/api/auth/change-password', async (req: Request, res: Response) => {
    res.setHeader('Cache-Control', 'no-store');
    const active = getActiveSession(req);
    if (!active) {
      res.status(401).json({ error: 'Sessão expirada. Faça login novamente.' });
      return;
    }

    if (isEnvAuthConfigured()) {
      res.status(403).json({
        error: 'Login e senha estão definidos nas variáveis de ambiente do servidor. Atualize por lá.',
      });
      return;
    }

    const stored = readAuthFile();
    if (!stored) {
      res.status(409).json({ error: 'Credenciais não encontradas.' });
      return;
    }

    const currentPassword = typeof req.body?.currentPassword === 'string' ? req.body.currentPassword : '';
    const newPassword = validatePassword(req.body?.newPassword);
    const nextUsername =
      req.body?.username !== undefined && String(req.body.username).trim() !== ''
        ? validateUsername(req.body.username)
        : stored.username;

    if (!currentPassword) {
      res.status(400).json({ error: 'Informe a senha atual.' });
      return;
    }
    if (!nextUsername) {
      res.status(400).json({ error: `O login deve ter entre ${MIN_USERNAME_LENGTH} e ${MAX_USERNAME_LENGTH} caracteres.` });
      return;
    }
    if (!newPassword) {
      res.status(400).json({ error: `A nova senha deve ter pelo menos ${MIN_PASSWORD_LENGTH} caracteres.` });
      return;
    }

    const currentOk = await verifyStoredPassword(currentPassword, stored.salt, stored.hash);
    if (!currentOk) {
      res.status(401).json({ error: 'Senha atual incorreta.' });
      return;
    }

    try {
      const { salt, hash } = await createPasswordHash(newPassword);
      writeAuthFileAtomic({
        username: nextUsername,
        salt,
        hash,
        updatedAt: new Date().toISOString(),
      });
      // Invalidate all previous sessions and issue a fresh token for the caller
      sessions.clear();
      const freshToken = issueSession(nextUsername);
      res.json({ ok: true, token: freshToken, username: nextUsername });
    } catch {
      res.status(500).json({ error: 'Não foi possível atualizar a senha.' });
    }
  });

  app.post('/api/auth/logout', (req: Request, res: Response) => {
    res.setHeader('Cache-Control', 'no-store');
    const token = extractBearerToken(req);
    if (token) {
      sessions.delete(token);
    }
    res.json({ ok: true });
  });

  // Protected Supabase routes (require valid authenticated session token)
  app.get('/api/supabase/status', (req: Request, res: Response) => {
    res.setHeader('Cache-Control', 'no-store');
    if (!getActiveSession(req)) {
      res.status(401).json({ error: 'Sessão expirada. Faça login novamente.' });
      return;
    }
    res.json({ configured: isSupabaseConfigured() });
  });

  app.get('/api/studio/data', async (req: Request, res: Response) => {
    res.setHeader('Cache-Control', 'no-store');
    if (!getActiveSession(req)) {
      res.status(401).json({ error: 'Sessão expirada. Faça login novamente.' });
      return;
    }
    try {
      const result = await loadStudioDataFromSupabase();
      res.json(result);
    } catch {
      res.status(500).json({ error: 'Não foi possível carregar os dados do Supabase.' });
    }
  });

  app.put(
    '/api/studio/data',
    express.json({ limit: '1mb' }),
    async (req: Request, res: Response) => {
      res.setHeader('Cache-Control', 'no-store');
      if (!getActiveSession(req)) {
        res.status(401).json({ error: 'Sessão expirada. Faça login novamente.' });
        return;
      }
      if (!isSupabaseConfigured()) {
        res.status(200).json({ configured: false, synced: false });
        return;
      }
      if (!req.body || typeof req.body !== 'object') {
        res.status(400).json({ error: 'Dados inválidos.' });
        return;
      }
      try {
        await saveStudioDataToSupabase(req.body);
        res.json({ configured: true, synced: true });
      } catch {
        res.status(500).json({ error: 'Não foi possível sincronizar os dados com o Supabase.' });
      }
    },
  );

  if (!IS_PRODUCTION) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    app.use(express.static(distDir));
    app.get(/^\/(?!api\/).*/, (_req: Request, res: Response) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  app.listen(PORT, HOST, () => {
    console.log(`Moreno Tattoo server running on http://${HOST}:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
