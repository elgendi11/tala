# TALA ERP — Phase K.1: Backup Automation & Recovery Verification Report

**Audit Type:** Independent Production Readiness & Disaster Recovery Audit  
**Date:** 2026-11-26  
**Workspace:** `/Users/mahmoudelgendi/tala erp system /`  
**Backup Automation Verdict:** **FAIL (Not Operational)** *(Script recovery mechanics pass in isolated local dev test, but scheduling, off-site replication, alerting, and production target integration are absent)*

---

## 1. Evidence Classification Methodology

| State | Criteria |
|---|---|
| **Implemented** | Functionality exists in repository scripts |
| **Configured** | Required environment variables/secrets/targets are provisioned |
| **Scheduled** | Automated OS scheduler (`cron`, `systemd`, `launchd`, or scheduler container) runs unattended |
| **Off-Site** | Encrypted backup artifacts and manifests are replicated outside the database/host machine |
| **Monitored** | Failures actively dispatch alerts to an external webhook/monitoring channel |
| **Verified** | End-to-end backup, integrity check, negative tamper/key checks, and isolated non-destructive restore executed with observed output |

---

## 2. Backup & Restore Implementation Inspection

Inspected [`scripts/backup-postgres.sh`](../scripts/backup-postgres.sh) and [`scripts/restore-postgres.sh`](../scripts/restore-postgres.sh):

| Capability | Status in Code | Technical Mechanism Observed |
|---|---|---|
| Consistent binary dump | **Implemented** | `pg_dump --format=custom --no-owner --no-privileges` via `DATABASE_URL` or `docker exec` |
| Encryption at rest | **Implemented** | OpenSSL `aes-256-cbc -pbkdf2 -iter 100000 -salt` via stdin key (`BACKUP_ENCRYPTION_KEY`) |
| Integrity manifest | **Implemented** | Generates `.sha256` sidecar file and self-verifies (`sha256sum -c` / `shasum -a 256 -c`) |
| Concurrency lock | **Implemented** | Atomic `mkdir "${LOCK_DIR}"` (`.backup.lock`) with `EXIT` cleanup trap *(uses directory lock, not `flock`)* |
| Empty-file guard | **Implemented** | Fails if encrypted `.dump.enc` is zero-byte (`[ ! -s "${ENC_FILE}" ]`) |
| Retention pruning | **Implemented** | `find ... -mtime +"${RETENTION_DAYS}" -delete` (default `14` days) |
| Off-site hook | **Implemented** | Optional `BACKUP_OFFSITE_CMD` passing `BACKUP_FILE` and `BACKUP_SHA_FILE` env vars |
| Failure webhook alert | **Implemented** | `trap 'notify_failure $? $LINENO' ERR` calling `curl -fsS -m 5 -X POST "${ALERT_WEBHOOK_URL}"` |
| Isolated restore drill | **Implemented** | `--verify-isolated` creates ephemeral `tala_erp_restore_verify_<ts>` DB, restores, prints counts, drops DB via `EXIT` trap |
| Explicit prod restore safety | **Implemented** | Overwriting a target DB requires both `--target-db <db>` and `--confirm-restore` |

> [!NOTE]
> **Operational Script Observation (`.sha256` Path Binding):** [`scripts/backup-postgres.sh`](../scripts/backup-postgres.sh#L71-L74) hashes the full argument path (`./backups/tala_erp_...dump.enc`), writing `./backups/tala_erp_...dump.enc` inside the `.sha256` file. During restore, `sha256sum -c` / `shasum -a 256 -c` resolves that recorded path relative to the caller's current working directory; copying both files to an arbitrary temp directory without reproducing `./backups/` causes `sha256sum -c` to fail with `No such file or directory`. Running checksum generation from the directory containing the archive (basename-only manifest) is safer for off-site recovery hosts.

---

## 3. Existing Backups, Scheduling, Off-Site & Alerting State

### 3.1 Existing Backup Files (`./backups/`)

All files currently in workspace [`backups/`](../backups/) directory:

| Encrypted Archive | Size | Checksum Sidecar | Size | Origin |
|---|---|---|---|---|
| `tala_erp_20261125T210611Z.dump.enc` | `163,920` B | `tala_erp_20261125T210611Z.sha256` | `111` B | Manual local Phase J run |
| `tala_erp_20261125T211950Z.dump.enc` | `163,920` B | `tala_erp_20261125T211950Z.sha256` | `111` B | Manual local Phase J.1 run |
| `tala_erp_20261125T214817Z.dump.enc` | `163,920` B | `tala_erp_20261125T214817Z.sha256` | `111` B | Manual local Phase K run |

- All three archives reside **on the same local host workspace** inside `./backups/` and capture the structurally seeded dev database (`0` users, `0` products, `0` invoices).
- `.sha256` manifest verified directly on latest archive:  
  `e0f9abe4a695f6b0ae958d45ec30cdaf7d06160002d32a7e52c0b25f26c318dc  ./backups/tala_erp_20261125T214817Z.dump.enc`

### 3.2 Automated Scheduling Audit

- **`crontab -l`:** `crontab: no crontab for mahmoudelgendi` — **NO cron jobs configured**.
- **`launchd` (`~/Library/LaunchAgents`, `/Library/LaunchDaemons`):** `NO_TALA_LAUNCHD` — **NO macOS LaunchAgent/LaunchDaemon configured**.
- **Container Scheduler:** None present in [`docker-compose.prod.yml`](../docker-compose.prod.yml).
- **Result:** Automated backup scheduling is **NOT CONFIGURED** and **NOT RUNNING**.

### 3.3 Off-Site Storage, Retention & Failure Alerting Configuration

Inspection of [`.env`](../.env) and host configuration:
- `PG_CONTAINER`: **Not set** in `.env` (defaults to dev `tala-erp-postgres`, **not** `tala-erp-postgres-prod`).
- `BACKUP_ENCRYPTION_KEY`: **Not set** in `.env` (was supplied manually inline during Phase K drill).
- `BACKUP_OFFSITE_CMD`: **Not set / empty** (no S3/GCS/B2/rclone/remote rsync command configured; zero off-site copies exist).
- `ALERT_WEBHOOK_URL`: **Not set / empty** (no Slack/Teams/PagerDuty/monitoring endpoint configured; failure alerts are silently skipped).
- **Retention Rotation:** Implemented in script (`BACKUP_RETENTION_DAYS=14`), but **not enforced** operationally because no scheduled execution exists.

---

## 4. Non-Destructive Isolated Restore & Security Tests (Executed 2026-11-26)

Three direct verification tests were run against the latest encrypted backup (`./backups/tala_erp_20261125T214817Z.dump.enc`) using non-destructive isolated temp databases/directories:

### Test 1 — Valid Key Isolated Restore Drill
Command: `BACKUP_ENCRYPTION_KEY="<dev-test-key>" ./scripts/restore-postgres.sh ./backups/tala_erp_20261125T214817Z.dump.enc --verify-isolated`  
Observed Output:
```text
RESTORE_VERIFICATION_OK isolated_db=tala_erp_restore_verify_1795668061
migrations=3
stores=1
roles=7
permissions=140
```
Followed by confirmation that `pg_database` still contains **only** `tala_erp` (ephemeral verify DB cleaned up; live `tala_erp` untouched).

### Test 2 — Wrong Decryption Key (Negative Security Test)
Command: `BACKUP_ENCRYPTION_KEY="wrong-key-must-fail-cleanly" ./scripts/restore-postgres.sh ./backups/tala_erp_20261125T214817Z.dump.enc --verify-isolated`  
Observed Result: **Rejected cleanly** with OpenSSL `bad decrypt` error and non-zero exit code (`WRONG_KEY_REJECTED_OK`).

### Test 3 — Tampered Archive Checksum Integrity Test
In an isolated `/tmp` copy preserving `./backups/` relative path:
1. Unmodified copy verified cleanly: `./backups/tala_erp_20261125T214817Z.dump.enc: OK`
2. Appended bytes to temp `.dump.enc` and ran `restore-postgres.sh --verify-isolated`
Observed Result: **Rejected cleanly BEFORE decryption** (`sha256sum: WARNING: 1 computed checksum did NOT match`, non-zero exit).

---

## 5. Control Matrix

| Control | Implemented | Configured | Scheduled | Off-Site | Monitored | Verified |
|---|---|---|---|---|---|---|
| Encrypted `pg_dump` script | ✅ | ❌ (env not persisted) | ❌ | ❌ | ❌ | ⚠️ Dev container only |
| SHA-256 integrity manifest | ✅ | ✅ | N/A | ❌ | N/A | ✅ Tamper test passed |
| Automated daily schedule | ❌ (no cron/scheduler) | ❌ | ❌ | N/A | ❌ | ❌ |
| Off-site storage replication | ✅ Hook exists | ❌ Unset | ❌ | ❌ | ❌ | ❌ |
| 14-day retention pruning | ✅ Logic in script | ⚠️ Default only | ❌ | ❌ | N/A | ❌ |
| Failure alert webhook | ✅ Hook exists | ❌ Unset | N/A | N/A | ❌ | ❌ |
| Non-destructive restore drill | ✅ `--verify-isolated` | ✅ | N/A | N/A | N/A | ✅ Passed on local dev archive; **not** tested from off-site or prod container |

---

## 6. Verdict & Mandatory Remediation

**BACKUP VERIFICATION VERDICT: FAIL (Not Operational for Pilot/Production)**

While encryption, checksum verification, and isolated restore mechanics work cleanly on local dev archives, **a manually executed local backup does not qualify as verified off-site backup automation**. Before pilot launch, the target host must have:
1. External cron/systemd timer running `backup-postgres.sh` against `PG_CONTAINER=tala-erp-postgres-prod` with `BACKUP_ENCRYPTION_KEY` stored outside the repo (`chmod 600 /etc/tala/backup.key`).
2. Active `BACKUP_OFFSITE_CMD` pushing encrypted dumps and `.sha256` files off-site, verified by seeing the remote object arrive.
3. Active `ALERT_WEBHOOK_URL` tested with a simulated failure run.
4. One full restore drill executed from an archive **pulled back from off-site storage**.
5. Optional improvement: generate `.sha256` with basename only (`(cd "${BACKUP_DIR}" && sha256sum "$(basename "${ENC_FILE}")")`) so off-site recovery works from any working directory.

