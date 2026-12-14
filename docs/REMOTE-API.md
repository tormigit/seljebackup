# seljeBackup remote API

Use this API to start backups and show backup health in your own dashboard (for example a Next.js app that manages several WordPress sites).

## 1. Connect a site

In WordPress: **seljeBackup → Remote access → Create API key**. Copy the **connection string**:

```
swpb1:eyJ1cmwiOiJodHRwczpcL1wvZXhhbXBsZS5jb21cL3dwLWpzb25cL3NlbGpld3BiYWNrdXBcL3YxIiwia2V5Ijoic3dwYl8uLi4iLCJzaXRlIjoiRXhhbXBsZSJ9
```

It is `swpb1:` + base64url(JSON):

```json
{ "url": "https://example.com/wp-json/seljebackup/v1", "key": "swpb_…", "site": "Example" }
```

Store the key like a password: it can start backups and read backup metadata. It cannot download backups, read site content or change settings. Revoke it or create a new key at any time; the old key stops working immediately.

## 2. Authenticate

Send one of these headers with every request:

```
Authorization: Bearer swpb_…
X-SWPB-Key: swpb_…          (use this if your host strips the Authorization header)
```

HTTPS is strongly recommended. After 10 failed attempts from one IP address, requests are refused for 15 minutes (HTTP 429). An administrator's WordPress Application Password (Basic auth) also works.

## 3. Endpoints

| Method | Path | Description |
|---|---|---|
| GET | `/status` | Health summary, running job, last backup, schedule, storages |
| POST | `/backups` | Start a backup. Body (optional): `{"type": "full" \| "database" \| "files"}`. `202` = started, `409` = one is already running |
| GET | `/job` | Progress of the current / last backup. Poll every 3–5 s while `running` is true |
| GET | `/backups` | All backups known to the site (newest first) |
| GET/POST | `/cron?key=…` | Cron endpoint (separate key, see the Remote access tab). Starts due backups and continues running ones |

Polling `/status` or `/job` also nudges a stalled backup forward, which helps on hosts that block background requests.

### `GET /status` (example)

```json
{
  "plugin": "seljebackup",
  "version": "0.9.0",
  "site": { "name": "Example", "url": "https://example.com" },
  "health": { "status": "ok", "message": "Backups are up to date." },
  "running": false,
  "job": {
    "id": "k8fim3m4", "type": "full", "trigger": "schedule", "status": "done",
    "step": "done", "label": "Backup finished successfully.", "progress": 100,
    "started": 1790472149, "updated": 1790472172, "finished": 1790472172,
    "error": "", "warnings": [], "log_tail": "…", "last_source": "loopback"
  },
  "last_backup": {
    "id": "k8fim3m4", "created": "2026-09-27T01:22:29+00:00", "type": "full", "trigger": "schedule",
    "size": 435532144,
    "files": [
      { "name": "example-com_20260927-012229_k8fim3m4_database.sql.gz", "kind": "database", "size": 8652894 },
      { "name": "example-com_20260927-012229_k8fim3m4_files.zip", "kind": "files", "size": 426879250 }
    ],
    "on_server": true,
    "destinations": [ { "id": "ojilqitiwg", "name": "Google Drive", "type": "gdrive", "ok": true } ],
    "warnings": [], "duration": 23
  },
  "schedule": { "frequency": "daily", "type": "full", "next_run": "2026-09-28T03:00:00+00:00" },
  "destinations": [ { "id": "ojilqitiwg", "name": "Google Drive", "type": "gdrive", "enabled": true, "ready": true } ],
  "backups_count": 5
}
```

`health.status` is `ok`, `warning` (no backups yet, last backup older than the schedule suggests, or finished with warnings) or `error` (the last backup failed). This is the one field to show as a traffic light.

`job.status` is `running`, `done`, `failed` or `cancelled`.

## 4. Webhook (optional)

In **Remote access → Webhook**, enter a URL. When a backup finishes, the site POSTs:

```json
{
  "event": "backup.completed",
  "site": "https://example.com", "site_name": "Example",
  "backup_id": "k8fim3m4", "type": "full", "trigger": "schedule", "status": "done",
  "started": "2026-09-27T01:22:29+00:00", "finished": "2026-09-27T01:22:52+00:00",
  "error": "", "warnings": [],
  "files": [ { "name": "…_database.sql.gz", "kind": "database", "size": 8652894 } ],
  "destinations": [ { "name": "Google Drive", "type": "gdrive", "ok": true } ]
}
```

`event` is `backup.completed` or `backup.failed`. Headers: `X-SWPB-Event`, and `X-SWPB-Signature: sha256=<hex>`, the HMAC-SHA256 of the raw request body keyed with the signing secret shown in the Remote access tab.

### Several sites on the same server

A backup uses a lot of CPU, disk I/O, database time and temporary disk space for a few minutes. If your dashboard backs up several sites that share a server or hosting account, **don't start them all at once**. Back them up one after another and leave a pause between them (5 minutes suits typical shared hosting; 0–2 minutes is enough on a VPS with spare capacity). Otherwise the host may throttle or stop the PHP processes: the backups fail with "stopped by the server", visitors see slow pages or 503/508 errors, and the temporary files can exceed the account's disk quota. Sites on different servers can run in parallel.

The same applies to the sites' own schedules: give sites on one server different backup times (for example 01:00, 01:30, 02:00).

## 5. TypeScript example (Node / Next.js server code)

```ts
type Connection = { url: string; key: string; site?: string };

export function parseConnectionString(value: string): Connection {
  if (!value.startsWith('swpb1:')) throw new Error('Not a seljeBackup connection string');
  const json = Buffer.from(value.slice(6).replace(/-/g, '+').replace(/_/g, '/'), 'base64').toString('utf8');
  const data = JSON.parse(json);
  if (!data.url || !data.key) throw new Error('Incomplete connection string');
  return data;
}

async function call(conn: Connection, method: 'GET' | 'POST', path: string, body?: unknown) {
  const res = await fetch(conn.url + path, {
    method,
    headers: { Authorization: `Bearer ${conn.key}`, 'Content-Type': 'application/json' },
    body: body ? JSON.stringify(body) : undefined,
    cache: 'no-store',
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok && res.status !== 409) throw new Error(data.message ?? `HTTP ${res.status}`);
  return { status: res.status, data };
}

export const getStatus = (c: Connection) => call(c, 'GET', '/status');
export const startBackup = (c: Connection, type: 'full' | 'database' | 'files' = 'full') =>
  call(c, 'POST', '/backups', { type }); // status 409 => already running
export const getJob = (c: Connection) => call(c, 'GET', '/job');
```

Verify a webhook:

```ts
import { createHmac, timingSafeEqual } from 'node:crypto';

export function verifyWebhook(rawBody: string, signatureHeader: string | null, secret: string): boolean {
  if (!signatureHeader?.startsWith('sha256=')) return false;
  const expected = createHmac('sha256', secret).update(rawBody).digest('hex');
  const given = signatureHeader.slice(7);
  return given.length === expected.length && timingSafeEqual(Buffer.from(given), Buffer.from(expected));
}
```

Keep API keys server-side (environment variables or an encrypted database column), never in browser code.

## 6. curl

```bash
curl -H "Authorization: Bearer $KEY" https://example.com/wp-json/seljebackup/v1/status
curl -X POST -H "Authorization: Bearer $KEY" -H "Content-Type: application/json" \
     -d '{"type":"database"}' https://example.com/wp-json/seljebackup/v1/backups
```

If the site uses "Plain" permalinks, use `https://example.com/?rest_route=/seljebackup/v1/status` instead.
