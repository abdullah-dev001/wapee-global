#!/usr/bin/env node
/**
 * Full backup of the PROD database (schema + data): `npm run backup:prod`.
 *
 *   ~/wapee-backups/<YYYY-MM-DD>.sql.gz   plain pg_dump, gzipped; a second run on the same day
 *                                         replaces that day's file. The newest 8 are kept.
 * Prints only "<file name>  <size>"; errors go to stderr with a non-zero exit.
 *
 * Connection: PROD_DB_URL in ~/.wapee-e2e/prod.env (mode 600, outside the repo), the Supabase
 * SESSION POOLER string (port 5432), e.g.
 *   PROD_DB_URL=postgresql://postgres.<prod ref>:<db password>@aws-0-ap-northeast-2.pooler.supabase.com:5432/postgres
 * The direct host (db.<ref>.supabase.co) is IPv6-only and unreachable on IPv4 networks.
 * The script refuses any URL that is not the prod project.
 *
 * pg_dump must be at least the server's major version (prod: Postgres 17). A local pg_dump that
 * is new enough is used; otherwise the official postgres:<major>-alpine image via Docker.
 * The password never appears in a command line (PGPASSWORD in the child environment only).
 * A dump is written to a temp file and renamed only after pg_dump exits 0, so a failed run never
 * replaces or rotates out a good backup.
 */
import { spawn, spawnSync } from 'node:child_process';
import {
  chmodSync,
  createWriteStream,
  existsSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  renameSync,
  statSync,
  unlinkSync,
} from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { pipeline } from 'node:stream/promises';
import { createGzip } from 'node:zlib';

const PROD_REF = 'bvnurpuqrcwfqguxniio';
const ENV_FILE = join(homedir(), '.wapee-e2e', 'prod.env');
const VAR = 'PROD_DB_URL';
const OUT_DIR = join(homedir(), 'wapee-backups');
const KEEP = 8;
const NAME_RE = /^\d{4}-\d{2}-\d{2}\.sql\.gz$/;

function die(message) {
  process.stderr.write(`backup:prod: ${message}\n`);
  process.exit(1);
}

function readUrl() {
  if (!existsSync(ENV_FILE)) die(`${ENV_FILE} not found`);
  for (const raw of readFileSync(ENV_FILE, 'utf8').split('\n')) {
    const line = raw.trim();
    if (!line.startsWith(`${VAR}=`)) continue;
    return line
      .slice(VAR.length + 1)
      .trim()
      .replace(/^["']|["']$/g, '');
  }
  return die(`${VAR} is not set in ${ENV_FILE}`);
}

function parseUrl(value) {
  let u;
  try {
    u = new URL(value);
  } catch {
    return die(`${VAR} is not a valid postgresql:// URL`);
  }
  if (!/^postgres(ql)?:$/.test(u.protocol)) die(`${VAR} must start with postgresql://`);
  const user = decodeURIComponent(u.username);
  // Pooler user "postgres.<ref>" or direct host "db.<ref>.supabase.co": either must name prod.
  if (!user.endsWith(`.${PROD_REF}`) && !u.hostname.includes(PROD_REF)) {
    die(`${VAR} does not point at the PROD project (${PROD_REF}); refusing`);
  }
  if (!u.password) die(`${VAR} has no password`);
  return {
    host: u.hostname,
    port: u.port || '5432',
    user,
    password: decodeURIComponent(u.password),
    database: decodeURIComponent(u.pathname.slice(1)) || 'postgres',
  };
}

const conn = parseUrl(readUrl());
const childEnv = {
  ...process.env,
  PGPASSWORD: conn.password,
  PGSSLMODE: 'require',
  PGCONNECT_TIMEOUT: '20',
};
const connArgs = [
  '--host',
  conn.host,
  '--port',
  conn.port,
  '--username',
  conn.user,
  '--dbname',
  conn.database,
];

function majorOf(versionText) {
  const m = /(\d+)(?:\.\d+)?/.exec(versionText ?? '');
  return m ? Number(m[1]) : 0;
}

/** The server's major version (psql of any recent version can ask). */
function serverMajor() {
  const r = spawnSync(
    'psql',
    [...connArgs, '--no-psqlrc', '--tuples-only', '--no-align', '-c', 'show server_version_num'],
    {
      env: childEnv,
      encoding: 'utf8',
    },
  );
  if (r.error || r.status !== 0) {
    if (r.error) return 17; // no local psql: assume prod's current major
    die(`cannot connect: ${(r.stderr || '').trim().split('\n')[0]}`);
  }
  return Math.floor(Number(r.stdout.trim()) / 10000);
}

/** A local pg_dump new enough for the server, else null. */
function localPgDump(major) {
  const candidates = [
    'pg_dump',
    '/opt/homebrew/opt/libpq/bin/pg_dump',
    ...[19, 18, 17].map((v) => `/opt/homebrew/opt/postgresql@${v}/bin/pg_dump`),
  ];
  for (const bin of candidates) {
    const r = spawnSync(bin, ['--version'], { encoding: 'utf8' });
    if (!r.error && r.status === 0 && majorOf(r.stdout.replace(/^[^\d]*/, '')) >= major) return bin;
  }
  return null;
}

const DUMP_ARGS = ['--format=plain', '--no-password', '--quote-all-identifiers'];

function dumpCommand(major) {
  const local = localPgDump(major);
  if (local) return { cmd: local, args: [...connArgs, ...DUMP_ARGS] };
  const docker = spawnSync('docker', ['info', '--format', '{{.ServerVersion}}'], {
    encoding: 'utf8',
  });
  if (docker.error || docker.status !== 0) {
    die(
      `no pg_dump >= ${major} found and Docker is not running (brew install libpq, or start Docker)`,
    );
  }
  return {
    cmd: 'docker',
    args: [
      'run',
      '--rm',
      '--quiet',
      '-e',
      'PGPASSWORD',
      '-e',
      'PGSSLMODE',
      '-e',
      'PGCONNECT_TIMEOUT',
      `postgres:${major}-alpine`,
      'pg_dump',
      ...connArgs,
      ...DUMP_ARGS,
    ],
  };
}

mkdirSync(OUT_DIR, { recursive: true, mode: 0o700 });
chmodSync(OUT_DIR, 0o700);
const day = new Date().toISOString().slice(0, 10);
const name = `${day}.sql.gz`;
const final = join(OUT_DIR, name);
const temp = join(OUT_DIR, `.${name}.partial`);

const { cmd, args } = dumpCommand(serverMajor());
const child = spawn(cmd, args, { env: childEnv, stdio: ['ignore', 'pipe', 'pipe'] });
let stderr = '';
child.stderr.on('data', (d) => {
  stderr += d.toString();
});
const exited = new Promise((resolve) => child.on('close', resolve));

try {
  await pipeline(child.stdout, createGzip({ level: 9 }), createWriteStream(temp, { mode: 0o600 }));
} catch (err) {
  if (existsSync(temp)) unlinkSync(temp);
  die(`writing the backup failed: ${err.message}`);
}
const code = await exited;
if (code !== 0) {
  if (existsSync(temp)) unlinkSync(temp);
  const first =
    stderr
      .trim()
      .split('\n')
      .find((l) => /error|fatal/i.test(l)) ?? stderr.trim().split('\n')[0];
  die(`pg_dump failed (exit ${code}): ${first ?? 'no output'}`);
}
if (statSync(temp).size < 1024) {
  unlinkSync(temp);
  die('pg_dump produced an almost empty file; nothing saved');
}
renameSync(temp, final);

// Keep the newest KEEP backups (only files this script names; nothing else is touched).
const backups = readdirSync(OUT_DIR)
  .filter((f) => NAME_RE.test(f))
  .sort()
  .reverse();
for (const old of backups.slice(KEEP)) unlinkSync(join(OUT_DIR, old));

const bytes = statSync(final).size;
const size =
  bytes >= 1048576 ? `${(bytes / 1048576).toFixed(1)} MB` : `${(bytes / 1024).toFixed(1)} KB`;
process.stdout.write(`${name}  ${size}\n`);
