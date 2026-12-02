import { execFile } from 'node:child_process';
import path from 'node:path';

const POWERSHELL_AUMID =
  '{1AC14E77-02E7-4E5D-B744-2EB1AE5198B7}\\WindowsPowerShell\\v1.0\\powershell.exe';

const TOAST_TIMEOUT_MS = 15_000;

/** Resolve Windows PowerShell strictly from %SystemRoot%\System32 to prevent cwd/PATH hijacking. */
export function getPinnedPowerShellExe(): string {
  const systemRoot = process.env.SystemRoot || process.env.WINDIR || 'C:\\Windows';
  return path.join(systemRoot, 'System32', 'WindowsPowerShell', 'v1.0', 'powershell.exe');
}

const TOAST_PS_SCRIPT = `
$ErrorActionPreference = 'Stop'
[Windows.UI.Notifications.ToastNotificationManager, Windows.UI.Notifications, ContentType = WindowsRuntime] | Out-Null
[Windows.Data.Xml.Dom.XmlDocument, Windows.Data.Xml.Dom.XmlDocument, ContentType = WindowsRuntime] | Out-Null
$title = [System.Security.SecurityElement]::Escape($env:LUMOS_TOAST_TITLE)
$body = [System.Security.SecurityElement]::Escape($env:LUMOS_TOAST_BODY)
$xml = New-Object Windows.Data.Xml.Dom.XmlDocument
$xml.LoadXml("<toast><visual><binding template='ToastGeneric'><text>$title</text><text>$body</text></binding></visual></toast>")
$toast = New-Object Windows.UI.Notifications.ToastNotification $xml
[Windows.UI.Notifications.ToastNotificationManager]::CreateToastNotifier('${POWERSHELL_AUMID}').Show($toast)
`;

function sanitizeToastText(raw: string, maxLength: number): string {
  return raw
    // Strip illegal XML 1.0 control characters and collapse newlines
    // eslint-disable-next-line no-control-regex
    .replace(/[\x00-\x08\x0B\x0C\x0E-\x1F]/g, '')
    .replace(/\r?\n/g, ' ')
    .slice(0, maxLength);
}

/**
 * Show a native Windows 10/11 Toast notification using WinRT via pinned System32 PowerShell.
 * Uses environment variables + XML escaping so memo contents can never break quoting.
 */
export function sendWindowsToast(title: string, body: string): Promise<void> {
  return new Promise((resolve, reject) => {
    const cleanTitle = sanitizeToastText(title, 120);
    const cleanBody = sanitizeToastText(body, 240);

    execFile(
      getPinnedPowerShellExe(),
      ['-NoProfile', '-NonInteractive', '-WindowStyle', 'Hidden', '-Command', TOAST_PS_SCRIPT],
      {
        env: {
          ...process.env,
          LUMOS_TOAST_TITLE: cleanTitle,
          LUMOS_TOAST_BODY: cleanBody,
        },
        timeout: TOAST_TIMEOUT_MS,
        windowsHide: true,
      },
      (error, _stdout, stderr) => {
        if (error) {
          reject(new Error(stderr?.trim() || error.message));
          return;
        }
        resolve();
      },
    );
  });
}
