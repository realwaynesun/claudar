import * as fs from 'fs';
import * as path from 'path';
import { JsonlMessage, HistoryEntry } from '../types/session';

// Read the last N lines from a JSONL file efficiently
export function readLastLines(filePath: string, lineCount: number = 10): string[] {
  try {
    if (!fs.existsSync(filePath)) {
      return [];
    }

    const content = fs.readFileSync(filePath, 'utf-8');
    const lines = content.trim().split('\n').filter(line => line.trim());
    return lines.slice(-lineCount);
  } catch (error) {
    return [];
  }
}

// Parse a JSONL line safely
export function parseJsonlLine<T>(line: string): T | null {
  try {
    return JSON.parse(line) as T;
  } catch {
    return null;
  }
}

// Read all entries from a JSONL file
export function readJsonlFile<T>(filePath: string): T[] {
  try {
    if (!fs.existsSync(filePath)) {
      return [];
    }

    const content = fs.readFileSync(filePath, 'utf-8');
    const lines = content.trim().split('\n').filter(line => line.trim());

    return lines
      .map(line => parseJsonlLine<T>(line))
      .filter((entry): entry is T => entry !== null);
  } catch (error) {
    return [];
  }
}

// Get the last message from a JSONL file
export function getLastMessage(filePath: string): JsonlMessage | null {
  const lines = readLastLines(filePath, 5);

  for (let i = lines.length - 1; i >= 0; i--) {
    const message = parseJsonlLine<JsonlMessage>(lines[i]);
    if (message && message.type) {
      return message;
    }
  }

  return null;
}

// Get file modification time
export function getFileModTime(filePath: string): Date | null {
  try {
    if (!fs.existsSync(filePath)) {
      return null;
    }
    const stats = fs.statSync(filePath);
    return stats.mtime;
  } catch {
    return null;
  }
}

// Get file size
export function getFileSize(filePath: string): number {
  try {
    if (!fs.existsSync(filePath)) {
      return 0;
    }
    const stats = fs.statSync(filePath);
    return stats.size;
  } catch {
    return 0;
  }
}

// Extract project name from path
export function getProjectName(projectPath: string): string {
  // Handle both normal paths (/Users/foo/bar) and encoded paths (-Users-foo-bar)
  const normalized = projectPath.startsWith('-')
    ? projectPath.replace(/^-/, '/').replace(/-/g, '/')
    : projectPath;
  const parts = normalized.split('/').filter(Boolean);
  return parts[parts.length - 1] || 'Unknown';
}

// Convert project path format to actual path
export function convertProjectPath(encodedPath: string): string {
  // Handle the Claude Code path encoding: -Users-waynesun-project becomes /Users/waynesun/project
  return encodedPath.replace(/^-/, '/').replace(/-/g, '/');
}

// Check if a file was modified recently (within seconds)
export function isRecentlyModified(filePath: string, seconds: number = 5): boolean {
  const modTime = getFileModTime(filePath);
  if (!modTime) return false;

  const now = new Date();
  const diff = (now.getTime() - modTime.getTime()) / 1000;
  return diff < seconds;
}

// Format relative time
export function formatRelativeTime(date: Date): string {
  const now = new Date();
  const diff = Math.floor((now.getTime() - date.getTime()) / 1000);

  if (diff < 60) {
    return `${diff} seconds ago`;
  } else if (diff < 3600) {
    const minutes = Math.floor(diff / 60);
    return `${minutes} minute${minutes > 1 ? 's' : ''} ago`;
  } else if (diff < 86400) {
    const hours = Math.floor(diff / 3600);
    return `${hours} hour${hours > 1 ? 's' : ''} ago`;
  } else {
    const days = Math.floor(diff / 86400);
    return `${days} day${days > 1 ? 's' : ''} ago`;
  }
}
