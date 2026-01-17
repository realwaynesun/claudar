// Session state enumeration
export enum SessionState {
  WAITING_INPUT = 'waiting_input',   // Waiting for user input
  EXECUTING = 'executing',           // Claude is working
  STREAMING = 'streaming',           // Receiving API response
  COMPLETED = 'completed',           // Task completed
  IDLE = 'idle',                     // No activity
  DISCONNECTED = 'disconnected'      // Session closed
}

// Session state icons (ASCII-safe for terminal compatibility)
export const StateIcons: Record<SessionState, string> = {
  [SessionState.WAITING_INPUT]: '[!]',
  [SessionState.EXECUTING]: '[*]',
  [SessionState.STREAMING]: '[~]',
  [SessionState.COMPLETED]: '[v]',
  [SessionState.IDLE]: '[.]',
  [SessionState.DISCONNECTED]: '[x]'
};

// Session state labels
export const StateLabels: Record<SessionState, string> = {
  [SessionState.WAITING_INPUT]: 'Waiting for Input',
  [SessionState.EXECUTING]: 'Executing',
  [SessionState.STREAMING]: 'Streaming',
  [SessionState.COMPLETED]: 'Completed',
  [SessionState.IDLE]: 'Idle',
  [SessionState.DISCONNECTED]: 'Disconnected'
};

// History entry from history.jsonl
export interface HistoryEntry {
  sessionId: string;
  project: string;
  display?: string;
  timestamp?: number;
  pastedContents?: Record<string, any>;
}

// JSONL message types
export type MessageType = 'user' | 'assistant' | 'system' | 'result';

// JSONL message structure
export interface JsonlMessage {
  type: MessageType;
  message?: {
    role?: string;
    content?: string | any[];
    model?: string;
  };
  timestamp?: string;
  toolUseId?: string;
  result?: any;
}

// Session information
export interface SessionInfo {
  sessionId: string;
  projectPath: string;
  projectName: string;
  state: SessionState;
  lastActivity: Date;
  lastMessage?: string;
  jsonlPath?: string;
  debugPath?: string;
  todoCount?: number;
  completedTodos?: number;
}

// Todo item structure
export interface TodoItem {
  content: string;
  status: 'pending' | 'in_progress' | 'completed';
  activeForm?: string;
}

// Todo file structure
export interface TodoFile {
  todos: TodoItem[];
}

// Notification event
export interface NotificationEvent {
  sessionId: string;
  projectName: string;
  previousState: SessionState;
  currentState: SessionState;
  message?: string;
}
