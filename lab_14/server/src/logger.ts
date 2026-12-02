/**
 * Structured logger: writes one JSON object per line to server/logs/app.log and echoes it to the console.
 * Usage: logger.info("chat.answered", { durationMs: 812, sourcesCount: 2 })
 */
import { appendFileSync, mkdirSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

type Level = "info" | "warn" | "error";
type Fields = Record<string, unknown>;

const logDir = path.join(path.dirname(fileURLToPath(import.meta.url)), "..", "logs");
const logFile = path.join(logDir, "app.log");
mkdirSync(logDir, { recursive: true });

/** Serializes one log entry as a JSON line, expanding Error objects into name, message and stack. */
function format(level: Level, event: string, fields: Fields): string {
  const entry = { time: new Date().toISOString(), level, event, ...fields };
  return JSON.stringify(entry, (_key, value) =>
    value instanceof Error ? { name: value.name, message: value.message, stack: value.stack } : value
  );
}

/** Appends a log entry to the log file (synchronously, so it is not lost on crash) and prints it. */
function write(level: Level, event: string, fields: Fields): void {
  const line = format(level, event, fields);
  appendFileSync(logFile, line + "\n");
  if (level === "error") console.error(line);
  else console.log(line);
}

export const logger = {
  info: (event: string, fields: Fields = {}) => write("info", event, fields),
  warn: (event: string, fields: Fields = {}) => write("warn", event, fields),
  error: (event: string, fields: Fields = {}) => write("error", event, fields),
};
