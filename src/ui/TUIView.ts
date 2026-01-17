import * as blessed from 'blessed';
import { SessionInfo, SessionState, StateIcons, StateLabels } from '../types/session';
import { SessionWatcher } from '../core/SessionWatcher';
import { SessionScanner } from '../core/SessionScanner';
import { NotificationManager } from '../core/NotificationManager';
import { SessionLauncher } from '../core/SessionLauncher';
import { formatRelativeTime } from '../utils/jsonl';

export class TUIView {
  private screen: blessed.Widgets.Screen;
  private sessionList: blessed.Widgets.ListElement;
  private detailBox: blessed.Widgets.BoxElement;
  private statusBar: blessed.Widgets.BoxElement;
  private watcher: SessionWatcher;
  private scanner: SessionScanner;
  private notificationManager: NotificationManager;
  private launcher: SessionLauncher;
  private selectedIndex: number = 0;
  private sessions: SessionInfo[] = [];
  private detailCache: Map<string, SessionInfo> = new Map();

  constructor(watcher: SessionWatcher, notificationManager: NotificationManager) {
    this.watcher = watcher;
    this.scanner = new SessionScanner();
    this.notificationManager = notificationManager;
    this.launcher = new SessionLauncher();

    // Create screen with full unicode support for Chinese
    this.screen = blessed.screen({
      smartCSR: true,
      title: 'Claudar',
      fullUnicode: true
    });

    // Create session list (left panel)
    this.sessionList = blessed.list({
      parent: this.screen,
      label: ' Sessions ',
      top: 0,
      left: 0,
      width: '40%',
      height: '100%-1',
      border: { type: 'line' },
      style: {
        border: { fg: 'cyan' },
        selected: { bg: 'blue', fg: 'white' },
        item: { fg: 'white' }
      },
      keys: false,
      vi: false,
      mouse: true,
      tags: true,
      scrollbar: {
        ch: ' ',
        style: { bg: 'cyan' }
      }
    });

    // Create detail box (right panel)
    this.detailBox = blessed.box({
      parent: this.screen,
      label: ' Details ',
      top: 0,
      left: '40%',
      width: '60%',
      height: '100%-1',
      border: { type: 'line' },
      style: {
        border: { fg: 'cyan' }
      },
      tags: true,
      scrollable: true,
      alwaysScroll: true,
      scrollbar: {
        ch: ' ',
        style: { bg: 'cyan' }
      }
    });

    // Create status bar
    this.statusBar = blessed.box({
      parent: this.screen,
      bottom: 0,
      left: 0,
      width: '100%',
      height: 1,
      style: {
        bg: 'blue',
        fg: 'white'
      },
      content: ' [q]uit  [r]efresh  [j/k]navigate  [Enter/o]open  [n]otify test'
    });

    this.setupKeyBindings();
    this.setupEvents();
  }

  // Setup keyboard bindings
  private setupKeyBindings(): void {
    // Quit
    this.screen.key(['q', 'C-c'], () => {
      this.stop();
    });

    // Refresh
    this.screen.key(['r'], () => {
      this.watcher.forceRefresh();
      this.updateDisplay();
    });

    // Navigate up
    this.screen.key(['k', 'up'], () => {
      this.navigateUp();
    });

    // Navigate down
    this.screen.key(['j', 'down'], () => {
      this.navigateDown();
    });

    // Test notification
    this.screen.key(['n'], () => {
      this.notificationManager.sendNotification(
        'Claude Monitor Test',
        'Notification test successful!',
        'Testing'
      );
    });

    // Open session in new terminal
    this.screen.key(['enter', 'o'], () => {
      const session = this.sessions[this.selectedIndex];
      if (session) {
        this.launcher.openInTerminal(session.sessionId, session.projectPath);
      }
    });

    // Focus handling
    this.sessionList.on('select', (_item, index) => {
      this.selectedIndex = index;
      this.updateDetailPanel();
    });
  }

  // Setup watcher events
  private setupEvents(): void {
    this.watcher.on('session-update', () => {
      this.updateDisplay();
    });

    this.watcher.on('state-change', (session, previousState) => {
      this.notificationManager.handleStateChange(session, previousState);
      this.updateDisplay();
    });

    this.watcher.on('new-session', () => {
      this.updateDisplay();
    });

    this.watcher.on('error', (error) => {
      this.showError(error.message);
    });
  }

  // Navigate up in the list
  private navigateUp(): void {
    if (this.selectedIndex > 0) {
      this.selectedIndex--;
      this.sessionList.select(this.selectedIndex);
      this.updateDetailPanel();
      this.screen.render();
    }
  }

  // Navigate down in the list
  private navigateDown(): void {
    if (this.selectedIndex < this.sessions.length - 1) {
      this.selectedIndex++;
      this.sessionList.select(this.selectedIndex);
      this.updateDetailPanel();
      this.screen.render();
    }
  }

  // Update the display
  updateDisplay(): void {
    this.sessions = this.watcher.getSessions();
    this.updateSessionList();
    this.updateDetailPanel();
    this.screen.render();
  }

  // Get color for session state
  private getStateColor(state: SessionState): string {
    switch (state) {
      case SessionState.EXECUTING:
      case SessionState.STREAMING:
        return 'green';
      case SessionState.WAITING_INPUT:
        return 'red';
      default:
        return 'gray';
    }
  }

  // Update session list
  private updateSessionList(): void {
    const items = this.sessions.map(session => {
      const icon = StateIcons[session.state];
      const shortId = session.sessionId.substring(0, 8);
      const color = this.getStateColor(session.state);
      // Add blink effect for waiting input state
      if (session.state === SessionState.WAITING_INPUT) {
        return `{blink}{${color}-fg} ${icon} ${session.projectName} [${shortId}]{/${color}-fg}{/blink}`;
      }
      return `{${color}-fg} ${icon} ${session.projectName} [${shortId}]{/${color}-fg}`;
    });

    this.sessionList.setItems(items);

    if (this.selectedIndex >= this.sessions.length) {
      this.selectedIndex = Math.max(0, this.sessions.length - 1);
    }

    this.sessionList.select(this.selectedIndex);
  }

  // Update detail panel (lazy load details)
  private updateDetailPanel(): void {
    if (this.sessions.length === 0) {
      this.detailBox.setContent('\n  No active sessions found.\n\n  Start a Claude Code session to monitor it.');
      return;
    }

    let session = this.sessions[this.selectedIndex];
    if (!session) return;

    // Lazy load details if not cached, but always use current session state
    if (!this.detailCache.has(session.sessionId)) {
      const detailed = this.scanner.loadSessionDetails(session);
      this.detailCache.set(session.sessionId, detailed);
      session = detailed;
    } else {
      // Merge cached details with current session state
      const cached = this.detailCache.get(session.sessionId)!;
      session = {
        ...session, // Current state, lastActivity etc
        lastMessage: cached.lastMessage,
        todoCount: cached.todoCount,
        completedTodos: cached.completedTodos
      };
    }

    const icon = StateIcons[session.state];
    const stateLabel = StateLabels[session.state];
    const relativeTime = formatRelativeTime(session.lastActivity);

    const todoProgress = session.todoCount && session.todoCount > 0
      ? `${session.completedTodos}/${session.todoCount}`
      : 'N/A';

    let content = `
  {bold}Session:{/bold} ${session.sessionId}

  {bold}Project:{/bold} ${session.projectPath}

  {bold}State:{/bold} ${icon} ${stateLabel}

  {bold}Last Activity:{/bold} ${relativeTime}

  {bold}Todo Progress:{/bold} ${todoProgress}
`;

    if (session.lastMessage) {
      // Escape curly braces to prevent blessed tag parsing
      const escapedMessage = session.lastMessage
        .replace(/\{/g, '{{')
        .replace(/\}/g, '}}');
      content += `
  ──────────────────────────────────────

  {bold}Last Message:{/bold}
  ${escapedMessage}
`;
    }

    this.detailBox.setContent(content);
  }

  // Show error message
  private showError(message: string): void {
    const errorBox = blessed.message({
      parent: this.screen,
      top: 'center',
      left: 'center',
      width: '50%',
      height: 'shrink',
      border: { type: 'line' },
      style: {
        border: { fg: 'red' }
      }
    });

    errorBox.error(message, 3, () => {
      this.screen.render();
    });
  }

  // Start the TUI
  start(): void {
    this.watcher.start();
    this.updateDisplay();
    this.sessionList.focus();
    this.screen.render();
  }

  // Stop the TUI
  stop(): void {
    this.watcher.stop();
    this.screen.destroy();
    process.exit(0);
  }
}
