/**
 * ClearWater Dosing — Project Summary
 *
 * Automated pool chemistry monitoring, tracking, and chemical dosing report
 * generator for "Backyard Pool" (13,000 gal, plaster, uniform depth,
 * Ozone + UV, 50 ppm Borates).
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
 *     `testLatestFormScreenshot()`
 *   * Drive folder watcher: `checkDriveFolderAndSendDosing()` /
 *     `setupDriveFolderTrigger()` / `removeDriveFolderTrigger()` (15-minute
 *     trigger on `CONFIG.DRIVE_WATCH_FOLDER_ID`; moves processed images to a
 *     `Processed` subfolder and tracks `CLEARWATER_DRIVE_WATCH_PROCESSED_IDS_V1`)
 *   * Manual Drive runner: `processLesliesDriveFile()` / `processDriveReadingFile()`
 *   Uses Drive API v3 (`Drive.Files.copy` with OCR) to extract text from
 *   WaterGuru screenshots and Leslie's Water Analysis readouts.
 *
 * ---------------------------------------------------------------------------
 * 2. CHEMISTRY ENGINE, SAFEGUARDS & WEB APP (Code.gs)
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
 *   * Cold-Water CYA Safeguard (`updateCyaGuardState`): Pauses CYA dosing below
 *     65°F until readings hold above 65°F for 3 consecutive days.
 *   * Seasonal Target Switching (`updateSeasonState`): Transitions between Summer
 *     (>=80°F) and Winter (<80°F) FC targets after a 4-day streak.
 *
 * - HTML Drive Reports & Web App (`doGet`, `saveDosingHtmlReportToDrive`,
 *   `moveOlderReportsToArchive_`, `getLatestWebAppReportLink`):
 *   Saves each dosing report as an HTML file in the "ClearWater Dosing Pool
 *   Project" Drive folder (`CLEARWATER_LATEST_HTML_REPORT_FILE_ID_V1`), moves
 *   older HTML reports into the `Old Reports` subfolder, and serves the
 *   report via the Web App `doGet()` endpoint so iPhones can open reports
 *   directly in Safari.
 *
 * ---------------------------------------------------------------------------
 * 3. NOTIFICATIONS & REPORTING (EmailSender.gs, TextbeltSms.gs, Code.gs)
 * ---------------------------------------------------------------------------
 * - Email Formatting & Sending (EmailSender.gs):
 *   * `sendClearWaterDosingEmail_()`, `formatClearWaterEmail()`,
 *     `buildEmailReportHtml_()`, `sendOcrParseFailureEmail()`
 *   * Manual sync & send: `syncLatestWaterGuruAndSendEmail()` (logs the latest
 *     WaterGuru Cloud reading, saves the HTML report, and sends the dosing
 *     email without advancing `LAST_WG_TIMESTAMP`)
 *   * Quota checks: `hasSufficientEmailQuota()`, `checkEmailQuota()`
 *   Sends an HTML + plain-text email with the Safari Web App link, safety
 *   notices, quick reorder links, and a retest upload form link to
 *   `CONFIG.RECIPIENT_EMAIL` (or `CONFIG.TEST_RECIPIENT_EMAIL` in test mode).
 *
 * - SMS Dispatcher (Code.gs — Currently Disabled Pending Approval):
 *   * `sendDosingLinkSms_()` reads `CONFIG.SMS_PROVIDER` (`"none"`,
 *     `"textbelt"`, or `"twilio"`). Currently set to `"none"` so both SMS
 *     providers are ignored until approval is complete.
 *
 * - Textbelt SMS (TextbeltSms.gs):
 *   * `sendDosingLinkViaTextbelt_()`, `sendTextbeltSms_()`, `testTextbeltSms()`,
 *     `checkTextbeltProperties()`
 *   Sends the status summary and Safari Web App link using Script Property
 *   `TEXTBELT_API_KEY` and `TEXTBELT_TO_NUMBER` (from Script Properties
 *   `TEXTBELT_TO_NUMBER` / `TEXTBELT_TEST_TO_NUMBER` or the fallback constant)
 *   when `CONFIG.SMS_PROVIDER` is `"textbelt"`.
 *
 * - Twilio SMS (Code.gs):
 *   * `sendDosingLinkViaTwilio_()`, `sendTwilioSms_()`, `testTwilioSms()`,
 *     `checkTwilioProperties()`
 *   Sends the status summary and Safari Web App link using Twilio Script
 *   Properties when `CONFIG.SMS_PROVIDER` is `"twilio"`.
 *
 * ---------------------------------------------------------------------------
 * 4. SPREADSHEET LOGGING & CHARTS (WaterGuruSheet.gs)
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
 *
 * ---------------------------------------------------------------------------
 * 5. MANIFEST & SERVICES (appsscript.json)
 * ---------------------------------------------------------------------------
 * - Runtime: V8 | Timezone: `America/Los_Angeles` | Logging: Stackdriver
 * - Web App: `executeAs: "USER_DEPLOYING"`, `access: "ANYONE_ANONYMOUS"`
 * - Advanced Services: Drive API v3 (`Drive`) for image OCR.
 */
