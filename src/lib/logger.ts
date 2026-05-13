type LogLevel = 'debug' | 'info' | 'warn' | 'error';

interface LogEntry {
  level: LogLevel;
  message: string;
  timestamp: string;
  context?: Record<string, unknown>;
}

function createEntry(
  level: LogLevel,
  message: string,
  context?: Record<string, unknown>,
): LogEntry {
  return {
    level,
    message,
    timestamp: new Date().toISOString(),
    context,
  };
}

function emit(entry: LogEntry) {
  const method = entry.level === 'error' ? 'error' : entry.level === 'warn' ? 'warn' : 'log';
  // eslint-disable-next-line no-console
  console[method](JSON.stringify(entry));
}

export const logger = {
  debug: (message: string, context?: Record<string, unknown>) =>
    process.env.NODE_ENV === 'development' && emit(createEntry('debug', message, context)),
  info: (message: string, context?: Record<string, unknown>) =>
    emit(createEntry('info', message, context)),
  warn: (message: string, context?: Record<string, unknown>) =>
    emit(createEntry('warn', message, context)),
  error: (message: string, context?: Record<string, unknown>) =>
    emit(createEntry('error', message, context)),
} as const;
