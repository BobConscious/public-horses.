import { existsSync } from 'node:fs';
import { loadClerkConfig } from './clerk.js';
import { databasePath } from './index.js';
import { createStore } from './store.js';

const args = process.argv.slice(2);
const [member, extraMember] = args.filter((arg) => !arg.startsWith('--'));
const flags = new Set(args.filter((arg) => arg.startsWith('--')));
const demo = flags.has('--demo');
const clerk = flags.has('--clerk');
const steward = flags.has('--steward');
const enabled = !flags.has('--revoke');
try {
  const knownFlags = ['--demo', '--clerk', '--steward', '--revoke'];
  if (!member || extraMember || (demo && clerk) || (!enabled && !steward)
    || args.length !== flags.size + 1 || [...flags].some((flag) => !knownFlags.includes(flag))) {
    throw new Error('Use npm run reviewer -- [--demo] [--steward [--revoke]] member@example.org. For Clerk, use --clerk and a Clerk user ID.');
  }
  const clerkConfig = loadClerkConfig(process.env, { demo });
  if (Boolean(clerkConfig) !== clerk) {
    throw new Error('Use --clerk with a Clerk user ID when PH_AUTH_MODE is clerk.');
  }
  const path = databasePath(demo);
  if (!existsSync(path)) throw new Error('Start the app and create the account first.');
  const store = createStore(path);
  try {
    const options = { steward, enabled };
    const user = clerk ? store.setClerkReviewer(clerkConfig.issuer, member, options) : store.setReviewer(member, options);
    console.log(`${steward ? 'Concern steward' : 'Reviewer'} access ${enabled ? 'granted' : 'removed'} for ${user.email}.`);
  } finally {
    store.close();
  }
} catch (error) {
  console.error(error.message);
  process.exitCode = 1;
}
