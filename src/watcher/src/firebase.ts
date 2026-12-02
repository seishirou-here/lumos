import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import dotenv from 'dotenv';
import { cert, getApps, initializeApp, type ServiceAccount } from 'firebase-admin/app';
import { getFirestore, type Firestore } from 'firebase-admin/firestore';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

/** Reject symlinks / NTFS junctions so local file operations cannot be redirected. */
export function assertNotSymlink(targetPath: string): void {
  try {
    const stat = fs.lstatSync(targetPath);
    if (stat.isSymbolicLink()) {
      throw new Error(`Refusing to access symlink/reparse point: ${targetPath}`);
    }
  } catch (err) {
    if ((err as NodeJS.ErrnoException)?.code === 'ENOENT') return;
    throw err;
  }
}

/** Resolve `src/watcher` directory whether running from `src/` or `dist/watcher/src/`. */
export function getWatcherRoot(): string {
  const normalized = __dirname.replace(/\\/g, '/');
  if (normalized.endsWith('/dist/watcher/src')) {
    return path.resolve(__dirname, '..', '..', '..');
  }
  return path.resolve(__dirname, '..');
}

export function getWatcherDataDir(): string {
  const dir = path.join(getWatcherRoot(), 'data');
  assertNotSymlink(dir);
  fs.mkdirSync(dir, { recursive: true });
  assertNotSymlink(dir);
  return dir;
}

/** Preferred out-of-workspace user-local credential path on Windows (`%LOCALAPPDATA%\Lumos\service-account.json`). */
export function getUserLocalServiceAccountPath(): string {
  const localAppData =
    process.env.LOCALAPPDATA || path.join(os.homedir(), 'AppData', 'Local');
  return path.join(localAppData, 'Lumos', 'service-account.json');
}

export function getServiceAccountPath(): string {
  const root = getWatcherRoot();
  dotenv.config({ path: path.join(root, '.env') });

  const envPath = process.env.LUMOS_SERVICE_ACCOUNT_PATH?.trim();
  if (envPath) {
    return path.isAbsolute(envPath) ? envPath : path.resolve(root, envPath);
  }
  // Prefer user-local path outside the git workspace when present
  const userLocalPath = getUserLocalServiceAccountPath();
  if (fs.existsSync(userLocalPath)) {
    return userLocalPath;
  }
  return path.join(root, 'service-account.json');
}

export function hasServiceAccount(): boolean {
  if (process.env.FIREBASE_SERVICE_ACCOUNT_JSON?.trim()) return true;
  return fs.existsSync(getServiceAccountPath());
}

let cachedDb: Firestore | null = null;

export function getFirestoreDb(): Firestore {
  if (cachedDb) return cachedDb;

  let serviceAccount: ServiceAccount;
  const envJson = process.env.FIREBASE_SERVICE_ACCOUNT_JSON?.trim();

  if (envJson) {
    serviceAccount = JSON.parse(envJson) as ServiceAccount;
  } else {
    const keyPath = getServiceAccountPath();
    if (!fs.existsSync(keyPath)) {
      throw new Error(
        `Firebase service account tidak ditemukan di: ${keyPath}\n` +
          'Ikuti langkah 5 di docs/SETUP_FIREBASE.md untuk mengunduh service-account.json.',
      );
    }
    const raw = fs.readFileSync(keyPath, 'utf8');
    serviceAccount = JSON.parse(raw) as ServiceAccount;
  }

  if (getApps().length === 0) {
    initializeApp({ credential: cert(serviceAccount) });
  }

  cachedDb = getFirestore();
  return cachedDb;
}
