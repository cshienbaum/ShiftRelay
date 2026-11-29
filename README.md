# ShiftRelay

ShiftRelay helps volunteer organizations schedule shifts, recover coverage after cancellations, and track attendance and service hours. Staff manage the roster and review impact reports. Volunteers use a personal dashboard to find opportunities, respond to recovery offers, and print their service records.

The prototype was generated with AI assistance for exploration. It has fictional data and is intended as a reference prototype, with any competition use subject to FBLA’s original-work and outside-assistance rules.

## Open the full app on Windows

Use PowerShell on the same Windows computer as Google Chrome. You need Node.js 24 or later and a local copy of the project.

**On the original project computer**, open PowerShell and run both lines.

```powershell
Set-Location "$env:USERPROFILE\Documents\Codex\2026-11-27\new-chat\ShiftRelay"
node launch.mjs
```

**On another computer**, open the ShiftRelay folder containing `launch.mjs`, `server.ts`, and `package.json` in File Explorer. Type `powershell` in the address bar and press Enter. In that PowerShell window, run `node launch.mjs`. No npm install step is needed.

Leave PowerShell open while using the app. The launcher starts the local server, chooses an available port, and opens the sign-in page in Chrome when installed in a standard location. If the tab does not appear, copy the entire address from the line **ShiftRelay is running at** into Chrome. Use the address printed for this run. The port may change next time.

Choose **Staff** or **Volunteer**, then select **Sign in**. Staff opens the volunteer schedule. Volunteer opens a personal dashboard. Select **Sign out** to switch roles. Both accounts have FAQs and the movable **Ask ShiftRelay** chat widget.

Press **Ctrl+C** in PowerShell to stop the app. Run `node launch.mjs` again from the same folder to reopen it. The server saves changes in `data/shiftrelay.sqlite`. The **Reset demo** control restores the fictional starting records after confirmation.

If PowerShell cannot find `node`, install Node.js 24 or later and open a fresh PowerShell window. If it cannot find `launch.mjs`, check that the current folder contains that file. If your source copy contains `server.ts` and `package.json` but lacks the launcher, run `npm start` and paste its printed address into Chrome.

## Review the demo as Staff

Use the starting demo data for the expected counts below. Stay signed in as Staff to switch between sample volunteers during the recovery walkthrough.

1. On **Schedule**, find **Saturday Service Day**. Intake and Packing together have four required spots, and all four start staffed.
2. Open **Coverage preview**. Select **Saturday Service Day / Intake**, choose **Cancel Volunteer 2**, and click **Preview scenario**. Coverage would fall from 4/4 to 3/4. The live schedule stays intact.
3. Return to **Schedule**. On Intake, click **Cancel Volunteer 2**. **Recover Coverage** proposes moving Volunteer from Packing to Intake and filling the open Packing spot with Volunteer 5, who is on the waitlist.
4. Click **Send recovery offers**. Open **Volunteer portal**, choose **Volunteer**, and click **Accept assignment**. Switch the demo profile to **Volunteer 5** and accept the second offer. Return to **Schedule** and check for 4/4 staffed. The plan applies as one update after both people accept.
5. Open **Impact reports**, set Role to **Packing**, and click **Apply filters**. The seeded results include two attended visits, one no-show, and 3.5 verified hours. Export the displayed rows as CSV or print the report.
6. Open **Attendance** to edit a historical attendance record, then check that the report and the volunteer’s service record update.

## Other workflows

- Publish a shift from **Manage opportunities**. Include a staffing target and specify training if the role requires it.
- Recruit volunteers with **Volunteer portal**, then **Create profile**. Volunteers can set interests and availability, browse matches, sign up, join a waitlist, cancel, and print verified hours.
- Open **FAQs** to find answers that link to the relevant screen. The interface supports keyboard navigation, visible focus, labeled fields, and text statuses.
- Impact reports can filter by event, role, and inclusive date range. **Fill rate** measures scheduled spots divided by required spots. **Attendance** and **No-shows** track recorded outcomes. **Verified hours** are calculated from approved attendance minutes.

## Source guide

- `model.ts` defines typed records and the fictional starting scenario.
- `scheduling.ts` checks training, availability and overlaps. It looks for a direct waitlist replacement first, then a flexible confirmed volunteer whose current shift has an eligible standby. The waitlist is considered in enrollment order.
- `actions.ts` validates edits, rejects stale submissions, and applies accepted recovery plans together.
- `server.ts` serves the interface and persists workspace state in a SQLite transaction. What-if simulations work on a temporary copy.
- `public/` contains the accessible, responsive browser interface using HTML, CSS, and JavaScript.

Run `node --test` in the project folder to check scheduling, recovery, and attendance validation.

TypeScript keeps shift, signup, and recovery-plan records explicit. Node 24 runs the project’s TypeScript directly, and its built-in SQLite module supplies durable local storage. The app ships with no third-party dependencies, templates, external fonts, images, or other media.

## Prototype scope

Coordinator access and volunteer identities are simulated on a single machine. Invitations appear in the demo profiles, with no email or text messages sent. Training and daily availability are profile fields. Use fictional data in this prototype. Real deployment would require authentication, coordinator-managed training records, and secure hosting.
