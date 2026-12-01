"use strict";
var __createBinding = (this && this.__createBinding) || (Object.create ? (function(o, m, k, k2) {
    if (k2 === undefined) k2 = k;
    var desc = Object.getOwnPropertyDescriptor(m, k);
    if (!desc || ("get" in desc ? !m.__esModule : desc.writable || desc.configurable)) {
      desc = { enumerable: true, get: function() { return m[k]; } };
    }
    Object.defineProperty(o, k2, desc);
}) : (function(o, m, k, k2) {
    if (k2 === undefined) k2 = k;
    o[k2] = m[k];
}));
var __setModuleDefault = (this && this.__setModuleDefault) || (Object.create ? (function(o, v) {
    Object.defineProperty(o, "default", { enumerable: true, value: v });
}) : function(o, v) {
    o["default"] = v;
});
var __importStar = (this && this.__importStar) || (function () {
    var ownKeys = function(o) {
        ownKeys = Object.getOwnPropertyNames || function (o) {
            var ar = [];
            for (var k in o) if (Object.prototype.hasOwnProperty.call(o, k)) ar[ar.length] = k;
            return ar;
        };
        return ownKeys(o);
    };
    return function (mod) {
        if (mod && mod.__esModule) return mod;
        var result = {};
        if (mod != null) for (var k = ownKeys(mod), i = 0; i < k.length; i++) if (k[i] !== "default") __createBinding(result, mod, k[i]);
        __setModuleDefault(result, mod);
        return result;
    };
})();
Object.defineProperty(exports, "__esModule", { value: true });
exports.PASSWORD_POLICY_REGEX = void 0;
exports.bootstrapSuperAdmin = bootstrapSuperAdmin;
const client_1 = require("@prisma/client");
const argon2 = __importStar(require("argon2"));
const readline = __importStar(require("readline"));
const stream_1 = require("stream");
exports.PASSWORD_POLICY_REGEX = /^(?=.*[a-z])(?=.*[A-Z])(?=.*\d)(?=.*[^A-Za-z0-9]).{8,128}$/;
async function bootstrapSuperAdmin(prisma, input) {
    const storeCode = (input.storeCode || 'CAI-01').trim();
    const email = input.email.trim().toLowerCase();
    const fullName = input.fullName.trim();
    const fullNameAr = (input.fullNameAr || fullName).trim();
    if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
        throw new Error('A valid administrator email address is required.');
    }
    if (fullName.length < 2) {
        throw new Error('Administrator full name must be at least 2 characters.');
    }
    if (!input.password || !exports.PASSWORD_POLICY_REGEX.test(input.password)) {
        throw new Error('Password does not meet security policy (8-128 chars with uppercase, lowercase, number, and special character).');
    }
    const passwordHash = await argon2.hash(input.password, {
        type: argon2.argon2id,
        memoryCost: 65536,
        timeCost: 3,
        parallelism: 1,
    });
    return prisma.$transaction(async (tx) => {
        const store = await tx.store.findUnique({ where: { code: storeCode } });
        if (!store) {
            throw new Error(`Target store "${storeCode}" not found. Seed database before bootstrapping admin.`);
        }
        const superAdminRole = await tx.role.findUnique({ where: { code: 'SUPER_ADMIN' } });
        if (!superAdminRole) {
            throw new Error('Role SUPER_ADMIN not found. Seed roles/permissions before bootstrapping admin.');
        }
        const existingSuperAdminCount = await tx.user.count({
            where: {
                storeId: store.id,
                roles: { some: { role: { code: 'SUPER_ADMIN' } } },
            },
        });
        if (existingSuperAdminCount > 0) {
            throw new Error(`Bootstrap refused: store "${storeCode}" already has an initialized SUPER_ADMIN (one-time bootstrap only).`);
        }
        const existingEmail = await tx.user.findUnique({ where: { email } });
        if (existingEmail) {
            throw new Error(`Bootstrap refused: user email "${email}" already exists.`);
        }
        const created = await tx.user.create({
            data: {
                storeId: store.id,
                email,
                passwordHash,
                fullName,
                fullNameAr,
                isActive: true,
                roles: {
                    create: [{ roleId: superAdminRole.id }],
                },
            },
        });
        await tx.auditLog.create({
            data: {
                storeId: store.id,
                userId: created.id,
                action: 'SUPER_ADMIN_BOOTSTRAPPED',
                entityType: 'User',
                entityId: created.id,
                afterData: {
                    email: created.email,
                    fullName: created.fullName,
                    fullNameAr: created.fullNameAr,
                    role: 'SUPER_ADMIN',
                    channel: 'CLI_BOOTSTRAP',
                },
                ipAddress: 'cli-localhost',
            },
        });
        return {
            userId: created.id,
            storeId: store.id,
            storeCode: store.code,
            email: created.email,
            role: 'SUPER_ADMIN',
        };
    }, { isolationLevel: client_1.Prisma.TransactionIsolationLevel.Serializable });
}
function parseArgs(argv) {
    const out = {};
    for (let i = 0; i < argv.length; i += 1) {
        const token = argv[i];
        if (!token.startsWith('--'))
            continue;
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
        }
        else {
            out[key] = true;
        }
    }
    return out;
}
function promptQuestion(question, hidden = false) {
    return new Promise((resolve) => {
        let muted = false;
        const mutedOut = new stream_1.Writable({
            write(chunk, encoding, callback) {
                if (!muted)
                    process.stdout.write(chunk, encoding);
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
            if (hidden)
                process.stdout.write('\n');
            rl.close();
            resolve(answer);
        });
    });
}
async function readStdinAll() {
    const chunks = [];
    for await (const chunk of process.stdin) {
        chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(String(chunk)));
    }
    return Buffer.concat(chunks).toString('utf8').replace(/\r?\n$/, '');
}
async function runCli() {
    const args = parseArgs(process.argv.slice(2));
    if (args.password !== undefined) {
        console.error('ERROR: Passing --password on the command line is prohibited. Use interactive prompt or --password-stdin.');
        process.exit(1);
    }
    let email = typeof args.email === 'string' ? args.email : '';
    let fullName = typeof args.name === 'string' ? args.name : '';
    let fullNameAr = typeof args['name-ar'] === 'string' ? args['name-ar'] : '';
    const storeCode = typeof args['store-code'] === 'string' ? args['store-code'] : 'CAI-01';
    let password = '';
    if (args['password-stdin']) {
        password = await readStdinAll();
    }
    else {
        if (!process.stdin.isTTY) {
            console.error('ERROR: Non-interactive mode requires --password-stdin and --email/--name.');
            process.exit(1);
        }
        if (!email)
            email = await promptQuestion('SUPER_ADMIN Email: ');
        if (!fullName)
            fullName = await promptQuestion('Full Name (EN): ');
        if (!fullNameAr)
            fullNameAr = await promptQuestion('Full Name (AR) [optional]: ');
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
    const prisma = new client_1.PrismaClient();
    try {
        const result = await bootstrapSuperAdmin(prisma, {
            storeCode,
            email,
            fullName,
            fullNameAr: fullNameAr || fullName,
            password,
        });
        console.log(JSON.stringify({
            event: 'SUPER_ADMIN_BOOTSTRAPPED',
            userId: result.userId,
            storeId: result.storeId,
            storeCode: result.storeCode,
            email: result.email,
            role: result.role,
        }));
    }
    finally {
        await prisma.$disconnect();
    }
}
const isDirectExecution = typeof require !== 'undefined'
    ? require.main === module
    : import.meta.url === `file://${process.argv[1]}`;
if (isDirectExecution) {
    runCli().catch((err) => {
        console.error(`BOOTSTRAP_FAILED: ${err instanceof Error ? err.message : String(err)}`);
        process.exit(1);
    });
}
