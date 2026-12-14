# seljeBackup

Stage: Paused
Health: yellow
Version: 0.9.0
Summary: WordPress backup plugin (database + files, on demand or scheduled, to the server and/or cloud storage), controllable from an external dashboard. Design goal: Duplicator's reliability, a much simpler UI.
Run: `scripts/build.ps1` builds the plugin zip into `dist/`; install it on a WordPress site (Local)
Repo: https://github.com/tormigit/seljebackup
Prod: https://wordpress.org/plugins/seljebackup/

## Now
- [ ] Release 0.9.1 on WordPress.org: push to GitHub, copy to SVN trunk, tag 0.9.1 (built and committed locally; tested up to WP 7.2, MIT, Buy Me a Coffee, Skrivline link removed)

## Next

## Later
- [ ] Live tests with real accounts (B2 or R2, Dropbox, Google Drive, OneDrive, FTP), including a backup over 100 MB
- [ ] Test on real hosting: one cheap shared host (e.g. one.com / Domeneshop) and own sites; confirm loopback, WP-Cron and email
- [ ] Norwegian translation (`languages/seljebackup-nb_NO.po`) from the existing `.pot` (399 strings)
- [ ] sanselHub integration via `docs/REMOTE-API.md` (status tile per site + "Back up now" + webhook)
- [ ] Setup-free cloud connections without a server (one app per provider; Dropbox PKCE, OneDrive device-code, Google TV/limited-input flow) — keep "bring your own app" as fallback; verify provider rules first
- [ ] WebDAV storage (covers Nextcloud, ownCloud, Koofr, pCloud, Synology/QNAP)
- [ ] SFTP storage (bundled, namespaced phpseclib)
- [ ] Backup before plugin/theme/core updates (`upgrader_pre_install`)
- [ ] WP-CLI commands (`wp seljebackup run|list|status`)
- [ ] Archive password encryption (AES-256 zip entries)
- [ ] Multiple backup profiles (DB every 6 h, full weekly)
- [ ] Slack/Teams/Discord notifications
- [ ] Database restore from the dashboard
- [ ] Full restore / migration (standalone restore script, serialized search/replace)
- [ ] Incremental backups, multisite

## Done
- [x] Public on GitHub under MIT, fresh history (old private history in the -archive repo)
- [x] Ready for public GitHub: Buy Me a Coffee link, neutral sTimeFlow wording, clean ignore list
- [x] Released on WordPress.org (screenshots, banner and icon in `MYIMAGES/`)
- [x] Plugin skeleton, admin pages, settings, i18n, build zip
- [x] Database backup — chunked, resumable, crash-safe (verified by import + CHECKSUM TABLE)
- [x] Files backup — own streaming ZIP64 writer, resumes mid-file

## Notes
Slug `seljebackup`, text domain `seljebackup`, PHP prefix `SWPB_`, REST namespace `seljebackup/v1`.

### Decisions (2026-09-27)
- **Name:** seljeBackup — "WP" is not allowed in WordPress.org plugin names/slugs.
- **Business model:** free, with a donation link (Buy Me a Coffee).
- **Cloud credentials:** "bring your own app" with step-by-step guides; no relay server.
- **Restore:** manual (standard `.sql.gz` + `.zip`) with a guide; one-click restore postponed.
- **Output:** one run → two files, `…_database.sql.gz` and `…_files.zip`.
- **Dashboard:** sanselHub for own sites; others use API key + one-paste connection string, documented API, signed webhook.

### Guiding principles
One big button · good defaults (full, daily 03:00, keep 5, email on failure) · 3-question setup · auto-tune instead of asking ·
plain-language errors with a fix · standard files · secure by default (sodium/AES-256-GCM, hashed API key, nonce-checked downloads).

### Reused from
- **seljeDrive:** bootstrap/constants, final single-purpose classes, encrypted token store, REST with permission callbacks and
  rate limiting, OAuth connect/callback, admin template + Selje brand CSS, docs modal, readme structure, donate button.
- **Duplicator (ideas only):** chunked resumable runner, loopback kickoff with fallbacks, lock, stuck-job handling, storage
  adapters, per-storage retention, pre-flight checks.
- **Improvements over both:** GCM/sodium instead of CBC, Google `drive.file` scope, append-only ZIP64 writer, output files
  truncated to last committed size before resuming.

Public repo: commits must use the GitHub noreply address (set in this repo's git config), never the Gmail address. Full old history: private `-archive` repo.
