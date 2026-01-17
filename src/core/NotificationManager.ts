import { execFile } from 'child_process';
import { SessionInfo, SessionState, NotificationEvent, StateLabels } from '../types/session';

export class NotificationManager {
  private lastNotification: Map<string, number> = new Map();
  private readonly cooldownMs = 30000; // 30 seconds cooldown

  // Send a macOS notification using osascript
  sendNotification(title: string, message: string, subtitle?: string): void {
    const safeTitle = this.sanitize(title);
    const safeMessage = this.sanitize(message);
    const safeSubtitle = subtitle ? this.sanitize(subtitle) : '';

    const script = safeSubtitle
      ? `display notification "${safeMessage}" with title "${safeTitle}" subtitle "${safeSubtitle}" sound name "Glass"`
      : `display notification "${safeMessage}" with title "${safeTitle}" sound name "Glass"`;

    // Use execFile with -e argument to avoid shell escaping issues
    execFile('osascript', ['-e', script], (error) => {
      // Silently ignore errors - notifications are not critical
    });
  }

  // Sanitize string for AppleScript - very aggressive cleaning
  private sanitize(str: string): string {
    return str
      .replace(/[^\w\s\-\.\,\!\?\:\;]/g, '') // Only allow basic chars
      .replace(/\s+/g, ' ')
      .trim()
      .substring(0, 80);
  }

  // Handle session state change
  handleStateChange(session: SessionInfo, previousState: SessionState): void {
    // Check cooldown
    const lastTime = this.lastNotification.get(session.sessionId) || 0;
    const now = Date.now();

    if (now - lastTime < this.cooldownMs) {
      return; // Still in cooldown period
    }

    // Notify when transitioning to waiting for input
    if (session.state === SessionState.WAITING_INPUT &&
        (previousState === SessionState.EXECUTING || previousState === SessionState.STREAMING)) {
      this.notifyWaitingForInput(session);
      this.lastNotification.set(session.sessionId, now);
    }

    // Notify when task is completed
    if (session.state === SessionState.COMPLETED && previousState !== SessionState.COMPLETED) {
      this.notifyTaskCompleted(session);
      this.lastNotification.set(session.sessionId, now);
    }
  }

  // Notify that session is waiting for input
  private notifyWaitingForInput(session: SessionInfo): void {
    this.sendNotification(
      'Claude Code - Input Required',
      session.lastMessage || 'Waiting for your input',
      session.projectName
    );
  }

  // Notify that task is completed
  private notifyTaskCompleted(session: SessionInfo): void {
    const todoProgress = session.todoCount && session.todoCount > 0
      ? ` (${session.completedTodos}/${session.todoCount} tasks)`
      : '';

    this.sendNotification(
      'Claude Code - Task Completed',
      `Session finished${todoProgress}`,
      session.projectName
    );
  }

  // Send a custom notification
  notifyCustom(event: NotificationEvent): void {
    const lastTime = this.lastNotification.get(event.sessionId) || 0;
    const now = Date.now();

    if (now - lastTime < this.cooldownMs) {
      return;
    }

    const stateLabel = StateLabels[event.currentState];
    this.sendNotification(
      `Claude Code - ${event.projectName}`,
      event.message || `State changed to: ${stateLabel}`,
      `Previous: ${StateLabels[event.previousState]}`
    );

    this.lastNotification.set(event.sessionId, now);
  }

  // Clear cooldown for a session
  clearCooldown(sessionId: string): void {
    this.lastNotification.delete(sessionId);
  }

  // Clear all cooldowns
  clearAllCooldowns(): void {
    this.lastNotification.clear();
  }

}
