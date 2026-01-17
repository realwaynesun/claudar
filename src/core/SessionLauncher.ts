import { execFile } from 'child_process';

export class SessionLauncher {
  // Open a new Terminal window and resume the Claude session
  openInTerminal(sessionId: string, projectPath: string): void {
    // Escape single quotes in paths
    const escapedPath = projectPath.replace(/'/g, "'\\''");

    const script = `
      tell application "Terminal"
        activate
        do script "cd '${escapedPath}' && claude --resume ${sessionId}"
      end tell
    `;

    execFile('osascript', ['-e', script], (error) => {
      if (error) {
        console.error('Failed to open terminal:', error.message);
      }
    });
  }
}
