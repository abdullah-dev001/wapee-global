#!/usr/bin/env node
/**
 * Sales demo pages (demos/README.md):
 *   npm run demo:create -- --file demos/<slug>.json --env=dev|prod [--force] [--days 30]
 *   npm run demo:claim  -- --slug <slug> --email <real owner email> --env=prod
 *   npm run demo:delete -- --slug <slug> --env=prod
 *   npm run demo:list   -- --env=prod
 * Keys: ~/.wapee-e2e/<env>.env (outside the repo). Credentials: ~/.wapee-e2e/demos.log only.
 */
import { createDemo } from './create.mjs';
import { DemoError, parseArgs } from './lib.mjs';
import { claimDemo, deleteDemo, listDemos } from './manage.mjs';

const COMMANDS = { create: createDemo, claim: claimDemo, delete: deleteDemo, list: listDemos };

const [command, ...rest] = process.argv.slice(2);
const run = COMMANDS[command];
if (!run) {
  console.error(
    `Usage: node scripts/demo/demo.mjs <${Object.keys(COMMANDS).join('|')}> --env=dev|prod ...`,
  );
  process.exit(2);
}
try {
  await run(parseArgs(rest));
} catch (err) {
  if (err instanceof DemoError) {
    console.error(`demo:${command} stopped: ${err.message}`);
  } else {
    console.error(`demo:${command} failed: ${err instanceof Error ? err.message : String(err)}`);
  }
  process.exit(1);
}
