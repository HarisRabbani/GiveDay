/**
 * Every configurable policy value for GiveDay, read from the environment.
 *
 * Variable names, defaults and accepted formats match the original application.yml, so an
 * existing `.env` or Compose file keeps working unchanged. Nothing an operator may
 * reasonably want to change should be hard-coded elsewhere in the application.
 */

export interface GiveDayConfig {
  profiles: string[];
  serverPort: number;
  appUrl: string;
  db: {
    host: string;
    port: number;
    name: string;
    user: string;
    password: string;
    poolSize: number;
    initFailTimeoutMs: number;
  };
  session: {
    timeoutMs: number;
    cookieSecure: boolean;
  };
  upload: {
    maxFileSizeBytes: number;
    maxRequestSizeBytes: number;
  };
  smtp: {
    host: string;
    port: number;
    username: string;
    password: string;
    auth: boolean;
    starttls: boolean;
  };
  openApiEnabled: boolean;
  logLevel: string;
  demoData: {
    enabled: boolean;
    allowInProduction: boolean;
    seedId: string;
    seedVersion: string;
    randomSeed: bigint;
  };
  bootstrapAdmin: {
    email: string;
    password: string;
  };
  storage: {
    directory: string;
    maxFileSizeBytes: number;
    maxImagesPerEntity: number;
    maxImageDimension: number;
    thumbnailDimension: number;
  };
  security: {
    devOrigins: string[];
    bcryptStrength: number;
    trustedProxies: string[];
    contentSecurityPolicy: string;
  };
  rateLimit: {
    enabled: boolean;
    loginPerMinute: number;
    registrationPerHour: number;
    passwordResetPerHour: number;
    messagesPerMinute: number;
    reportsPerHour: number;
  };
  tokens: {
    emailVerificationTtlMs: number;
    passwordResetTtlMs: number;
  };
  freshness: {
    staleAfter: Period;
    remindBefore: Period;
    checkCron: string;
  };
  savedSearch: {
    alertCron: string;
    maxOpportunitiesPerAlert: number;
  };
  reminders: {
    bookingCron: string;
    daysBefore: number[];
  };
  invitations: {
    defaultTtlDays: number;
    expiryCron: string;
  };
  search: {
    defaultPageSize: number;
    maxPageSize: number;
    defaultRadiusKm: number;
  };
  email: {
    enabled: boolean;
    fromAddress: string;
    fromName: string;
  };
  availability: {
    expiryCron: string;
  };
  waitlist: {
    offerTtlHours: number;
    reclaimCron: string;
  };
}

/** A calendar period (java.time.Period): years, months and days. */
export interface Period {
  years: number;
  months: number;
  days: number;
}

/**
 * Defence in depth for a site that renders text other people wrote.
 *
 * `style-src` allows inline styles because Leaflet and React both set them on elements;
 * scripts are given no such latitude, which is the part that matters. The image allowance
 * covers the OpenStreetMap tile servers the map uses and the data/blob URIs Leaflet uses
 * for its markers.
 */
export const DEFAULT_CSP =
  "default-src 'self'; " +
  "script-src 'self'; " +
  "style-src 'self' 'unsafe-inline'; " +
  "img-src 'self' data: blob: https://*.tile.openstreetmap.org; " +
  "font-src 'self' data:; " +
  "connect-src 'self'; " +
  "object-src 'none'; " +
  "base-uri 'self'; " +
  "form-action 'self'; " +
  "frame-ancestors 'none'";

type Env = Record<string, string | undefined>;

/**
 * The bare `--create-with-dummy-data` flag, plus any `--key=value` pairs, read from the
 * command line. Command-line values take precedence over the environment, as they did
 * for the Spring Boot application.
 */
export function parseCommandLine(args: string[]): Record<string, string> {
  const result: Record<string, string> = {};
  for (const arg of args) {
    if (arg === '--create-with-dummy-data') {
      result['giveday.demo-data.enabled'] = 'true';
      continue;
    }
    const match = /^--([^=]+)=(.*)$/.exec(arg);
    if (match) {
      result[match[1]] = match[2];
    }
  }
  return result;
}

export function loadConfig(env: Env = process.env, args: string[] = []): GiveDayConfig {
  const cli = parseCommandLine(args);
  const get = (name: string, fallback: string, ...propertyNames: string[]): string => {
    for (const property of propertyNames) {
      if (cli[property] !== undefined) return cli[property];
    }
    const value = env[name];
    return value === undefined ? fallback : value;
  };

  const profiles = splitList(get('APP_PROFILES', '', 'app.profiles'));
  const prod = profiles.includes('prod');

  // A `${VAR:}` placeholder would turn the policy off whenever the variable is unset, so
  // only an explicitly present variable overrides the default; blank sends no policy.
  const csp = env.GIVEDAY_SECURITY_CONTENTSECURITYPOLICY ?? env.GIVEDAY_SECURITY_CONTENT_SECURITY_POLICY;

  return {
    profiles,
    serverPort: int(get('SERVER_PORT', '8080', 'server.port')),
    appUrl: get('APP_URL', 'http://localhost:8080', 'giveday.app-url'),
    db: {
      host: get('DB_HOST', 'localhost'),
      port: int(get('DB_PORT', '5432')),
      name: get('DB_NAME', 'giveday'),
      user: get('DB_USERNAME', 'giveday'),
      password: get('DB_PASSWORD', 'giveday'),
      poolSize: int(get('DB_POOL_SIZE', '10')),
      initFailTimeoutMs: int(get('DB_INIT_FAIL_TIMEOUT_MS', '60000')),
    },
    session: {
      timeoutMs: parseDuration(get('SESSION_TIMEOUT', '12h'), 's'),
      // The prod profile always requires a secure cookie, whatever COOKIE_SECURE says.
      cookieSecure: prod || bool(get('COOKIE_SECURE', 'false')),
    },
    upload: {
      maxFileSizeBytes: parseDataSize(get('MAX_UPLOAD_SIZE', '8MB')),
      maxRequestSizeBytes: parseDataSize(get('MAX_REQUEST_SIZE', '24MB')),
    },
    smtp: {
      host: get('SMTP_HOST', 'localhost'),
      port: int(get('SMTP_PORT', '1025')),
      username: get('SMTP_USERNAME', ''),
      password: get('SMTP_PASSWORD', ''),
      auth: bool(get('SMTP_AUTH', 'false')),
      starttls: bool(get('SMTP_STARTTLS', 'false')),
    },
    openApiEnabled: bool(get('OPENAPI_ENABLED', prod ? 'false' : 'true')),
    logLevel: get('LOG_LEVEL', 'INFO').toUpperCase(),
    demoData: {
      enabled: bool(get('CREATE_WITH_DUMMY_DATA', 'false', 'giveday.demo-data.enabled')),
      allowInProduction: bool(
        get('ALLOW_DUMMY_DATA_IN_PRODUCTION', 'false', 'giveday.demo-data.allow-in-production'),
      ),
      seedId: 'demo-data-v1',
      seedVersion: '1',
      randomSeed: BigInt(get('DEMO_RANDOM_SEED', '20240101', 'giveday.demo-data.random-seed')),
    },
    bootstrapAdmin: {
      email: get('BOOTSTRAP_ADMIN_EMAIL', ''),
      password: get('BOOTSTRAP_ADMIN_PASSWORD', ''),
    },
    storage: {
      directory: get('UPLOAD_DIR', './data/uploads'),
      maxFileSizeBytes: int(get('MAX_UPLOAD_BYTES', '8388608')),
      maxImagesPerEntity: int(get('MAX_IMAGES_PER_ENTITY', '10')),
      maxImageDimension: int(get('MAX_IMAGE_DIMENSION', '2000')),
      thumbnailDimension: int(get('THUMBNAIL_DIMENSION', '480')),
    },
    security: {
      devOrigins: splitList(get('FRONTEND_DEV_ORIGIN', '')),
      bcryptStrength: int(get('BCRYPT_STRENGTH', '12')),
      trustedProxies: splitList(get('TRUSTED_PROXIES', '')),
      contentSecurityPolicy: csp === undefined ? DEFAULT_CSP : csp,
    },
    rateLimit: {
      enabled: bool(get('RATE_LIMIT_ENABLED', 'true')),
      loginPerMinute: int(get('RATE_LIMIT_LOGIN', '10')),
      registrationPerHour: int(get('RATE_LIMIT_REGISTRATION', '5')),
      passwordResetPerHour: int(get('RATE_LIMIT_PASSWORD_RESET', '5')),
      messagesPerMinute: int(get('RATE_LIMIT_MESSAGES', '20')),
      reportsPerHour: int(get('RATE_LIMIT_REPORTS', '10')),
    },
    tokens: {
      emailVerificationTtlMs: parseDuration(get('EMAIL_VERIFICATION_TTL', 'PT48H'), 'ms'),
      passwordResetTtlMs: parseDuration(get('PASSWORD_RESET_TTL', 'PT2H'), 'ms'),
    },
    freshness: {
      staleAfter: parsePeriod(get('OPPORTUNITY_STALE_AFTER', 'P90D')),
      remindBefore: parsePeriod(get('OPPORTUNITY_REMIND_BEFORE', 'P14D')),
      checkCron: get('FRESHNESS_CRON', '0 15 2 * * *'),
    },
    savedSearch: {
      alertCron: get('SAVED_SEARCH_CRON', '0 0 7 * * *'),
      maxOpportunitiesPerAlert: 10,
    },
    reminders: {
      bookingCron: get('BOOKING_REMINDER_CRON', '0 30 6 * * *'),
      daysBefore: splitList(get('BOOKING_REMINDER_DAYS', '7,1')).map(int),
    },
    invitations: {
      defaultTtlDays: int(get('INVITATION_TTL_DAYS', '21')),
      expiryCron: get('INVITATION_EXPIRY_CRON', '0 20 2 * * *'),
    },
    search: {
      defaultPageSize: 20,
      maxPageSize: 100,
      defaultRadiusKm: 25,
    },
    email: {
      enabled: bool(get('EMAIL_ENABLED', 'true')),
      fromAddress: get('EMAIL_FROM', 'no-reply@giveday.local'),
      fromName: get('EMAIL_FROM_NAME', 'GiveDay'),
    },
    availability: {
      expiryCron: get('AVAILABILITY_EXPIRY_CRON', '0 10 2 * * *'),
    },
    waitlist: {
      offerTtlHours: int(get('WAITLIST_OFFER_TTL_HOURS', '48')),
      reclaimCron: get('WAITLIST_RECLAIM_CRON', '0 5 * * * *'),
    },
  };
}

/** True when the bootstrap administrator has both an address and a password. */
export function isBootstrapAdminConfigured(config: GiveDayConfig): boolean {
  return config.bootstrapAdmin.email.trim() !== '' && config.bootstrapAdmin.password.trim() !== '';
}

function splitList(value: string): string[] {
  return value
    .split(',')
    .map((part) => part.trim())
    .filter((part) => part !== '');
}

function int(value: string): number {
  const parsed = Number.parseInt(value.trim(), 10);
  if (Number.isNaN(parsed)) {
    throw new Error(`Invalid integer configuration value: ${value}`);
  }
  return parsed;
}

function bool(value: string): boolean {
  return value.trim().toLowerCase() === 'true';
}

const SIMPLE_DURATION_UNITS: Record<string, number> = {
  ns: 1e-6,
  us: 1e-3,
  ms: 1,
  s: 1000,
  m: 60_000,
  h: 3_600_000,
  d: 86_400_000,
};

/**
 * Parses a duration in either ISO-8601 form (`PT48H`, `P2DT3H`) or Spring's simple form
 * (`12h`, `30m`, `500ms`). A bare number uses `defaultUnit`, as Spring's binder did.
 */
export function parseDuration(value: string, defaultUnit: 'ms' | 's'): number {
  const text = value.trim();
  if (/^-?\d+$/.test(text)) {
    return Number(text) * SIMPLE_DURATION_UNITS[defaultUnit];
  }
  const simple = /^(-?\d+)(ns|us|ms|s|m|h|d)$/i.exec(text);
  if (simple) {
    return Number(simple[1]) * SIMPLE_DURATION_UNITS[simple[2].toLowerCase()];
  }
  const iso = /^P(?:(\d+)D)?(?:T(?:(\d+)H)?(?:(\d+)M)?(?:(\d+(?:\.\d+)?)S)?)?$/i.exec(text);
  if (iso && text.toUpperCase() !== 'P' && text.toUpperCase() !== 'PT') {
    const [, days, hours, minutes, seconds] = iso;
    return (
      Number(days ?? 0) * 86_400_000 +
      Number(hours ?? 0) * 3_600_000 +
      Number(minutes ?? 0) * 60_000 +
      Number(seconds ?? 0) * 1000
    );
  }
  throw new Error(`Invalid duration configuration value: ${value}`);
}

/** Parses a period in ISO-8601 form (`P90D`, `P1Y2M`) or simple form (`90d`, `2w`). */
export function parsePeriod(value: string): Period {
  const text = value.trim();
  if (/^-?\d+$/.test(text)) {
    return { years: 0, months: 0, days: Number(text) };
  }
  const simple = /^(-?\d+)([dwmy])$/i.exec(text);
  if (simple) {
    const amount = Number(simple[1]);
    switch (simple[2].toLowerCase()) {
      case 'd':
        return { years: 0, months: 0, days: amount };
      case 'w':
        return { years: 0, months: 0, days: amount * 7 };
      case 'm':
        return { years: 0, months: amount, days: 0 };
      default:
        return { years: amount, months: 0, days: 0 };
    }
  }
  const iso = /^P(?:(-?\d+)Y)?(?:(-?\d+)M)?(?:(-?\d+)W)?(?:(-?\d+)D)?$/i.exec(text);
  if (iso && text.toUpperCase() !== 'P') {
    const [, years, months, weeks, days] = iso;
    return {
      years: Number(years ?? 0),
      months: Number(months ?? 0),
      days: Number(weeks ?? 0) * 7 + Number(days ?? 0),
    };
  }
  throw new Error(`Invalid period configuration value: ${value}`);
}

const DATA_SIZE_UNITS: Record<string, number> = {
  B: 1,
  KB: 1024,
  MB: 1024 ** 2,
  GB: 1024 ** 3,
  TB: 1024 ** 4,
};

/** Parses a data size such as `8MB`; a bare number is bytes. */
export function parseDataSize(value: string): number {
  const match = /^(\d+)\s*(B|KB|MB|GB|TB)?$/i.exec(value.trim());
  if (!match) {
    throw new Error(`Invalid data size configuration value: ${value}`);
  }
  return Number(match[1]) * DATA_SIZE_UNITS[(match[2] ?? 'B').toUpperCase()];
}

let current: GiveDayConfig | undefined;

/** The configuration the running application was started with. */
export function config(): GiveDayConfig {
  if (!current) {
    current = loadConfig();
  }
  return current;
}

/** Installs the configuration for this process (the entry point and tests call this). */
export function setConfig(next: GiveDayConfig): void {
  current = next;
}
