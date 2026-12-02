import { execFileSync, spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

import {
  assertNotSymlink,
  getFirestoreDb,
  getServiceAccountPath,
  getWatcherDataDir,
  getWatcherRoot,
  hasServiceAccount,
} from './firebase.js';
import { getPinnedPowerShellExe } from './notify.js';

const STARTUP_VBS_NAME = 'LumosAgyWatcher.vbs';

function getSystem32Binary(exeName: string): string {
  const systemRoot = process.env.SystemRoot || process.env.WINDIR || 'C:\\Windows';
  return path.join(systemRoot, 'System32', exeName);
}

function getPaths() {
  const watcherRoot = getWatcherRoot();
  const dataDir = getWatcherDataDir();
  const appData = process.env.APPDATA || path.join(os.homedir(), 'AppData', 'Roaming');
  const startupDir = path.join(appData, 'Microsoft', 'Windows', 'Start Menu', 'Programs', 'Startup');
  return {
    watcherRoot,
    dataDir,
    startupDir,
    startupVbs: path.join(startupDir, STARTUP_VBS_NAME),
    pidFile: path.join(dataDir, 'watcher.pid'),
    vbsLauncher: path.join(dataDir, 'launch-watcher.vbs'),
    watcherScript: path.join(watcherRoot, 'dist', 'watcher', 'src', 'watcher.js'),
  };
}

interface ParsedPidRecord {
  pid: number;
  script?: string;
}

function parsePidFile(pidFile: string): ParsedPidRecord | null {
  assertNotSymlink(pidFile);
  if (!fs.existsSync(pidFile)) return null;
  const raw = fs.readFileSync(pidFile, 'utf8').trim();
  if (!raw) return null;

  if (raw.startsWith('{')) {
    try {
      const parsed = JSON.parse(raw) as { pid?: unknown; script?: unknown };
      if (typeof parsed.pid === 'number' && Number.isInteger(parsed.pid) && parsed.pid > 0) {
        return {
          pid: parsed.pid,
          script: typeof parsed.script === 'string' ? parsed.script : undefined,
        };
      }
      return null;
    } catch {
      return null;
    }
  }

  const pid = Number(raw);
  if (!Number.isInteger(pid) || pid <= 0) return null;
  return { pid };
}

/**
 * Verify that `pid` actually belongs to a Node.js process running Lumos `watcher.js`
 * before trusting it for status or termination (prevents killing unrelated processes on PID reuse).
 */
function isConfirmedWatcherProcess(pid: number, expectedScript: string): boolean {
  if (process.platform !== 'win32') return true;
  try {
    const psScript = `
$p = Get-CimInstance Win32_Process -Filter "ProcessId = ${pid}" -ErrorAction SilentlyContinue
if ($null -eq $p) { exit 2 }
Write-Output "$($p.Name)|$($p.CommandLine)"
`;
    const out = execFileSync(
      getPinnedPowerShellExe(),
      ['-NoProfile', '-NonInteractive', '-WindowStyle', 'Hidden', '-Command', psScript],
      { encoding: 'utf8', timeout: 8_000, windowsHide: true },
    ).trim();
    const sepIdx = out.indexOf('|');
    if (sepIdx === -1) return false;
    const imageName = out.slice(0, sepIdx).trim().toLowerCase();
    const cmdLine = out.slice(sepIdx + 1).trim().toLowerCase();
    const scriptNorm = path.resolve(expectedScript).toLowerCase();
    return (
      imageName === 'node.exe' &&
      (cmdLine.includes(scriptNorm) || cmdLine.includes('watcher.js'))
    );
  } catch {
    return false;
  }
}

function readRunningPid(pidFile: string, watcherScript: string): number | null {
  const record = parsePidFile(pidFile);
  if (!record) return null;

  try {
    process.kill(record.pid, 0);
  } catch {
    return null;
  }

  if (!isConfirmedWatcherProcess(record.pid, record.script ?? watcherScript)) {
    return null;
  }
  return record.pid;
}

function buildHiddenVbsContent(watcherScript: string, watcherRoot: string): string {
  const resolvedNode = path.resolve(process.execPath);
  const resolvedScript = path.resolve(watcherScript);
  const resolvedCwd = path.resolve(watcherRoot);
  if (/[%\r\n]/.test(resolvedNode) || /[%\r\n]/.test(resolvedScript) || /[%\r\n]/.test(resolvedCwd)) {
    throw new Error('Refusing to generate VBS launcher for path containing "%" or newline characters.');
  }
  const nodeExe = resolvedNode.replace(/"/g, '""');
  const scriptEscaped = resolvedScript.replace(/"/g, '""');
  const cwdEscaped = resolvedCwd.replace(/"/g, '""');
  return [
    'Set WshShell = CreateObject("WScript.Shell")',
    `WshShell.CurrentDirectory = "${cwdEscaped}"`,
    `WshShell.Run """${nodeExe}"" ""${scriptEscaped}""", 0, False`,
    '',
  ].join('\r\n');
}

function enableAutoStart(
  vbsLauncher: string,
  startupDir: string,
  startupVbs: string,
  watcherScript: string,
  watcherRoot: string,
): void {
  const content = buildHiddenVbsContent(watcherScript, watcherRoot);
  assertNotSymlink(vbsLauncher);
  fs.writeFileSync(vbsLauncher, content, 'utf8');
  assertNotSymlink(startupDir);
  fs.mkdirSync(startupDir, { recursive: true });
  assertNotSymlink(startupVbs);
  fs.writeFileSync(startupVbs, content, 'utf8');
}

function disableAutoStart(startupVbs: string, vbsLauncher: string): boolean {
  let removed = false;
  assertNotSymlink(startupVbs);
  if (fs.existsSync(startupVbs)) {
    fs.unlinkSync(startupVbs);
    removed = true;
  }
  assertNotSymlink(vbsLauncher);
  if (fs.existsSync(vbsLauncher)) {
    fs.unlinkSync(vbsLauncher);
  }
  return removed;
}

function startBackgroundProcess(vbsLauncher: string, watcherRoot: string): void {
  assertNotSymlink(vbsLauncher);
  const child = spawn(getSystem32Binary('wscript.exe'), [vbsLauncher], {
    cwd: watcherRoot,
    detached: true,
    stdio: 'ignore',
    windowsHide: true,
  });
  child.unref();
}

function stopRunningProcess(pidFile: string, watcherScript: string): boolean {
  const pid = readRunningPid(pidFile, watcherScript);
  if (!pid) {
    assertNotSymlink(pidFile);
    if (fs.existsSync(pidFile)) fs.unlinkSync(pidFile);
    return false;
  }

  try {
    process.kill(pid, 'SIGTERM');
  } catch {
    try {
      execFileSync(getSystem32Binary('taskkill.exe'), ['/PID', String(pid), '/F'], {
        stdio: 'ignore',
        timeout: 8_000,
        windowsHide: true,
      });
    } catch {
      // Ignore if already exited
    }
  }

  assertNotSymlink(pidFile);
  if (fs.existsSync(pidFile)) fs.unlinkSync(pidFile);
  return true;
}

function ensureBuilt(watcherScript: string): void {
  if (!fs.existsSync(watcherScript)) {
    throw new Error(
      `Build watcher belum ditemukan di ${watcherScript}. Jalankan: npm run build:watcher`,
    );
  }
}

async function handleInstallOrStart(): Promise<void> {
  const { watcherRoot, pidFile, vbsLauncher, startupDir, startupVbs, watcherScript } = getPaths();
  ensureBuilt(watcherScript);
  enableAutoStart(vbsLauncher, startupDir, startupVbs, watcherScript, watcherRoot);
  console.log(`Auto-start Windows aktif (${startupVbs}).`);

  if (!hasServiceAccount()) {
    console.log(
      `Watcher belum dinyalakan sekarang karena ${getServiceAccountPath()} belum ada.\n` +
        'Setelah simpan service-account.json, jalankan: npm run watcher:start',
    );
    return;
  }

  if (!readRunningPid(pidFile, watcherScript)) {
    startBackgroundProcess(vbsLauncher, watcherRoot);
    console.log('Lumos #agy watcher dijalankan di background.');
  } else {
    console.log('Lumos #agy watcher sudah berjalan.');
  }
}

function handleStop(): void {
  const { pidFile, startupVbs, vbsLauncher, watcherScript } = getPaths();
  const stopped = stopRunningProcess(pidFile, watcherScript);
  console.log(stopped ? 'Lumos #agy watcher dihentikan.' : 'Watcher sedang tidak berjalan.');

  const disabled = disableAutoStart(startupVbs, vbsLauncher);
  console.log(
    disabled
      ? 'Auto-start Windows dinonaktifkan sampai Papa jalankan: npm run watcher:start'
      : 'Auto-start Windows sudah dalam kondisi nonaktif.',
  );
}

async function handleStatus(): Promise<void> {
  const { pidFile, startupVbs, watcherScript } = getPaths();
  const pid = readRunningPid(pidFile, watcherScript);
  const autoStartEnabled = fs.existsSync(startupVbs);

  console.log(`Watcher Process : ${pid ? `RUNNING (PID ${pid})` : 'STOPPED'}`);
  console.log(
    `Auto-Start      : ${autoStartEnabled ? `ENABLED (${startupVbs})` : 'DISABLED'}`,
  );
  console.log(
    `Service Account : ${hasServiceAccount() ? `FOUND (${getServiceAccountPath()})` : `MISSING (${getServiceAccountPath()})`}`,
  );

  if (hasServiceAccount()) {
    try {
      const db = getFirestoreDb();
      const snap = await db.collection('memos').where('agyStatus', '==', 'pending').get();
      const activeCount = snap.docs.filter((d) => !d.data().deletedAt && !d.data().archived).length;
      console.log(`Pending #agy    : ${activeCount} memo(s)`);
    } catch (error) {
      console.log(
        `Pending #agy    : error (${error instanceof Error ? error.message : String(error)})`,
      );
    }
  }
}

async function main(): Promise<void> {
  const cmd = process.argv[2] ?? 'status';
  if (cmd === 'install' || cmd === 'start') {
    await handleInstallOrStart();
  } else if (cmd === 'stop') {
    handleStop();
  } else if (cmd === 'status') {
    await handleStatus();
  } else {
    console.log('Usage: control <install|start|stop|status>');
  }
}

main().catch((error) => {
  console.error(error instanceof Error ? error.message : String(error));
  process.exit(1);
});
