/**
 * ClearWater Dosing — Project Summary
 *
 * Automated pool chemistry monitoring, tracking, chemical dosing report
 * generator, and multi-page Web App portal for "Backyard Pool" (13,000 gal,
 * plaster, uniform depth, Ozone + UV, 50 ppm Borates).
 *
 * ---------------------------------------------------------------------------
 * 1. DATA INGESTION CHANNELS
 * ---------------------------------------------------------------------------
 * - WaterGuru Cloud Polling (WaterGuruCloud.gs):
 *   * `pollWaterGuruCloud()` / `setupWaterGuruCloudTrigger()` (5-minute trigger)
 *   * `testWaterGuruCloud()` (dry-run to `CONFIG.TEST_RECIPIENT_EMAIL`)
 *   Authenticates to AWS Cognito (SRP + Identity Pool) using Script Properties
 *   (`WG_EMAIL`, `WG_PASSWORD`) and invokes `prod-getDashboardView` via AWS SigV4.
 *   Maps `FREE_CL`, `PH`, `TA`, `CH`, `CYA`, `SKIMMER_FLOW`, `waterTemp`, and
 *   cassette life, logging to the tracking spreadsheet and sending a report
 *   whenever `latestMeasureTime` advances (`LAST_WG_TIMESTAMP`).
 *
 * - Google Form & Drive Folder Screenshot OCR (FormScreenshotOcr.gs):
 *   * Form trigger: `onWaterGuruScreenshotSubmit(e)` / `setupFormTrigger()` /
 *     `testLatestFormScreenshot()` (uses `CW_SCREENSHOT_FORM_ID`)
 *   * Drive folder watcher: `checkDriveFolderAndSendDosing()` /
 *     `setupDriveFolderTrigger()` / `removeDriveFolderTrigger()` (15-minute
 *     trigger on `CONFIG.DRIVE_WATCH_FOLDER_ID` from `CW_DRIVE_FOLDER_ID`;
 *     moves processed images to a `Processed` subfolder and tracks
 *     `CLEARWATER_DRIVE_WATCH_PROCESSED_IDS_V1`)
 *   * Manual Drive runner: `processLesliesDriveFile()` (uses
 *     `CW_LESLIES_SAMPLE_FILE_ID`) / `processDriveReadingFile()`
 *   Uses Drive API v3 (`Drive.Files.copy` with OCR) to extract text from
 *   WaterGuru screenshots and Leslie's Water Analysis readouts.
 *
 * ---------------------------------------------------------------------------
 * 2. CHEMISTRY ENGINE, SAFEGUARDS & TEST MODE (Code.gs)
 * ---------------------------------------------------------------------------
 * - Dosing & LSI (`generateDosingPlan`, `calculateLsi`):
 *   Computes Borate-adjusted Carbonate Alkalinity, Langelier Saturation Index
 *   (LSI), and step-by-step chemical doses for TA, pH, Free Chlorine, Calcium
 *   Hardness, and CYA. Blocks all acid/pH adjustments if pH is missing and caps
 *   single muriatic acid additions.
 *
 * - Guardrails:
 *   * Suspicious Reading Detection (`evaluateReadingSuspicion`): Flags low-flow
 *     alerts, out-of-range values, missing pH/FC, or sharp jumps compared to
 *     `CLEARWATER_LAST_VALID_READING_V1` (`resetLastValidReading()`,
 *     `testSuspiciousReadingEmail()`).
 *   * Cold-Water Safeguards: `updateCyaGuardState()` pauses CYA dosing below
 *     65°F until readings hold above 65°F for 3 consecutive days; CH dosing is
 *     also paused below 65°F when CH >= 180 ppm unless normal-pH LSI < -0.45.
 *   * Seasonal Target Switching (`updateSeasonState`): Transitions between Summer
 *     (>=80°F) and Winter (<80°F) FC targets after a 4-day streak.
 *
 * - Configuration & Test Mode:
 *   Reads private settings from Script Properties (`CW_RECIPIENT_EMAIL`,
 *   `CW_TEST_RECIPIENT_EMAIL`, `CW_DRIVE_FOLDER_ID`, `CW_UPLOAD_FORM_URL`).
 *   Test mode is persisted via `CLEARWATER_TEST_MODE_V1` (`isTestModeEnabled()`,
 *   `setTestMode()`, `toggleTestMode()`).
 *
 * ---------------------------------------------------------------------------
 * 3. HTML DRIVE REPORTS & WEB APP PORTAL (Code.gs, *.html)
 * ---------------------------------------------------------------------------
 * - HTML Drive Reports (`saveDosingHtmlReportToDrive`,
 *   `moveOlderReportsToArchive_`, `getLatestWebAppReportLink`):
 *   Saves each dosing report as an HTML file in the "ClearWater Dosing Pool
 *   Project" Drive folder (`CLEARWATER_LATEST_HTML_REPORT_FILE_ID_V1`) and
 *   moves older HTML reports into the `Old Reports` subfolder.
 *
 * - Web App Portal (`doGet`, `NavHeader.html`):
 *   * `?id=<driveFileId>`: Serves a specific saved HTML dosing report directly.
 *   * `?page=report` (default, `Portal.html`): Main portal showing the latest
 *     dosing report and test mode status banner.
 *   * `?page=charts` (`ChartsPage.html`): Interactive SVG time-series charts
 *     with shaded target bands, window filters (30D/90D/180D/365D/All), and
 *     Auto/Winter/Summer FC band toggles (`getWaterGuruInteractiveChartsData_()`).
 *   * `?page=ranges` (`RangesPage.html`): Chemistry ranges & dosing rules with
 *     live WaterGuru reading markers.
 *   * `?page=comparison` (`ComparisonPage.html`): Upgraded Pool (Ozone + UV +
 *     50 ppm Borates) vs. Standard Pool comparison with live status badges.
 *   * `?page=equipment` (`EquipmentPage.html`): Installed equipment roster,
 *     replacement parts, and seasonal maintenance calendar.
 *   * `?page=sheet` (`SheetPage.html`): Read-only HTML table of the WaterGuru
 *     Cloud Log (`getWaterGuruSheetReadOnlyData_()`).
 *   * `?page=reorder` (`ReorderPage.html`): Quick Reorder Links with an
 *     in-browser editor (`saveQuickReorderLinks()`, `resetQuickReorderLinks()`,
 *     persisted in `CLEARWATER_REORDER_LINKS_V1`).
 *   * `?page=test` (`TestPage.html`): Owner-restricted Test & Diagnostics
 *     Runner protected by passcode (`setTestPagePasscode()`,
 *     `verifyTestPageAccess()`, `runWebAppTestFunction()`, stored in
 *     `CLEARWATER_TEST_PAGE_PASSCODE_V1`) for toggling Test Mode and running
 *     allowlisted diagnostic, sync, OCR, SMS, and trigger setup functions.
 *
 * ---------------------------------------------------------------------------
 * 4. NOTIFICATIONS & REPORTING (EmailSender.gs, TextbeltSms.gs, Code.gs)
 * ---------------------------------------------------------------------------
 * - Email Formatting & Sending (EmailSender.gs):
 *   * `sendClearWaterDosingEmail_()`, `formatClearWaterEmail()`,
 *     `buildEmailReportHtml_()`, `buildRangeBarHtml_()`,
 *     `sendOcrParseFailureEmail()`
 *   * Manual sync & send: `syncLatestWaterGuruAndSendEmail()` (logs the latest
 *     WaterGuru Cloud reading, saves the HTML report, and sends the dosing
 *     email without advancing `LAST_WG_TIMESTAMP`)
 *   * Quota checks: `hasSufficientEmailQuota()`, `checkEmailQuota()`
 *   Sends an HTML + plain-text email with range bars, the Safari Web App link,
 *   safety notices, and a retest upload form link to `CONFIG.RECIPIENT_EMAIL`
 *   (or `CONFIG.TEST_RECIPIENT_EMAIL` in test mode).
 *
 * - SMS Dispatcher (Code.gs — Currently Disabled Pending Approval):
 *   * `sendDosingLinkSms_()` reads `CONFIG.SMS_PROVIDER` (`"none"`,
 *     `"textbelt"`, or `"twilio"`). Currently set to `"none"`.
 *
 * - Textbelt SMS (TextbeltSms.gs):
 *   * `sendDosingLinkViaTextbelt_()`, `sendTextbeltSms_()`, `testTextbeltSms()`,
 *     `checkTextbeltProperties()`
 *   Sends the status summary and Web App link using `TEXTBELT_API_KEY` and
 *   `TEXTBELT_TO_NUMBER` / `TEXTBELT_TEST_TO_NUMBER` when enabled.
 *
 * - Twilio SMS (Code.gs):
 *   * `sendDosingLinkViaTwilio_()`, `sendTwilioSms_()`, `testTwilioSms()`,
 *     `checkTwilioProperties()`
 *   Sends the status summary and Web App link using Twilio Script Properties
 *   when enabled.
 *
 * ---------------------------------------------------------------------------
 * 5. SPREADSHEET LOGGING & CHARTS (WaterGuruSheet.gs)
 * ---------------------------------------------------------------------------
 * - `setupWaterGuruSheet()`, `syncLatestWaterGuruToSheet()`,
 *   `logWaterGuruCloudToSheet()`: Creates and updates a standalone Google
 *   Spreadsheet (`WG_CLOUD_SPREADSHEET_ID`) in the "ClearWater Dosing Pool
 *   Project" Drive folder with readings, LSI/dosing summaries, alerts, and raw
 *   measurements JSON.
 * - `buildWaterGuruCharts()`, `setupWeeklyChartsTrigger()`,
 *   `sendWeeklyWaterGuruCharts()`, `testWaterGuruSheetAndEmail()`: Maintains
 *   five 365-day time-series charts on the `Charts` tab and emails them as
 *   inline PNGs every Sunday around 8 AM.
 * - Web App Data Helpers: `getWaterGuruSheetReadOnlyData_()`,
 *   `getWaterGuruChartsHtmlData_()`, `getWaterGuruInteractiveChartsData_()`.
 *
 * ---------------------------------------------------------------------------
 * 6. MANIFEST & SERVICES (appsscript.json)
 * ---------------------------------------------------------------------------
 * - Runtime: V8 | Timezone: `America/Los_Angeles` | Logging: Stackdriver
 * - Web App: `executeAs: "USER_DEPLOYING"`, `access: "ANYONE_ANONYMOUS"`
 * - Advanced Services: Drive API v3 (`Drive`) for image OCR.
 */
