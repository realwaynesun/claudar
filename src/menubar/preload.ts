import { contextBridge, ipcRenderer } from 'electron';
import { SessionInfo } from '../types/session';

// Expose protected methods that allow the renderer process to use
// ipcRenderer without exposing the entire object
contextBridge.exposeInMainWorld('claudar', {
  // Receive session updates from main process
  onSessionsUpdate: (callback: (sessions: SessionInfo[]) => void) => {
    ipcRenderer.on('sessions-update', (_event, sessions) => {
      console.log('Preload received sessions:', sessions?.length);
      callback(sessions);
    });
  },

  // Open a session in terminal
  openSession: (session: SessionInfo) => {
    ipcRenderer.send('open-session', session);
  },

  // Open full TUI
  openTUI: () => {
    ipcRenderer.send('open-tui');
  },

  // Quit application
  quit: () => {
    ipcRenderer.send('quit');
  }
});
