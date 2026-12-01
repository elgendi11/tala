import { PrismaClient } from '@prisma/client';
import * as readline from 'readline';
import { Writable } from 'stream';
import { bootstrapSuperAdmin } from '../apps/api/src/auth/bootstrap-admin.helper';

function parseArgs(argv: string[]): Record<string, string | boolean> {
  const out: Record<string, string | boolean> = {};
  for (let i = 0; i < argv.length; i += 1) {
    const token = argv[i];
    if (!token.startsWith('--')) continue;
    const eq = token.indexOf('=');
    if (eq !== -1) {
      out[token.slice(2, eq)] = token.slice(eq + 1);
      continue;
    }
    const key = token.slice(2);
    const next = argv[i + 1];
    if (next && !next.startsWith('--')) {
      out[key] = next;
      i += 1;
    } else {
      out[key] = true;
    }
  }
  return out;
}

function promptQuestion(question: string, hidden = false): Promise<string> {
  return new Promise((resolve) => {
    let muted = false;
    const mutedOut = new Writable({
      write(chunk, encoding, callback) {
        if (!muted) process.stdout.write(chunk, encoding);
        callback();
      },
    });

    const rl = readline.createInterface({
      input: process.stdin,
      output: hidden ? mutedOut : process.stdout,
      terminal: Boolean(process.stdin.isTTY),
    });

    if (hidden && process.stdin.isTTY) {
      process.stdout.write(question);
      muted = true;
    }

    rl.question(hidden ? '' : question, (answer) => {
      muted = false;
      if (hidden) process.stdout.write('\n');
      rl.close();
      resolve(answer);
    });
  });
}

async function readStdinAll(): Promise<string> {
  const chunks: Buffer[] = [];
  for await (const chunk of process.stdin) {
    chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(String(chunk)));
  }
  return Buffer.concat(chunks).toString('utf8').replace(/\r?\n$/, '');
}

async function runCli() {
  const args = parseArgs(process.argv.slice(2));

  if (args.password !== undefined) {
    console.error(
      'ERROR: Passing --password on the command line is prohibited. Use interactive prompt or --password-stdin.'
    );
    process.exit(1);
  }

  let email = typeof args.email === 'string' ? args.email : '';
  let fullName = typeof args.name === 'string' ? args.name : '';
  let fullNameAr = typeof args['name-ar'] === 'string' ? args['name-ar'] : '';
  const storeCode = typeof args['store-code'] === 'string' ? args['store-code'] : 'CAI-01';

  let password = '';
  if (args['password-stdin']) {
    password = await readStdinAll();
  } else {
    if (!process.stdin.isTTY) {
      console.error('ERROR: Non-interactive mode requires --password-stdin and --email/--name.');
      process.exit(1);
    }
    if (!email) email = await promptQuestion('SUPER_ADMIN Email: ');
    if (!fullName) fullName = await promptQuestion('Full Name (EN): ');
    if (!fullNameAr) fullNameAr = await promptQuestion('Full Name (AR) [optional]: ');
    const pw1 = await promptQuestion('Password (8+ chars, upper/lower/digit/symbol): ', true);
    const pw2 = await promptQuestion('Confirm Password: ', true);
    if (pw1 !== pw2) {
      console.error('ERROR: Passwords do not match.');
      process.exit(1);
    }
    password = pw1;
  }

  if (!email || !fullName) {
    console.error('ERROR: Both email and fullName are required.');
    process.exit(1);
  }

  const prisma = new PrismaClient();
  try {
    const result = await bootstrapSuperAdmin(prisma, {
      storeCode,
      email,
      fullName,
      fullNameAr: fullNameAr || fullName,
      password,
    });
    console.log(
      JSON.stringify({
        event: 'SUPER_ADMIN_BOOTSTRAPPED',
        userId: result.userId,
        storeId: result.storeId,
        storeCode: result.storeCode,
        email: result.email,
        role: result.role,
      })
    );
  } finally {
    await prisma.$disconnect();
  }
}

runCli().catch((err) => {
  console.error(`BOOTSTRAP_FAILED: ${err instanceof Error ? err.message : String(err)}`);
  process.exit(1);
});
