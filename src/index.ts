#!/usr/bin/env node

import { Command } from 'commander';
import { SessionWatcher } from './core/SessionWatcher';
import { SessionScanner } from './core/SessionScanner';
import { NotificationManager } from './core/NotificationManager';
import { TUIView } from './ui/TUIView';
import { SessionState, StateIcons, StateLabels } from './types/session';
import { formatRelativeTime } from './utils/jsonl';

const program = new Command();

program
  .name('claude-monitor')
  .description('Monitor multiple Claude Code terminal sessions')
  .version('1.0.0');

// Default command: start TUI
program
  .command('tui', { isDefault: true })
  .description('Start the interactive TUI interface')
  .action(() => {
    const watcher = new SessionWatcher();
    const notificationManager = new NotificationManager();
    const tui = new TUIView(watcher, notificationManager);
    tui.start();
  });

// List command: show current sessions
program
  .command('list')
  .alias('ls')
  .description('List all active Claude Code sessions')
  .option('-j, --json', 'Output as JSON')
  .action((options) => {
    const scanner = new SessionScanner();
    const sessions = scanner.scanSessions();

    if (options.json) {
      console.log(JSON.stringify(sessions, null, 2));
      return;
    }

    if (sessions.length === 0) {
      console.log('No active Claude Code sessions found.');
      return;
    }

    console.log('\nActive Claude Code Sessions:\n');
    console.log('─'.repeat(80));

    for (const session of sessions) {
      const icon = StateIcons[session.state];
      const stateLabel = StateLabels[session.state];
      const shortId = session.sessionId.substring(0, 8);
      const relativeTime = formatRelativeTime(session.lastActivity);

      console.log(`${icon} ${session.projectName} [${shortId}]`);
      console.log(`   State: ${stateLabel}`);
      console.log(`   Path: ${session.projectPath}`);
      console.log(`   Last Activity: ${relativeTime}`);
      if (session.lastMessage) {
        console.log(`   Message: ${session.lastMessage}`);
      }
      console.log('─'.repeat(80));
    }
  });

// Watch command: monitor with notifications only (no TUI)
program
  .command('watch')
  .description('Monitor sessions and send notifications (background mode)')
  .action(() => {
    console.log('Starting Claude Monitor in watch mode...');
    console.log('Press Ctrl+C to stop.\n');

    const watcher = new SessionWatcher();
    const notificationManager = new NotificationManager();

    watcher.on('state-change', (session, previousState: SessionState) => {
      const icon = StateIcons[session.state];
      const prevIcon = StateIcons[previousState as SessionState];
      console.log(
        `[${new Date().toLocaleTimeString()}] ${session.projectName}: ${prevIcon} → ${icon}`
      );
      notificationManager.handleStateChange(session, previousState);
    });

    watcher.on('new-session', (session) => {
      const icon = StateIcons[session.state];
      console.log(
        `[${new Date().toLocaleTimeString()}] New session: ${session.projectName} ${icon}`
      );
    });

    watcher.start();

    // Handle graceful shutdown
    process.on('SIGINT', () => {
      console.log('\nStopping Claude Monitor...');
      watcher.stop();
      process.exit(0);
    });
  });

// Status command: show summary
program
  .command('status')
  .description('Show a brief status summary')
  .action(() => {
    const scanner = new SessionScanner();
    const sessions = scanner.scanSessions();
    const waiting = scanner.getWaitingSessions();
    const active = scanner.getActiveSessions();

    console.log('\nClaude Code Status Summary:\n');
    console.log(`  Total Sessions: ${sessions.length}`);
    console.log(`  ⏳ Waiting for Input: ${waiting.length}`);
    console.log(`  ⚙️  Active: ${active.length}`);

    if (waiting.length > 0) {
      console.log('\nSessions waiting for input:');
      for (const session of waiting) {
        console.log(`  - ${session.projectName} (${session.sessionId.substring(0, 8)})`);
      }
    }
  });

program.parse();
