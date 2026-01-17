// Type definitions for the exposed API
interface SessionInfo {
  sessionId: string;
  projectPath: string;
  projectName: string;
  state: string;
  lastActivity: string;
  lastMessage?: string;
}

interface ClaudarAPI {
  onSessionsUpdate: (callback: (sessions: SessionInfo[]) => void) => void;
  openSession: (session: SessionInfo) => void;
  openTUI: () => void;
  quit: () => void;
}

// Access the exposed API (lazy access to ensure preload is ready)
function getClaudar(): ClaudarAPI {
  return (window as unknown as { claudar: ClaudarAPI }).claudar;
}

// State icons mapping
const stateIcons: Record<string, string> = {
  'waiting_input': '[!]',
  'executing': '[*]',
  'streaming': '[~]',
  'completed': '[v]',
  'idle': '[.]',
  'disconnected': '[x]'
};

// State labels for display
const stateLabels: Record<string, string> = {
  'waiting_input': 'Waiting for Input',
  'executing': 'Executing',
  'streaming': 'Streaming',
  'completed': 'Completed',
  'idle': 'Idle',
  'disconnected': 'Disconnected'
};

// Format relative time
function formatRelativeTime(dateString: string): string {
  const date = new Date(dateString);
  const now = new Date();
  const diffMs = now.getTime() - date.getTime();
  const diffSec = Math.floor(diffMs / 1000);

  if (diffSec < 60) return 'just now';
  if (diffSec < 3600) return `${Math.floor(diffSec / 60)}m ago`;
  if (diffSec < 86400) return `${Math.floor(diffSec / 3600)}h ago`;
  return `${Math.floor(diffSec / 86400)}d ago`;
}

// Render session list
function renderSessions(sessions: SessionInfo[]): void {
  const container = document.getElementById('sessions');
  if (!container) return;

  if (sessions.length === 0) {
    container.innerHTML = `
      <div class="empty-state">
        <p>No active sessions</p>
      </div>
    `;
    return;
  }

  container.innerHTML = sessions.map(session => {
    const icon = stateIcons[session.state] || '[?]';
    const stateClass = session.state.replace('_', '-');
    const statusLabel = stateLabels[session.state] || session.state;
    const timeAgo = formatRelativeTime(session.lastActivity);

    return `
      <div class="session-item" data-session-id="${session.sessionId}" data-project-path="${escapeHtml(session.projectPath)}">
        <span class="session-icon ${stateClass}">${icon}</span>
        <div class="session-info">
          <div class="session-name">${escapeHtml(session.projectName)}</div>
          <div class="session-status">${statusLabel}</div>
        </div>
        <div class="session-time">${timeAgo}</div>
      </div>
    `;
  }).join('');

  // Add click handlers
  container.querySelectorAll('.session-item').forEach(item => {
    item.addEventListener('click', () => {
      const sessionId = item.getAttribute('data-session-id');
      const projectPath = item.getAttribute('data-project-path');
      if (sessionId && projectPath) {
        const session = sessions.find(s => s.sessionId === sessionId);
        if (session) {
          getClaudar().openSession(session);
        }
      }
    });
  });
}

// Escape HTML to prevent XSS
function escapeHtml(text: string): string {
  const div = document.createElement('div');
  div.textContent = text;
  return div.innerHTML;
}

// Initialize
document.addEventListener('DOMContentLoaded', () => {
  console.log('DOM loaded, setting up claudar...');

  const api = getClaudar();
  if (!api) {
    console.error('Claudar API not available!');
    return;
  }

  console.log('Claudar API ready, listening for sessions...');

  // Listen for session updates
  api.onSessionsUpdate((sessions) => {
    console.log('Renderer received sessions:', sessions?.length);
    renderSessions(sessions);
  });

  // Footer button handlers
  const openTuiBtn = document.getElementById('open-tui');
  const quitBtn = document.getElementById('quit');

  openTuiBtn?.addEventListener('click', () => {
    api.openTUI();
  });

  quitBtn?.addEventListener('click', () => {
    api.quit();
  });
});
