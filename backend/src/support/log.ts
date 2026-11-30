/**
 * Console logging in the same shape the original application used:
 * `2024-05-01T10:15:30.123+00:00 INFO  [main] BookingService - message`.
 *
 * Messages use `{}` placeholders, filled from the arguments in order. A trailing Error
 * argument without a placeholder is printed with its stack, as SLF4J did.
 */

const LEVELS = { TRACE: 0, DEBUG: 1, INFO: 2, WARN: 3, ERROR: 4, OFF: 5 } as const;
type Level = keyof typeof LEVELS;

let threshold: number = LEVELS.INFO;

export function setLogLevel(level: string): void {
  const normalised = level.toUpperCase() as Level;
  threshold = LEVELS[normalised] ?? LEVELS.INFO;
}

function timestamp(date: Date): string {
  return date.toISOString().replace('Z', '+00:00');
}

function format(message: string, args: unknown[]): { text: string; error?: Error } {
  let index = 0;
  const text = message.replace(/\{\}/g, () => {
    const value = args[index++];
    return value instanceof Error ? value.message : String(value);
  });
  const remaining = args.slice(index);
  const error = remaining.find((value): value is Error => value instanceof Error);
  return { text, error };
}

export interface Logger {
  trace(message: string, ...args: unknown[]): void;
  debug(message: string, ...args: unknown[]): void;
  info(message: string, ...args: unknown[]): void;
  warn(message: string, ...args: unknown[]): void;
  error(message: string, ...args: unknown[]): void;
}

export function getLogger(name: string): Logger {
  const write = (level: Level, message: string, args: unknown[]) => {
    if (LEVELS[level] < threshold) {
      return;
    }
    const { text, error } = format(message, args);
    const line = `${timestamp(new Date())} ${level.padEnd(5)} [main] ${name} - ${text}`;
    const stream = LEVELS[level] >= LEVELS.WARN ? process.stderr : process.stdout;
    stream.write(line + '\n');
    if (error?.stack) {
      stream.write(error.stack + '\n');
    }
  };
  return {
    trace: (message, ...args) => write('TRACE', message, args),
    debug: (message, ...args) => write('DEBUG', message, args),
    info: (message, ...args) => write('INFO', message, args),
    warn: (message, ...args) => write('WARN', message, args),
    error: (message, ...args) => write('ERROR', message, args),
  };
}
