export type LogLevel = "debug" | "info" | "warn" | "error";

const LEVELS: Record<LogLevel, number> = {
  debug: 10,
  info: 20,
  warn: 30,
  error: 40,
};

export interface LogFields {
  request_id?: string;
  user_id?: string;
  method?: string;
  path?: string;
  status?: number;
  duration_ms?: number;
  bytes?: number;
  [key: string]: unknown;
}

export interface Logger {
  debug(msg: string, fields?: LogFields): void;
  info(msg: string, fields?: LogFields): void;
  warn(msg: string, fields?: LogFields): void;
  error(msg: string, fields?: LogFields): void;
}

export function createLogger(minLevel: LogLevel = "info"): Logger {
  const threshold = LEVELS[minLevel];

  function emit(level: LogLevel, msg: string, fields?: LogFields): void {
    if (LEVELS[level] < threshold) return;
    const entry = {
      ts: new Date().toISOString(),
      level,
      msg,
      ...fields,
    };
    const line = JSON.stringify(entry);
    if (level === "error") {
      console.error(line);
    } else if (level === "warn") {
      console.warn(line);
    } else {
      console.log(line);
    }
  }

  return {
    debug: (msg, fields) => emit("debug", msg, fields),
    info: (msg, fields) => emit("info", msg, fields),
    warn: (msg, fields) => emit("warn", msg, fields),
    error: (msg, fields) => emit("error", msg, fields),
  };
}
