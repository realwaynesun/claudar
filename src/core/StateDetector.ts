import * as fs from 'fs';
import { SessionState, JsonlMessage } from '../types/session';
import { readLastLines, parseJsonlLine, getFileModTime, isRecentlyModified } from '../utils/jsonl';

export class StateDetector {
  private readonly debugActivityThreshold = 30; // seconds - debug file activity threshold
  private readonly activeThreshold = 60; // seconds - considered running/active
  private readonly waitingThreshold = 300; // 5 minutes - considered waiting

  // Quick state detection based only on file modification times (fast)
  detectStateQuick(jsonlPath: string, debugPath?: string): SessionState {
    if (!fs.existsSync(jsonlPath)) {
      return SessionState.DISCONNECTED;
    }

    const modTime = getFileModTime(jsonlPath);
    if (!modTime) {
      return SessionState.DISCONNECTED;
    }

    const secondsAgo = (Date.now() - modTime.getTime()) / 1000;

    // Check debug file for very recent activity
    const debugActive = debugPath ? isRecentlyModified(debugPath, this.debugActivityThreshold) : false;

    if (debugActive || secondsAgo < this.activeThreshold) {
      return SessionState.EXECUTING; // Green - active
    }

    if (secondsAgo < this.waitingThreshold) {
      return SessionState.WAITING_INPUT; // Yellow - waiting
    }

    return SessionState.IDLE; // Gray - idle
  }

  // Detect session state from JSONL and debug files (full analysis)
  detectState(jsonlPath: string, debugPath?: string): SessionState {
    if (!fs.existsSync(jsonlPath)) {
      return SessionState.DISCONNECTED;
    }

    const lastMessage = this.getLastJsonlMessage(jsonlPath);
    if (!lastMessage) {
      return SessionState.IDLE;
    }

    const debugActive = debugPath ? isRecentlyModified(debugPath, this.debugActivityThreshold) : false;
    const jsonlActive = isRecentlyModified(jsonlPath, this.debugActivityThreshold);

    // Check for streaming state (debug log has recent activity)
    if (debugActive && this.isStreamingFromDebug(debugPath!)) {
      return SessionState.STREAMING;
    }

    // Determine state based on last message type
    switch (lastMessage.type) {
      case 'assistant':
        // If assistant message and no recent activity, waiting for input
        if (!debugActive && !jsonlActive) {
          return SessionState.WAITING_INPUT;
        }
        // If there's recent activity, might still be processing
        return SessionState.EXECUTING;

      case 'user':
        // User message means Claude should be responding
        if (debugActive || jsonlActive) {
          return SessionState.EXECUTING;
        }
        // No activity after user message - might be waiting or disconnected
        return SessionState.WAITING_INPUT;

      case 'result':
        // Tool result, Claude should be processing
        if (debugActive || jsonlActive) {
          return SessionState.EXECUTING;
        }
        return SessionState.WAITING_INPUT;

      default:
        if (debugActive || jsonlActive) {
          return SessionState.EXECUTING;
        }
        return SessionState.IDLE;
    }
  }

  // Check if debug log indicates streaming
  private isStreamingFromDebug(debugPath: string): boolean {
    try {
      if (!fs.existsSync(debugPath)) return false;

      const lastLines = readLastLines(debugPath, 20);
      const recentText = lastLines.join('\n').toLowerCase();

      // Look for streaming indicators
      return recentText.includes('stream') ||
             recentText.includes('chunk') ||
             recentText.includes('receiving');
    } catch {
      return false;
    }
  }

  // Get the last message from JSONL
  private getLastJsonlMessage(jsonlPath: string): JsonlMessage | null {
    const lines = readLastLines(jsonlPath, 5);

    for (let i = lines.length - 1; i >= 0; i--) {
      const message = parseJsonlLine<JsonlMessage>(lines[i]);
      if (message && message.type) {
        return message;
      }
    }

    return null;
  }

  // Get the last user message content for display (skips tool results)
  getLastUserMessage(jsonlPath: string): string | undefined {
    const lines = readLastLines(jsonlPath, 200); // Read more lines to find actual user input

    for (let i = lines.length - 1; i >= 0; i--) {
      const message = parseJsonlLine<JsonlMessage>(lines[i]);
      if (message?.type === 'user' && message.message?.content) {
        const content = message.message.content;
        if (typeof content === 'string') {
          return this.truncateMessage(content);
        }
        if (Array.isArray(content)) {
          // Only look for actual user text input, skip tool_result
          const textPart = content.find((p: any) => p.type === 'text');
          if (textPart?.text) {
            return this.truncateMessage(textPart.text);
          }
          // This is a tool_result message, continue searching for real user input
        }
      }
    }

    return undefined;
  }

  // Get the last assistant message content for display
  getLastAssistantMessage(jsonlPath: string): string | undefined {
    const lines = readLastLines(jsonlPath, 20);

    for (let i = lines.length - 1; i >= 0; i--) {
      const message = parseJsonlLine<JsonlMessage>(lines[i]);
      if (message?.type === 'assistant' && message.message?.content) {
        const content = message.message.content;
        if (typeof content === 'string') {
          return this.truncateMessage(content);
        }
        if (Array.isArray(content)) {
          const textPart = content.find((p: any) => p.type === 'text');
          if (textPart?.text) {
            return this.truncateMessage(textPart.text);
          }
        }
      }
    }

    return undefined;
  }

  // Truncate message for display
  private truncateMessage(message: string, maxLength: number = 100): string {
    const cleaned = message.replace(/\n/g, ' ').trim();
    if (cleaned.length <= maxLength) {
      return cleaned;
    }
    return cleaned.substring(0, maxLength - 3) + '...';
  }

  // Check if state indicates waiting for user
  isWaitingForUser(state: SessionState): boolean {
    return state === SessionState.WAITING_INPUT;
  }

  // Check if state indicates active work
  isActive(state: SessionState): boolean {
    return state === SessionState.EXECUTING || state === SessionState.STREAMING;
  }
}
