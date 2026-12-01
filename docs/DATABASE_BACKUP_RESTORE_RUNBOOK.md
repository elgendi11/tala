# TALA ERP — Database Backup & Restore Runbook

**System**: TALA Luxury Retail ERP (PostgreSQL 16 + Prisma ORM)  
**Scripts**:
- Backup: [`scripts/backup-postgres.sh`](../scripts/backup-postgres.sh)
- Restore & Isolated Verification: [`scripts/restore-postgres.sh`](../scripts/restore-postgres.sh)

---

## 1. Architecture & Encryption Standard

- **Database Service**: `postgres:16-alpine` (container `tala-erp-postgres` in [`docker-compose.yml`](../docker-compose.yml), internal port `5432`, host port `${POSTGRES_PORT:-5433}`).
- **Dump Format**: PostgreSQL custom binary archive (`--format=custom --no-owner --no-privileges`) enabling selective table restore, compression, and schema/data fidelity without host role lock-in.
- **Encryption**: OpenSSL `AES-256-CBC` with `PBKDF2` (`100,000` iterations) and salt, reading `BACKUP_ENCRYPTION_KEY` via `stdin` (never passed as CLI `-k`/`-pass pass:...` arguments visible in `ps`).
- **Integrity**: Detached SHA-256 checksum manifest (`tala_erp_<TIMESTAMP>.sha256`) created alongside every `.dump.enc` archive.
- **Filesystem Permissions**:
  - Backup directory: `chmod 700` (local staging default `./backups`, gitignored in [`.gitignore`](../.gitignore)).
  - Backup archives & SHA-256 manifests: `chmod 600`.
  - Temporary unencrypted dump files removed immediately via `trap ... EXIT`.

---

## 2. Configuration Variables

Required before executing either script (store `BACKUP_ENCRYPTION_KEY` in your secrets manager or root-only ops env file, never in Git):

| Variable | Required | Default | Purpose |
|---|---|---|---|
| `BACKUP_ENCRYPTION_KEY` | **Yes** | *(none)* | Passphrase used for OpenSSL AES-256-CBC encryption/decryption |
| `BACKUP_RETENTION_DAYS` | No | `14` | Files matching `tala_erp_*.dump.enc` / `.sha256` older than N days deleted (`-mtime +N`) |
| `PG_CONTAINER` | No | `tala-erp-postgres` | Docker container name when running via `docker exec` |
| `POSTGRES_DB` | No | `tala_erp` | Source / admin database name |
| `POSTGRES_USER` | No | `tala_user` | PostgreSQL role for `pg_dump` / `pg_restore` / `psql` |
| `DATABASE_URL` | Optional | *(unset)* | Used directly if host `pg_dump` binary is present; falls back cleanly to `docker exec` |

---

## 3. Running an Encrypted Backup

```bash
export BACKUP_ENCRYPTION_KEY="$(cat /etc/tala/backup.key)"
export BACKUP_RETENTION_DAYS=14
./scripts/backup-postgres.sh /var/backups/tala-erp
```

Expected output format:
```text
BACKUP_OK file=/var/backups/tala-erp/tala_erp_YYYYMMDDTHHMMSSZ.dump.enc size_bytes=<bytes> retention_days=14
```

### Recommended Production Schedule & Off-Site Replication
1. **Frequency**: Run daily at `02:00 UTC` via systemd timer or Kubernetes `CronJob` (and additionally **before every `prisma migrate deploy`** release).
2. **Off-Site Copy**: Immediately replicate `.dump.enc` + `.sha256` to encrypted off-site object storage (e.g., S3 with SSE-KMS and Object Lock / versioning). Keep the decryption key **separate** from the storage bucket IAM policy.
3. **Retention**: Local disk keeps `BACKUP_RETENTION_DAYS=14`; off-site storage retains daily (30d), weekly (90d), and monthly financial close snapshots (365d+ per Egypt tax/accounting retention policy).
4. **Alerting**: Alert ops if cron exits non-zero, expected `.dump.enc` file is missing/zero bytes, or off-site sync fails.

---

## 4. Non-Destructive Restore Verification (Mandatory Drill)

Run **weekly** (and after major schema upgrades) using `--verify-isolated`. This leaves `tala_erp` untouched, validates the SHA-256 checksum, decrypts to `/tmp`, restores into an isolated temporary database (`tala_erp_restore_verify_<epoch>`), verifies core schema/seed row counts, and drops the temporary database on exit:

```bash
BACKUP_ENCRYPTION_KEY="$(cat /etc/tala/backup.key)" \
  ./scripts/restore-postgres.sh ./backups/tala_erp_<TIMESTAMP>.dump.enc --verify-isolated
```

### Latest Verified Output (2026-11-26 local validation)
```text
BACKUP_OK file=./backups/tala_erp_20261125T210611Z.dump.enc size_bytes=163920 retention_days=14
RESTORE_VERIFICATION_OK isolated_db=tala_erp_restore_verify_1795640772
migrations=3
stores=1
roles=7
permissions=140
```

Zero production rows in `tala_erp` were touched or overwritten during verification.

---

## 5. Disaster Recovery Restore Procedure (Production Cutover)

Only execute when recovering a corrupted or lost database:

1. **Freeze Writes**: Stop `@tala/api` instances (or switch Nginx reverse proxy to maintenance `503`) so no partial POS/accounting transactions hit the DB during restore.
2. **Verify Checksum First**: Confirm `shasum -a 256 -c <backup>.sha256` succeeds cleanly.
3. **Create Target DB / Snapshot Current State**: If the existing database is reachable, dump or rename it (`ALTER DATABASE tala_erp RENAME TO tala_erp_corrupt_archive;`) and create a clean `tala_erp` database first — or restore into a fresh recovery database before swapping `DATABASE_URL` / renaming.
4. **Execute Explicit Restore**:
   ```bash
   BACKUP_ENCRYPTION_KEY="$(cat /etc/tala/backup.key)" \
     ./scripts/restore-postgres.sh /var/backups/tala-erp/tala_erp_<TIMESTAMP>.dump.enc \
     --target-db tala_erp_recovered --confirm-restore
   ```
5. **Reconcile & Verify**:
   - Run `npx prisma migrate status --schema=prisma/schema.prisma` to confirm migration alignment.
   - Start `@tala/api`, verify `GET /api/v1/health/db` returns `200 {"status":"ok","database":"up"}`.
   - Inspect latest POS invoices, open `CashShift`, `InventoryBalance`, and `FinancialMovement` ledgers against paper/card-terminal settlement slips from after the backup timestamp.

---

## 6. Migration & Rollback Strategy

- **Production migrations** MUST use:
  ```bash
  npx prisma migrate deploy --schema=prisma/schema.prisma
  ```
  Never run `prisma migrate dev`, `prisma db push --force-reset`, or `prisma migrate reset` on production.
- **Pre-deploy snapshot**: Always take an encrypted backup immediately before running `migrate deploy`.
- **Rollback**: Prisma does not automatically execute down-migrations. If a release migration fails or causes a defect:
  1. Prefer a **forward-fix SQL migration** when partial transactions have already committed post-deploy.
  2. If caught before production traffic writes, stop the API, restore the pre-migration encrypted backup via `--target-db ... --confirm-restore`, and redeploy the previous API container/build artifact.

