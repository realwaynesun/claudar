import * as fs from 'fs';
import * as path from 'path';
import * as os from 'os';
import { SessionInfo, SessionState, HistoryEntry, TodoFile } from '../types/session';
import { readLastLines, parseJsonlLine, getProjectName, getFileModTime } from '../utils/jsonl';
import { StateDetector } from './StateDetector';

export class SessionScanner {
  private claudeDir: string;
  private historyPath: string;
  private projectsDir: string;
  private debugDir: string;
  private todosDir: string;
  private stateDetector: StateDetector;

  constructor() {
    this.claudeDir = path.join(os.homedir(), '.claude');
    this.historyPath = path.join(this.claudeDir, 'history.jsonl');
    this.projectsDir = path.join(this.claudeDir, 'projects');
    this.debugDir = path.join(this.claudeDir, 'debug');
    this.todosDir = path.join(this.claudeDir, 'todos');
    this.stateDetector = new StateDetector();
  }

  // Get all active sessions from history.jsonl
  scanSessions(): SessionInfo[] {
    const entries = this.getRecentHistoryEntries();
    const sessions = new Map<string, SessionInfo>();

    for (const entry of entries) {
      const sessionInfo = this.createSessionInfo(entry);
      if (sessionInfo) {
        // Keep the most recent entry for each session
        const existing = sessions.get(entry.sessionId);
        if (!existing || sessionInfo.lastActivity > existing.lastActivity) {
          sessions.set(entry.sessionId, sessionInfo);
        }
      }
    }

    // Sort by state priority (active first), then by last activity
    const statePriority: Record<SessionState, number> = {
      [SessionState.EXECUTING]: 0,
      [SessionState.STREAMING]: 0,
      [SessionState.WAITING_INPUT]: 1,
      [SessionState.COMPLETED]: 2,
      [SessionState.IDLE]: 3,
      [SessionState.DISCONNECTED]: 4
    };

    const sorted = Array.from(sessions.values())
      .sort((a, b) => {
        // First by state priority
        const priorityDiff = statePriority[a.state] - statePriority[b.state];
        if (priorityDiff !== 0) return priorityDiff;
        // Then by last activity (most recent first)
        return b.lastActivity.getTime() - a.lastActivity.getTime();
      });

    // Limit idle sessions to reduce clutter
    const active = sorted.filter(s =>
      s.state === SessionState.EXECUTING ||
      s.state === SessionState.STREAMING ||
      s.state === SessionState.WAITING_INPUT
    );
    const idle = sorted.filter(s =>
      s.state === SessionState.IDLE ||
      s.state === SessionState.COMPLETED ||
      s.state === SessionState.DISCONNECTED
    ).slice(0, 5); // Only show 5 most recent idle sessions

    return [...active, ...idle];
  }

  // Get recent history entries (optimized - only read last 200 lines)
  private getRecentHistoryEntries(): HistoryEntry[] {
    if (!fs.existsSync(this.historyPath)) {
      return [];
    }

    // Only read last 200 lines for performance
    const lines = readLastLines(this.historyPath, 200);
    const entries: HistoryEntry[] = [];

    for (const line of lines) {
      const entry = parseJsonlLine<HistoryEntry>(line);
      if (entry && entry.sessionId && entry.project) {
        entries.push(entry);
      }
    }

    // Filter to entries from the last 6 hours only
    const sixHoursAgo = Date.now() - 6 * 60 * 60 * 1000;

    return entries.filter(entry => {
      // Quick timestamp check first (from history entry)
      if (entry.timestamp && entry.timestamp < sixHoursAgo) {
        return false;
      }

      const jsonlPath = this.findSessionJsonl(entry);
      return jsonlPath !== null;
    });
  }

  // Find the JSONL file for a session
  private findSessionJsonl(entry: HistoryEntry): string | null {
    if (!entry.project || !entry.sessionId) {
      return null;
    }

    // Convert project path to encoded directory name (e.g., /Users/waynesun -> -Users-waynesun)
    const encodedPath = entry.project.replace(/^\//, '-').replace(/\//g, '-');
    const jsonlPath = path.join(this.projectsDir, encodedPath, `${entry.sessionId}.jsonl`);
    if (fs.existsSync(jsonlPath)) {
      return jsonlPath;
    }

    // Try glob search as fallback
    try {
      const projectDirs = fs.readdirSync(this.projectsDir);
      for (const dir of projectDirs) {
        const altPath = path.join(this.projectsDir, dir, `${entry.sessionId}.jsonl`);
        if (fs.existsSync(altPath)) {
          return altPath;
        }
      }
    } catch {
      // Ignore errors
    }

    return null;
  }

  // Create session info from history entry (optimized - skip expensive operations)
  private createSessionInfo(entry: HistoryEntry): SessionInfo | null {
    const jsonlPath = this.findSessionJsonl(entry);
    if (!jsonlPath) return null;

    const modTime = getFileModTime(jsonlPath);
    if (!modTime) return null;

    const projectPath = entry.project;
    const projectName = getProjectName(entry.project);
    const debugPath = path.join(this.debugDir, `${entry.sessionId}.txt`);

    // Quick state detection for performance, full detection only when window is open
    const state = this.stateDetector.detectStateQuick(jsonlPath, debugPath);

    return {
      sessionId: entry.sessionId,
      projectPath,
      projectName,
      state,
      lastActivity: modTime,
      lastMessage: undefined, // Lazy load when needed
      jsonlPath,
      debugPath: fs.existsSync(debugPath) ? debugPath : undefined,
      todoCount: 0,
      completedTodos: 0
    };
  }

  // Load detailed info for a specific session (call when user selects it)
  loadSessionDetails(session: SessionInfo): SessionInfo {
    if (!session.jsonlPath) return session;

    const lastMessage = this.stateDetector.getLastUserMessage(session.jsonlPath);
    const todoInfo = this.getTodoProgress(session.sessionId);

    return {
      ...session,
      lastMessage,
      todoCount: todoInfo.total,
      completedTodos: todoInfo.completed
    };
  }

  // Get todo progress for a session
  private getTodoProgress(sessionId: string): { total: number; completed: number } {
    try {
      const todoPath = path.join(this.todosDir, `${sessionId}.json`);
      if (!fs.existsSync(todoPath)) {
        return { total: 0, completed: 0 };
      }

      const content = fs.readFileSync(todoPath, 'utf-8');
      const todoFile = JSON.parse(content) as TodoFile;

      const total = todoFile.todos?.length || 0;
      const completed = todoFile.todos?.filter(t => t.status === 'completed').length || 0;

      return { total, completed };
    } catch {
      return { total: 0, completed: 0 };
    }
  }

  // Get sessions that are waiting for input
  getWaitingSessions(): SessionInfo[] {
    return this.scanSessions().filter(s => s.state === SessionState.WAITING_INPUT);
  }

  // Get sessions that are actively executing
  getActiveSessions(): SessionInfo[] {
    return this.scanSessions().filter(
      s => s.state === SessionState.EXECUTING || s.state === SessionState.STREAMING
    );
  }
}
