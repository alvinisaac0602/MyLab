# Heartland Desktop — User Guide for Application Updates

Heartland Desktop keeps your laboratory software up to date automatically while protecting all projects, samples, calculations, reports, and active worksheets.

---

## 1. Checking & Installing Updates

1. Open **Settings** from the left navigation sidebar (`Settings & Updates`).
2. Look at the **Application Updates** card at the top:
   - **Installed Version:** Shows the version currently running on your workstation.
   - **Latest Available:** Shows the newest compatible version discovered on the release server.
   - **Last Successful Update Check:** Shows when Heartland last connected cleanly to check for updates.
3. Click **Check for Updates** at any time to check manually.
4. When a new version is found:
   - You can read the **Release Notes** directly inside the card.
   - If background downloads are enabled, Heartland downloads the update quietly while you continue working (progress is shown in Settings and as a small badge in the top bar).
   - Otherwise, click **Download Update** (or **Retry Download** if a download was interrupted by network loss).
5. Once downloaded, click **Install and Restart**:
   - **No forced restarts:** Heartland never closes or restarts while you are entering test data.
   - **Unsaved work protection:** If any unsaved changes are open (such as edited settings), Heartland prompts you to save or discard them first.
   - **Automatic database backup:** Before restarting, Heartland automatically saves and verifies a `PRE_UPDATE` SQLite backup of all your laboratory records.

---

## 2. Working Offline

Heartland Desktop is designed for full offline laboratory operation:
- If your workstation has no internet connection at startup, Heartland opens normally with full access to all projects, tests, calculations, and PDF reports.
- Automatic update checks are safely queued while offline and run automatically as soon as internet connectivity returns.
- If a download is interrupted by a network drop, active laboratory work is unaffected and you can resume/retry cleanly from **Settings → Application Updates**.

---

## 3. Update Policy & Release Channels (Directors / Administrators)

Directors and administrators with `settings.manage` permission can configure:
- **Enable automatic update checks** (on startup + periodically every 4 hours when online).
- **Download updates in background** automatically when an update is found.
- **Release Channel:**
  - **Stable:** Recommended for all production laboratory computers.
  - **Beta / Testing:** Receives pre-release test versions for evaluation before general rollout.
- **Custom HTTPS Update Server (optional):** Leave blank to use the official Heartland GitHub Releases HTTPS distribution, or enter a custom `https://` feed URL.

---

## 4. Data & Database Migration Protection

When you launch an updated version of Heartland that includes database improvements:
1. Heartland automatically creates and checksum-verifies a **Pre-Migration Backup** before modifying the database.
2. Upgrades run inside atomic transactions and pass full SQLite integrity and foreign-key verification.
3. If an upgrade ever encounters an issue, Heartland **automatically rolls back** to your pre-migration snapshot—preserving all existing projects, samples, raw test measurements, QA approvals, and PDF reports.
4. Directors can review upgrade verification logs under **Show Database Migration Safety Log** in Settings or restore any snapshot from **Backup and Restore**.
