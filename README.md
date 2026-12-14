# seljeBackup

A WordPress plugin that makes simple, reliable backups of the database and files, on demand or on a schedule, and stores them on the server and/or in Google Drive, OneDrive, Dropbox, S3-compatible storage or FTP.

Full user documentation, setup guides per storage, FAQ, privacy/third-party service details and changelog are in [readme.txt](readme.txt) (the same content that is shown on WordPress.org). The dashboard API is documented in [docs/REMOTE-API.md](docs/REMOTE-API.md). Plans and difficulty notes are in [ROADMAP.md](ROADMAP.md).

## Features

- One "Back up now" button and a 3-question quick setup
- Database (`…_database.sql.gz`) and files (`…_files.zip`) in one run, as two standard files
- Daily / weekly / monthly schedules, "keep last N" per location
- Google Drive, OneDrive, Dropbox, S3-compatible (AWS, Backblaze B2, Wasabi, Cloudflare R2, …), FTP/FTPS
- Resumable, chunked engine that survives short PHP time limits and killed requests
- Remote API with API key and one-paste connection string, signed webhook, cron URL
- "What takes up space?" panel with one-click skip/include
- Email notifications, plain-language system check

## Installation

Install from WordPress admin under `Plugins -> Add New`, or upload a plugin ZIP via `Plugins -> Add New -> Upload Plugin`. Then open **seljeBackup** in the admin menu.

## Development

```
seljebackup.php            bootstrap: constants, requires, dependency wiring
includes/
  class-swpb-admin.php       admin menu, form handling, OAuth callback, downloads
  class-swpb-rest.php        REST API (admin UI, remote dashboards, cron URL)
  class-swpb-remote-auth.php API key (hashed), cron key, webhook secret
  class-swpb-settings.php    settings + defaults
  class-swpb-crypto.php      sodium / AES-256-GCM encryption of stored credentials
  engine/
    class-swpb-runner.php    resumable job state machine (init → db → scan → zip → finalize → upload → retention)
    class-swpb-db-dumper.php chunked SQL dump (one continuous gzip stream)
    class-swpb-file-scanner.php
    class-swpb-zip-writer.php append-only, resumable ZIP64 writer (zlib only)
    class-swpb-scheduler.php, class-swpb-retention.php, class-swpb-lock.php, class-swpb-job-store.php
  storage/                   one adapter per destination + shared OAuth base + S3 SigV4 signer
templates/                   admin page and one template per tab
assets/                      admin.css / admin.js (no build step)
```

Build the WordPress.org zip (excludes ROADMAP.md, docs/, scripts/, prepwork/ and dotfiles):

```powershell
powershell -ExecutionPolicy Bypass -File scripts/build.ps1
# -> dist/seljebackup-<version>.zip
```

### How the engine stays reliable

Each request works for a time budget (default 20 s, automatically halved after a crash), saves its position, and triggers the next request with a non-blocking loopback call. If loopbacks are blocked, a 5-minute WP-Cron heartbeat, the open admin page, the remote API or the cron URL resume the job. A MySQL `GET_LOCK` makes sure only one worker runs at a time, and every output file is truncated back to its last committed size before resuming, so an interrupted request never leaves duplicate or half-written data.

What was verified (WordPress 7.1.2, PHP 8.2, MariaDB 10.11):

- Full backup, import of the SQL dump into an empty database: all tables byte-identical (CHECKSUM TABLE), including emoji, backslashes, binary/NULL columns, generated columns, a table without a primary key and a view
- Extracted ZIP identical to the source files (Windows tar and .NET), unicode file names, 70,000-entry ZIP64 archives
- PHP killed after 4 s repeatedly while compressing a 600 MB file and with loopbacks blocked: backup recovered and the result was correct
- Database dump with 16 simulated crashes mid-write: imports cleanly with identical data
- S3 SigV4 signer against AWS's published test vectors
- Remote API: auth, 401/409 handling, start/poll/list, cron URL; admin tabs render with no PHP notices under WP_DEBUG

Not yet verified against live accounts: Google Drive, OneDrive, Dropbox, S3 and FTP uploads (the upload code follows each provider's documented resumable-upload protocol, but needs a test with real credentials).

## Support the project

Find this free plugin useful? You can support my work by [buying me a coffee](https://buymeacoffee.com/seljesoft).

## License

MIT. You are free to use, change and share this code, also in your own and commercial projects, as long as you keep the copyright notice: "Copyright (c) Seljenes Konsult (seljeSoft)". See [LICENSE.txt](LICENSE.txt).

Google Drive, OneDrive, Dropbox and Amazon S3 are trademarks of their respective owners. This plugin is not affiliated with or endorsed by them. WordPress is a trademark of the WordPress Foundation. This plugin is not affiliated with or sponsored by the WordPress Foundation.
