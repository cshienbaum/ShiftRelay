# ShiftRelay

ShiftRelay is a local prototype for recruiting, scheduling, and tracking volunteers in a customizable organization workspace. The prototype was generated with AI assistance for exploration. It has fictional data and is intended as a reference prototype, with any competition use subject to FBLA’s original-work and outside-assistance rules.

## Open on your computer

1. Install Node.js 24 or later.
2. Extract the ZIP. Open a terminal in the `shiftrelay` folder.
3. Run `npm start`. No `npm install` is needed.
4. Open [http://127.0.0.1:4310](http://127.0.0.1:4310) in your browser. Keep the terminal open during use.

Node creates a local SQLite database in `data/`. Changes survive restarts. **Reset demo** restores the fictional records after asking for confirmation. Run `npm test` to verify the scheduling and validation rules. To stop the server, press Ctrl+C.

## Try the coverage recovery

1. On **Schedule**, find **Saturday Service Day**. Intake and Packing together have four required spots, and all four start staffed.
2. Open **Coverage preview**. Select **Saturday Service Day / Intake**, choose **Cancel Volunteer 2**, and click **Preview scenario**. Coverage would fall from 4/4 to 3/4. The live schedule stays intact.
3. On Intake, click **Cancel Volunteer 2**. **Recover Coverage** proposes moving Volunteer from Packing to Intake and filling her Packing spot with Volunteer 5, who is on the waitlist.
4. Click **Send recovery offers**. Open **Volunteer portal**, choose **Volunteer**, and click **Accept assignment**. Switch the demo profile to **Volunteer 5** and accept the second offer. Return to **Schedule** and check for 4/4 staffed. The plan applies as one update after both people accept.
5. Open **Impact reports**, set Role to **Packing**, and click **Apply filters**. The seeded results include two attended visits, one no-show, and 3.5 verified hours. Export the displayed rows as CSV or print the report.
6. Open **Attendance** to edit a historical attendance record, then check that the report and the volunteer’s service record update.

## Other workflows

- Publish a shift from **Manage opportunities**. Include a staffing target and specify training if the role requires it.
- Recruit volunteers with **Volunteer portal → Create profile**. Volunteers can set interests and availability, browse matches, sign up, join a waitlist, cancel, and print verified hours.
- Open **FAQs** to find answers that link to the relevant screen. The interface supports keyboard navigation, visible focus, labeled fields, and text statuses.
- Impact reports can filter by event, role, and inclusive date range. **Fill rate** measures scheduled spots divided by required spots. **Attendance** and **No-shows** track recorded outcomes. **Verified hours** are calculated from approved attendance minutes.

## Source guide

- `model.ts` defines typed records and the fictional starting scenario.
- `scheduling.ts` checks training, availability and overlaps. It looks for a direct waitlist replacement first, then a flexible confirmed volunteer whose current shift has an eligible standby. The waitlist is considered in enrollment order.
- `actions.ts` validates edits, rejects stale submissions, and applies accepted recovery plans together.
- `server.ts` serves the interface and persists workspace state in a SQLite transaction. What-if simulations work on a temporary copy.
- `public/` contains the accessible, responsive browser interface using HTML, CSS, and JavaScript.

TypeScript keeps shift, signup, and recovery-plan records explicit. Node 24 runs the project’s TypeScript directly, and its built-in SQLite module supplies durable local storage. The app ships with no third-party dependencies, templates, external fonts, images, or other media.

## Prototype scope

Coordinator access and volunteer identities are simulated on a single machine. Invitations appear in the demo profiles, with no email or text messages sent. Training and daily availability are profile fields. Use fictional data in this prototype. Real deployment would require authentication, coordinator-managed training records, and secure hosting.
