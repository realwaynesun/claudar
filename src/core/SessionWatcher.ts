import * as chokidar from 'chokidar';
import * as path from 'path';
import * as os from 'os';
import { EventEmitter } from 'events';
import { SessionInfo, SessionState } from '../types/session';
import { SessionScanner } from './SessionScanner';
import { StateDetector } from './StateDetector';

export interface WatcherEvents {
  'session-update': (session: SessionInfo) => void;
  'state-change': (session: SessionInfo, previousState: SessionState) => void;
  'new-session': (session: SessionInfo) => void;
  'error': (error: Error) => void;
}

export class SessionWatcher extends EventEmitter {
  private scanner: SessionScanner;
  private stateDetector: StateDetector;
  private watcher: chokidar.FSWatcher | null = null;
  private sessions: Map<string, SessionInfo> = new Map();
  private claudeDir: string;
  private pollInterval: NodeJS.Timeout | null = null;
  private readonly pollIntervalMs = 300; // Poll every 300ms for real-time feel
  private isFirstScan = true;

  constructor() {
    super();
    this.scanner = new SessionScanner();
    this.stateDetector = new StateDetector();
    this.claudeDir = path.join(os.homedir(), '.claude');
  }

  // Start watching for session changes
  start(): void {
    // Initial scan
    this.refreshSessions();

    // Set up file watcher for JSONL and debug files
    const watchPaths = [
      path.join(this.claudeDir, 'projects', '**', '*.jsonl'),
      path.join(this.claudeDir, 'debug', '*.txt'),
      path.join(this.claudeDir, 'todos', '*.json'),
      path.join(this.claudeDir, 'history.jsonl')
    ];

    this.watcher = chokidar.watch(watchPaths, {
      ignoreInitial: true,
      persistent: true,
      usePolling: false,
      depth: 2,
      awaitWriteFinish: {
        stabilityThreshold: 100,
        pollInterval: 50
      }
    });

    this.watcher.on('change', (filePath) => {
      this.handleFileChange(filePath);
    });

    this.watcher.on('add', (filePath) => {
      this.handleFileChange(filePath);
    });

    this.watcher.on('error', (error) => {
      this.emit('error', error);
    });

    // Also poll periodically for state changes that might not trigger file events
    this.pollInterval = setInterval(() => {
      this.refreshSessions();
    }, this.pollIntervalMs);
  }

  // Stop watching
  stop(): void {
    if (this.watcher) {
      this.watcher.close();
      this.watcher = null;
    }
    if (this.pollInterval) {
      clearInterval(this.pollInterval);
      this.pollInterval = null;
    }
  }

  // Handle file change events
  private handleFileChange(_filePath: string): void {
    // Immediate refresh on file change
    this.refreshSessions();
  }

  // Refresh all sessions
  refreshSessions(): void {
    try {
      const newSessions = this.scanner.scanSessions();

      for (const session of newSessions) {
        const existing = this.sessions.get(session.sessionId);

        if (!existing) {
          // New session discovered
          this.sessions.set(session.sessionId, session);
          // Don't emit events on first scan to avoid notification spam
          if (!this.isFirstScan) {
            this.emit('new-session', session);
          }
          this.emit('session-update', session);
        } else if (existing.state !== session.state) {
          // State changed
          this.sessions.set(session.sessionId, session);
          if (!this.isFirstScan) {
            this.emit('state-change', session, existing.state);
          }
          this.emit('session-update', session);
        } else if (session.lastActivity > existing.lastActivity) {
          // Activity update
          this.sessions.set(session.sessionId, session);
          this.emit('session-update', session);
        }
      }

      // Remove sessions that no longer exist (skip on first scan)
      if (!this.isFirstScan) {
        const newSessionIds = new Set(newSessions.map(s => s.sessionId));
        for (const [sessionId, session] of this.sessions) {
          if (!newSessionIds.has(sessionId)) {
            const disconnected: SessionInfo = {
              ...session,
              state: SessionState.DISCONNECTED
            };
            this.sessions.set(sessionId, disconnected);
            this.emit('state-change', disconnected, session.state);
            this.emit('session-update', disconnected);
          }
        }
      }

      this.isFirstScan = false;
    } catch (error) {
      this.emit('error', error as Error);
    }
  }

  // Get all current sessions
  getSessions(): SessionInfo[] {
    return Array.from(this.sessions.values())
      .sort((a, b) => b.lastActivity.getTime() - a.lastActivity.getTime());
  }

  // Get a specific session
  getSession(sessionId: string): SessionInfo | undefined {
    return this.sessions.get(sessionId);
  }

  // Get sessions in a specific state
  getSessionsByState(state: SessionState): SessionInfo[] {
    return this.getSessions().filter(s => s.state === state);
  }

  // Force refresh
  forceRefresh(): void {
    this.refreshSessions();
  }
}

// Type augmentation for EventEmitter
export declare interface SessionWatcher {
  on<E extends keyof WatcherEvents>(event: E, listener: WatcherEvents[E]): this;
  emit<E extends keyof WatcherEvents>(event: E, ...args: Parameters<WatcherEvents[E]>): boolean;
}
