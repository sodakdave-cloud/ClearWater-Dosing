/**
 * ClearWater Dosing — Core Chemistry Engine, Guardrails & Web App (Google Apps Script)
 */

const _scriptProps = PropertiesService.getScriptProperties();
const CONFIG = {
  "RECIPIENT_EMAIL": _scriptProps.getProperty('CW_RECIPIENT_EMAIL') || "",
  "TEST_RECIPIENT_EMAIL": _scriptProps.getProperty('CW_TEST_RECIPIENT_EMAIL') || "",
  "TEST_MODE": false,
  "SMS_PROVIDER": "none",
  "GMAIL_QUERY": "waterguru OR \"Water Guru\" OR \"Daily Pool Summary\"",
  "DRIVE_WATCH_FOLDER_ID": _scriptProps.getProperty('CW_DRIVE_FOLDER_ID') || "",
  "POOL_NAME": "Backyard Pool",
  "VOLUME_GALLONS": 13000,
  "SURFACE": "plaster",
  "LAYOUT": "uniform_depth",
  "HAS_OZONE": true,
  "HAS_UV": true,
  "BORATES_LOCKED_PPM": 50,
  "CASSETTE_MODEL": "WaterGuru Cassette C5+ (3-Pack — Direct)",
  "CASSETTE_REORDER_DAYS": 14,
  "CHLORINE_NAME": "12.5% HASA Hasachlor Liquid Chlorine (Sodium Hypochlorite)",
  "CHLORINE_IS_LIQUID": true,
  "CHLORINE_OZ_PER_10K_PER_PPM": 10,
  "ACID_NAME": "31.45% Muriatic Acid (20° Baumé)",
  "ACID_IS_LIQUID": true,
  "ACID_STRENGTH_MULTIPLIER": 1,
  "PH_UP_NAME": "20 Mule Team Borax (Sodium Tetraborate)",
  "PH_UP_WEIGHT_FACTOR": 1.9,
  "ALKALINITY_PRODUCT_NAME": "Arm & Hammer Baking Soda (Sodium Bicarbonate)",
  "CALCIUM_NAME": "77% Calcium Chloride Flakes",
  "CALCIUM_OZ_PER_10K_PER_10PPM": 17.5,
  "STABILIZER_NAME": "100% Granular Cyanuric Acid (Stabilizer)",
  "STABILIZER_IS_LIQUID": false,
  "STABILIZER_OZ_PER_10K_PER_10PPM": 13.3,
  "TARGETS": {
    "fcWinterMin": 1.0,
    "fcWinterMax": 3.0,
    "fcSummerMin": 2.5,
    "fcSummerMax": 4.5,
    "phMin": 7.2,
    "phIdeal": 7.5,
    "phMax": 7.7,
    "taMin": 70,
    "taIdeal": 80,
    "taMax": 100,
    "chMin": 240,
    "chIdeal": 270,
    "chMax": 300,
    "cyaMin": 30,
    "cyaIdeal": 40,
    "cyaMax": 50
  }
};

const QUICK_REORDER_LINKS = [
  {
    category: 'WaterGuru Cassettes',
    label: 'WaterGuru Cassette C5+ (3-Pack — Direct)',
    url: 'https://waterguru.com/products/waterguru-cassette-c5-plus-3-pack?variant=63412672921969&utm_source=AMZN_US_ShopDirect',
  },
  {
    category: 'Chlorine',
    label: '12.5% Hasachlor Liquid Chlorine (Sodium Hypochlorite)',
    url: 'https://www.amazon.com/dp/B0BR64V85R?ref_=ppx_hzsearch_conn_dt_b_fed_asin_title_1&th=1',
  },
  {
    category: 'pH Down',
    label: '31.45% Muriatic Acid (20° Baumé)',
    url: 'https://www.amazon.com/dp/B08BRW4YVG?ref_=ppx_hzsearch_conn_dt_b_fed_asin_title_1&th=1',
  },
  {
    category: 'Cyanuric Acid (CYA)',
    label: 'Swim Stabilizer Conditioner Bag',
    url: 'https://www.amazon.com/Swim-Stabilizer-Conditioner-Bag/dp/B08LHD7BK4/ref=sr_1_1_sspa?crid=29R9SHJUVSP3J&dib=eyJ2IjoiMSJ9.GEef1Vl0nJmyXZAd2uKvcZlgjlcghOJyzjf6rOI1xaQRbRClrN0KoabYmrHv0rwfMbUKl0NpvYAh57gEdZCZO2V3BkX9Iu-A24tm-D1BIOHCOGyh12yftjWDLk9C6BqXRfLGe5rJ1hSgPx6qhhFWGbeBpbAbHEhcf0jCZl3mbpNVwL-a6GvKLQeYP36DKCWsPWE8rz8OhK5Voo2NT3jc3mQkH5qU9XelOrUw3XROy48.uAadvnPqBfMeOUqsA1UUu7FLppSYizgxuCpg42cpo3k&dib_tag=se&keywords=cyanuric%2Bacid%2Bpool%2Bstabilizer%2B5%2Blb&qid=1796538349&sprefix=granular%2Bcyanuric%2Bacid%2Bstabilizer%2Bpool%2B5%2Caps%2C357&sr=8-1-spons&sp_csd=d2lkZ2V0TmFtZT1zcF9hdGY&th=1',
  },
  {
    category: 'Total Alkalinity',
    label: 'Aromasong Sodium Bicarbonate Alkalinity Increaser',
    url: 'https://www.amazon.com/Aromasong-Sodium-Bicarbonate-Alkalinity-Increaser/dp/B0GV4MTNQK/ref=sr_1_3?dib=eyJ2IjoiMSJ9.5iCadzp4v5QbXNuQCFaOwsQyqtjTqJ7QlJI2e_0u32PFFloOE3310-CZ4-uJ-4NqWsNG-AwXix6ys-YAS_jtkLaYqw0ysKjCJssIN7-JL_uca7PVrFLPXE7xEVwEmubdpK5ahQVMlPghvghoLa5BfAreDjhk9tdkMm8kjNrFXbGTkSrTTBOdJnDz_IDVjg0i4aMdxbZRvg53lczk8JcOM14Kv3NxsYlJiGX65Bfhkzquc81EOEI3J36vlI2uzCxi8_GNUIQF_oj6FQ2O8reKlRSaToUJ7LExjnOrKzOyCK0.VkU2AUUg11x7crKoadbS4xqW8oCe0HilmE4picO0IuQ&dib_tag=se&keywords=arm+and+hammer+baking+soda+pool+bag&qid=1796538031&sr=8-3',
  },
  {
    category: 'Calcium Hardness',
    label: 'Robelle 2825B Calcium Increaser 25 Pounds',
    url: 'https://www.amazon.com/Robelle-2825B-Calcium-Increaser-25-Pounds/dp/B07B81QNWS/ref=sr_1_1_sspa?dib=eyJ2IjoiMSJ9.qRFESwViEu3bOMlmOIIeG_y-6vYEK5477Tfq-jX23t5Vtoc25QDNp4Mio6Uz89ud-_cTmnsKaDA1UEw0z8_i2dnztR4Xshubs_o-r5JOK5BdvsvMXK4_FwgH9P08D9RvkN4FsyYIgMZpVwcx5vYfrWvHAp_VXrMe28O85Asvpw8HBG-zqsg0YCznr_ezaGPO988ovHCTV5f8CPCvBo49dkF-lRsRMTPeHcJ2aVyUS9c.GaOS_dSL7JJ5r3hEHm0wj9EJa4Rc4PKFLyXiVDqulQA&dib_tag=se&keywords=calcium%2Bchloride%2Bflakes%2Bpool&qid=1796538111&sr=8-1-spons&sp_csd=d2lkZ2V0TmFtZT1zcF9hdGY&th=1',
  },
  {
    category: 'pH Up',
    label: '20 Mule Team Laundry Booster',
    url: 'https://www.amazon.com/20-Mule-Team-Laundry-Booster/dp/B000VCFAXO/ref=sr_1_1?crid=2SFRZB8JK8X8S&dib=eyJ2IjoiMSJ9.OVTHfbal7IH4NpAY1oviQbkPVwl--AvMjEWyeY2WUfkiFlRURxHMMu58uMxSCZar9dLb5_VhxR_ycvgeUuOCehVKZ-UhwteTm77SSkCvr_7V6OIvByh0tkVyk1-IAZrDHlDZqQD35IlVc0laJZjd3hF2RBTG93zLWqIOcUgr012Yg-mWS_sZv1qXIV4zyARzizrUoQilC8Pj0Uiim7A9SMcggk55nQgRg06hkSgiQp0.MZFEDuoUhsrjccuaUcxFAgkzPj9QdibvnsK-Pu27e-Q&dib_tag=se&keywords=20%2Bmule%2Bteam%2Bborax%2Bin%2Bbucket&qid=1796537656&rdc=1&sprefix=20%2Bmule%2Bteam%2Bborax%2Bin%2Bbucket%2Caps%2C407&sr=8-1&th=1',
  },
  {
    category: 'Borates',
    label: 'Duda Energy Granular Boric Acid (99.9%, 55 lb pail)',
    url: 'https://www.amazon.com/dp/B0C65XV8T7?ref=ppx_yo2ov_dt_b_fed_asin_title&th=1',
  },
];

const WATERGURU_UPLOAD_FORM_URL = _scriptProps.getProperty('CW_UPLOAD_FORM_URL') || "";
const TWILIO_BASE_URL = 'https://api.twilio.com/2010-04-01';

const CYA_GUARD_KEY = 'CLEARWATER_CYA_GUARD_STATE_V1';
const SEASON_STATE_KEY = 'CLEARWATER_SEASON_STATE_V1';
const LAST_VALID_READING_KEY = 'CLEARWATER_LAST_VALID_READING_V1';
const LATEST_HTML_REPORT_FILE_ID_KEY = 'CLEARWATER_LATEST_HTML_REPORT_FILE_ID_V1';
const TEST_MODE_KEY = 'CLEARWATER_TEST_MODE_V1';
const REORDER_LINKS_KEY = 'CLEARWATER_REORDER_LINKS_V1';
const TEST_PAGE_PASSCODE_KEY = 'CLEARWATER_TEST_PAGE_PASSCODE_V1';
const OLD_REPORTS_FOLDER_NAME = 'Old Reports';
const SEASON_SUMMER_MIN_TEMP_F = 80;
const SEASON_SWITCH_DAYS = 4;
const COLD_TRIGGER_F = 65;
const WARM_RESUME_F = 65;
const WARM_RESUME_DAYS = 3;

CONFIG.TEST_MODE = isTestModeEnabled();

const ALLOWED_WEB_APP_TEST_FUNCTIONS = {
  enableTestMode: function () {
    return setTestMode(true);
  },
  disableTestMode: function () {
    return setTestMode(false);
  },
  testWaterGuruCloud: function () {
    return testWaterGuruCloud();
  },
  testSuspiciousReadingEmail: function () {
    return testSuspiciousReadingEmail();
  },
  testLatestFormScreenshot: function () {
    return testLatestFormScreenshot();
  },
  processLesliesDriveFile: function () {
    return processLesliesDriveFile();
  },
  testWaterGuruSheetAndEmail: function () {
    return testWaterGuruSheetAndEmail();
  },
  syncLatestWaterGuruToSheet: function () {
    return syncLatestWaterGuruToSheet();
  },
  syncLatestWaterGuruAndSendEmail: function () {
    return syncLatestWaterGuruAndSendEmail();
  },
  buildWaterGuruCharts: function () {
    return buildWaterGuruCharts();
  },
  checkEmailQuota: function () {
    return { remainingDailyQuota: checkEmailQuota() };
  },
  checkTwilioProperties: function () {
    return checkTwilioProperties();
  },
  checkTextbeltProperties: function () {
    return checkTextbeltProperties();
  },
  testTwilioSms: function () {
    return testTwilioSms();
  },
  testTextbeltSms: function () {
    return testTextbeltSms();
  },
  resetLastValidReading: function () {
    return resetLastValidReading();
  },
  pollWaterGuruCloud: function () {
    return pollWaterGuruCloud();
  },
  checkDriveFolderAndSendDosing: function () {
    return checkDriveFolderAndSendDosing();
  },
  sendWeeklyWaterGuruCharts: function () {
    return sendWeeklyWaterGuruCharts();
  },
  setupWaterGuruSheet: function () {
    return setupWaterGuruSheet();
  },
  getLatestWebAppReportLink: function () {
    return getLatestWebAppReportLink();
  },
  setupWaterGuruCloudTrigger: function () {
    return setupWaterGuruCloudTrigger();
  },
  setupDriveFolderTrigger: function () {
    return setupDriveFolderTrigger();
  },
  removeDriveFolderTrigger: function () {
    return removeDriveFolderTrigger();
  },
  setupFormTrigger: function () {
    return setupFormTrigger();
  },
  setupWeeklyChartsTrigger: function () {
    return setupWeeklyChartsTrigger();
  },
};

/**
 * Returns whether test mode is currently enabled, checking the persisted
 * Script Property first and falling back to CONFIG.TEST_MODE.
 *
 * @returns {boolean} True when test mode is enabled.
 */
function isTestModeEnabled() {
  try {
    const saved = PropertiesService.getScriptProperties().getProperty(TEST_MODE_KEY);
    if (saved === 'true') return true;
    if (saved === 'false') return false;
  } catch (err) {
    console.warn('Unable to read ' + TEST_MODE_KEY + ': ' + err.message);
  }
  return Boolean(CONFIG.TEST_MODE);
}

/**
 * Turns test mode on or off and persists the setting in Script Properties.
 *
 * @param {boolean} enabled Pass true to turn test mode on, or false to turn it off.
 * @returns {{testMode: boolean}} Updated test mode state.
 */
function setTestMode(enabled) {
  if (typeof enabled !== 'boolean') {
    throw new Error('setTestMode(enabled) requires a boolean (true or false).');
  }
  PropertiesService.getScriptProperties().setProperty(TEST_MODE_KEY, String(enabled));
  CONFIG.TEST_MODE = enabled;
  console.log('Test mode is now ' + (enabled ? 'ON' : 'OFF') + '.');
  return { testMode: enabled };
}

/**
 * Toggles test mode between on and off (convenient when running from the
 * Apps Script editor without arguments).
 *
 * @returns {{testMode: boolean}} Updated test mode state.
 */
function toggleTestMode() {
  return setTestMode(!isTestModeEnabled());
}

/**
 * Web App GET endpoint:
 * - `?id=<driveFileId>` serves a specific saved HTML dosing report directly.
 * - `?page=sheet` serves the read-only HTML Logger Sheet page.
 * - `?page=charts` serves the HTML Pool Health Charts page.
 * - `?page=reorder` serves the HTML Quick Reorder Links page.
 * - `?page=test` serves the ClearWater Dosing Test & Diagnostics page.
 * - `?page=ranges` serves the HTML Chemistry Ranges & Dosing Rules page.
 * - `?page=comparison` serves the HTML Pool Comparison page.
 * - `?page=equipment` serves the HTML Equipment & Maintenance Schedule page.
 * - Default (or `?page=report`) serves the main ClearWater Dosing Portal page
 *   showing the most recent dosing report with top navigation links.
 *
 * @param {GoogleAppsScript.Events.DoGet} e Web App request event.
 * @returns {GoogleAppsScript.HTML.HtmlOutput} Rendered HTML page.
 */
function doGet(e) {
  const requestedId =
    e && e.parameter && e.parameter.id ? String(e.parameter.id).trim() : '';
  const requestedPage =
    e && e.parameter && e.parameter.page
      ? String(e.parameter.page).trim().toLowerCase()
      : '';

  if (requestedId) {
    const htmlById = getHtmlReportById_(requestedId);
    if (!htmlById) {
      return buildEmptyReportHtmlOutput_();
    }
    return buildWebAppHtmlOutput_(htmlById);
  }

  if (requestedPage === 'sheet') {
    return buildSheetPageHtmlOutput_();
  }

  if (requestedPage === 'charts') {
    return buildChartsPageHtmlOutput_();
  }

  if (requestedPage === 'reorder') {
    return buildReorderPageHtmlOutput_();
  }

  if (requestedPage === 'test') {
    return buildTestPageHtmlOutput_();
  }

  if (requestedPage === 'ranges') {
    return buildReferencePageHtmlOutput_('RangesPage', 'ClearWater Dosing — Chemistry Ranges', 'ranges');
  }

  if (requestedPage === 'comparison') {
    return buildReferencePageHtmlOutput_('ComparisonPage', 'ClearWater Dosing — Pool Comparison', 'comparison');
  }

  if (requestedPage === 'equipment') {
    return buildReferencePageHtmlOutput_('EquipmentPage', 'ClearWater Dosing — Equipment Schedule', 'equipment');
  }

  return buildPortalHtmlOutput_();
}

function buildEmptyReportHtmlOutput_() {
  const emptyHtml =
    '<!DOCTYPE html><html><head><meta charset="utf-8"></head>' +
    '<body style="font-family:-apple-system,BlinkMacSystemFont,Segoe UI,Roboto,sans-serif;padding:24px;max-width:600px;margin:0 auto;color:#0F172A;">' +
    '<h2 style="color:#0369A1;margin-top:0;">ClearWater Dosing</h2>' +
    '<p>No HTML dosing report is available yet. Run <code>testWaterGuruCloud()</code> or wait for the next scheduled reading.</p>' +
    '</body></html>';
  return buildWebAppHtmlOutput_(emptyHtml);
}

function buildWebAppHtmlOutput_(html) {
  return HtmlService.createHtmlOutput(html)
    .setTitle('ClearWater Dosing Report')
    .addMetaTag('viewport', 'width=device-width, initial-scale=1');
}

function buildPortalHtmlOutput_() {
  const template = HtmlService.createTemplateFromFile('Portal');
  template.portalData = getWebAppPortalData_();
  template.activePage = 'report';
  return template
    .evaluate()
    .setTitle('ClearWater Dosing — Latest Report')
    .addMetaTag('viewport', 'width=device-width, initial-scale=1');
}

function buildSheetPageHtmlOutput_() {
  const template = HtmlService.createTemplateFromFile('SheetPage');
  template.portalData = getWebAppPortalData_();
  template.sheetData = getWaterGuruSheetReadOnlyData_(250);
  template.activePage = 'sheet';
  return template
    .evaluate()
    .setTitle('ClearWater Dosing — Logger Sheet')
    .addMetaTag('viewport', 'width=device-width, initial-scale=1');
}

function buildChartsPageHtmlOutput_() {
  const template = HtmlService.createTemplateFromFile('ChartsPage');
  template.portalData = getWebAppPortalData_();
  template.chartsData = getWaterGuruInteractiveChartsData_();
  template.activePage = 'charts';
  return template
    .evaluate()
    .setTitle('ClearWater Dosing — Pool Health Charts')
    .addMetaTag('viewport', 'width=device-width, initial-scale=1');
}

function buildReorderPageHtmlOutput_() {
  const template = HtmlService.createTemplateFromFile('ReorderPage');
  template.portalData = getWebAppPortalData_();
  template.reorderLinks = getQuickReorderLinks_();
  template.activePage = 'reorder';
  return template
    .evaluate()
    .setTitle('ClearWater Dosing — Quick Reorder')
    .addMetaTag('viewport', 'width=device-width, initial-scale=1');
}

function parseOptionalFloat_(val) {
  if (val === null || val === undefined || val === '') return null;
  const num = Number(val);
  return isFinite(num) ? num : null;
}

function getLatestWaterGuruReadingForUi_() {
  const sheetData = getWaterGuruSheetReadOnlyData_(1);
  if (!sheetData || !sheetData.hasSheet || !sheetData.rows || sheetData.rows.length === 0) {
    return { hasReading: false };
  }
  const row = sheetData.rows[0];
  return {
    hasReading: true,
    timestamp: row[0] || '',
    season: row[3] || '',
    freeChlorine: parseOptionalFloat_(row[4]),
    ph: parseOptionalFloat_(row[5]),
    totalAlkalinity: parseOptionalFloat_(row[6]),
    carbonateAlk: parseOptionalFloat_(row[7]),
    calciumHardness: parseOptionalFloat_(row[8]),
    cyanuricAcid: parseOptionalFloat_(row[9]),
    waterTempF: parseOptionalFloat_(row[10]),
    lsi: parseOptionalFloat_(row[11]),
    lowFlowDetected: row[13] === 'YES',
    isSuspicious: row[15] === 'YES',
    boratesPpm: CONFIG.BORATES_LOCKED_PPM,
  };
}

function buildReferencePageHtmlOutput_(templateName, pageTitle, pageKey) {
  const template = HtmlService.createTemplateFromFile(templateName);
  template.portalData = getWebAppPortalData_();
  template.latestReading = getLatestWaterGuruReadingForUi_();
  template.activePage = pageKey || 'report';
  return template
    .evaluate()
    .setTitle(pageTitle)
    .addMetaTag('viewport', 'width=device-width, initial-scale=1');
}

function include(filename) {
  return HtmlService.createHtmlOutputFromFile(filename).getContent();
}

function renderNavHeader_(portalData, activePage) {
  const t = HtmlService.createTemplateFromFile('NavHeader');
  t.portalData = portalData;
  t.activePage = activePage || 'report';
  return t.evaluate().getContent();
}

/**
 * Returns the saved Quick Reorder Links from Script Properties, or falls back
 * to the default QUICK_REORDER_LINKS list.
 *
 * @returns {Array<{category: string, label: string, url: string}>}
 */
function getQuickReorderLinks_() {
  try {
    const raw = PropertiesService.getScriptProperties().getProperty(REORDER_LINKS_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed)) {
        return parsed.map(function (item) {
          return {
            category: String((item && item.category) || '').trim(),
            label: String((item && item.label) || '').trim(),
            url: String((item && item.url) || '').trim(),
          };
        });
      }
    }
  } catch (err) {
    console.warn('Unable to read ' + REORDER_LINKS_KEY + ': ' + err.message);
  }
  return QUICK_REORDER_LINKS.map(function (item) {
    return {
      category: item.category,
      label: item.label,
      url: item.url,
    };
  });
}

/**
 * Validates and persists updated Quick Reorder Links from the Reorder page
 * after verifying the Test Page passcode.
 *
 * @param {Array<{category: string, label: string, url: string}>} links Updated link list.
 * @param {string} passcode Test Page passcode.
 * @returns {{links: Array<{category: string, label: string, url: string}>, savedAt: string}}
 */
function saveQuickReorderLinks(links, passcode) {
  verifyTestPagePasscode_(passcode);

  if (!Array.isArray(links)) {
    throw new Error('Links must be an array.');
  }

  const sanitized = [];
  for (let i = 0; i < links.length; i++) {
    const item = links[i] || {};
    const category = String(item.category || '').trim();
    const label = String(item.label || '').trim();
    const url = String(item.url || '').trim();

    if (!label) {
      throw new Error('Item ' + (i + 1) + ' is missing a product name.');
    }
    if (!/^https:\/\/\S+$/i.test(url)) {
      throw new Error('Item ' + (i + 1) + ' must have a valid https:// URL.');
    }

    sanitized.push({
      category: category || 'General',
      label: label,
      url: url,
    });
  }

  PropertiesService.getScriptProperties().setProperty(
    REORDER_LINKS_KEY,
    JSON.stringify(sanitized)
  );
  console.log('Saved ' + sanitized.length + ' quick reorder link(s) to Script Properties.');

  return {
    links: sanitized,
    savedAt: Utilities.formatDate(
      new Date(),
      Session.getScriptTimeZone(),
      'MMM d, yyyy · h:mm:ss a z'
    ),
  };
}

/**
 * Clears any custom saved reorder links and restores the default QUICK_REORDER_LINKS
 * after verifying the Test Page passcode.
 *
 * @param {string} passcode Test Page passcode.
 * @returns {{links: Array<{category: string, label: string, url: string}>, resetAt: string}}
 */
function resetQuickReorderLinks(passcode) {
  verifyTestPagePasscode_(passcode);

  PropertiesService.getScriptProperties().deleteProperty(REORDER_LINKS_KEY);
  console.log('Reset quick reorder links to defaults.');
  return {
    links: getQuickReorderLinks_(),
    resetAt: Utilities.formatDate(
      new Date(),
      Session.getScriptTimeZone(),
      'MMM d, yyyy · h:mm:ss a z'
    ),
  };
}

function buildTestPageHtmlOutput_() {
  const template = HtmlService.createTemplateFromFile('TestPage');
  const portalData = getWebAppPortalData_();
  template.portalData = portalData;
  template.activePage = 'test';
  template.homeUrl = portalData.serviceUrl;
  template.reportUrl = portalData.reportUrl;
  template.poolName = CONFIG.POOL_NAME;
  template.testRecipient = CONFIG.TEST_RECIPIENT_EMAIL || CONFIG.RECIPIENT_EMAIL;
  template.testMode = isTestModeEnabled();
  template.passcodeConfigured = isTestPagePasscodeConfigured_();
  return template
    .evaluate()
    .setTitle('ClearWater Dosing — Test Runner')
    .addMetaTag('viewport', 'width=device-width, initial-scale=1');
}

function extractBodyInnerHtml_(fullHtml) {
  if (!fullHtml) return '';
  const bodyMatch = /<body[^>]*>([\s\S]*?)<\/body>/i.exec(fullHtml);
  return bodyMatch && bodyMatch[1] ? bodyMatch[1].trim() : fullHtml;
}

/**
 * Collects links, metadata, and the most recent dosing report HTML for the
 * ClearWater Dosing Web App pages.
 *
 * @returns {Object} Portal display data and links.
 */
function getWebAppPortalData_() {
  const serviceUrl = ScriptApp.getService().getUrl() || '';
  const latestReportFile = getLatestHtmlReportFile_();
  let sheetUrl = '';

  const savedSheetId = PropertiesService.getScriptProperties().getProperty(WG_SPREADSHEET_ID_KEY);
  if (savedSheetId) {
    try {
      sheetUrl = DriveApp.getFileById(savedSheetId).getUrl();
    } catch (err) {
      console.warn('Unable to load logger sheet URL for portal: ' + err.message);
    }
  }

  let latestReportDateStr = '';
  let latestReportHtml = '';
  if (latestReportFile) {
    if (latestReportFile.getDateCreated()) {
      latestReportDateStr = Utilities.formatDate(
        latestReportFile.getDateCreated(),
        Session.getScriptTimeZone(),
        'MMM d, yyyy · h:mm a z'
      );
    }
    try {
      latestReportHtml = extractBodyInnerHtml_(latestReportFile.getBlob().getDataAsString());
    } catch (err) {
      console.warn('Unable to read latest report HTML for portal: ' + err.message);
    }
  }

  return {
    poolName: CONFIG.POOL_NAME,
    volumeGallons: CONFIG.VOLUME_GALLONS.toLocaleString(),
    testMode: isTestModeEnabled(),
    serviceUrl: serviceUrl,
    reportUrl: serviceUrl ? serviceUrl + '?page=report' : '',
    hasReport: Boolean(latestReportFile && latestReportHtml),
    latestReportName: latestReportFile ? latestReportFile.getName() : '',
    latestReportDate: latestReportDateStr,
    latestReportHtml: latestReportHtml,
    sheetUrl: sheetUrl,
    sheetPageUrl: serviceUrl ? serviceUrl + '?page=sheet' : '',
    chartsPageUrl: serviceUrl ? serviceUrl + '?page=charts' : '',
    reorderPageUrl: serviceUrl ? serviceUrl + '?page=reorder' : '',
    rangesPageUrl: serviceUrl ? serviceUrl + '?page=ranges' : '',
    comparisonPageUrl: serviceUrl ? serviceUrl + '?page=comparison' : '',
    equipmentPageUrl: serviceUrl ? serviceUrl + '?page=equipment' : '',
    hasSheet: Boolean(sheetUrl),
    uploadFormUrl: WATERGURU_UPLOAD_FORM_URL,
    testPageUrl: serviceUrl ? serviceUrl + '?page=test' : '',
  };
}

/**
 * Sets the passcode required to unlock and run functions on the Web App Test Page.
 * Run this once from the Apps Script editor.
 *
 * @param {string} passcode Passcode (minimum 4 characters).
 * @returns {{configured: boolean}} Confirmation object.
 */
function setTestPagePasscode(passcode) {
  const value = String(passcode || '').trim();
  if (value.length < 4) {
    throw new Error('Passcode must be at least 4 characters long.');
  }
  PropertiesService.getScriptProperties().setProperty(TEST_PAGE_PASSCODE_KEY, value);
  console.log('Test Page passcode updated in Script Properties.');
  return { configured: true };
}

function isTestPagePasscodeConfigured_() {
  const saved = String(
    PropertiesService.getScriptProperties().getProperty(TEST_PAGE_PASSCODE_KEY) || ''
  ).trim();
  return saved.length > 0;
}

function verifyTestPagePasscode_(passcode) {
  const saved = String(
    PropertiesService.getScriptProperties().getProperty(TEST_PAGE_PASSCODE_KEY) || ''
  ).trim();
  if (!saved) {
    throw new Error(
      'Test Page passcode is not configured yet. Run setTestPagePasscode("your-passcode") in the Apps Script editor first.'
    );
  }
  const candidate = String(passcode || '').trim();
  if (!candidate || candidate !== saved) {
    throw new Error('Unauthorized: incorrect Test Page passcode.');
  }
}

/**
 * Verifies the Test Page passcode from the Web App UI.
 *
 * @param {string} passcode Passcode entered by the user.
 * @returns {{authorized: boolean}} Authorization result.
 */
function verifyTestPageAccess(passcode) {
  verifyTestPagePasscode_(passcode);
  return { authorized: true };
}

/**
 * Executes an allowlisted ClearWater Dosing test or diagnostic function from
 * the Web App Test Page after verifying the Test Page passcode.
 *
 * @param {string} functionName Name of the allowlisted test function.
 * @param {string} passcode Passcode entered on the Test Page.
 * @returns {{functionName: string, completedAt: string, result: *}} Execution summary.
 */
function runWebAppTestFunction(functionName, passcode) {
  verifyTestPagePasscode_(passcode);

  const name = String(functionName || '').trim();
  const runner = ALLOWED_WEB_APP_TEST_FUNCTIONS[name];
  if (typeof runner !== 'function') {
    throw new Error('Test function "' + name + '" is not permitted from the Web App.');
  }

  console.log('Running Web App test function: ' + name);
  const result = runner();
  return {
    functionName: name,
    completedAt: Utilities.formatDate(
      new Date(),
      Session.getScriptTimeZone(),
      'MMM d, yyyy · h:mm:ss a z'
    ),
    result: result !== undefined ? result : { ok: true },
  };
}

function getHtmlReportById_(fileId) {
  try {
    const file = DriveApp.getFileById(fileId);
    if (
      file.isTrashed() ||
      file.getMimeType() !== MimeType.HTML ||
      !/^ClearWater_Dosing_/i.test(file.getName())
    ) {
      return null;
    }
    return file.getBlob().getDataAsString();
  } catch (err) {
    console.warn('Unable to load HTML report file ' + fileId + ': ' + err.message);
    return null;
  }
}

function getLatestHtmlReportFile_() {
  const props = PropertiesService.getScriptProperties();
  const savedId = props.getProperty(LATEST_HTML_REPORT_FILE_ID_KEY);
  if (savedId) {
    try {
      const savedFile = DriveApp.getFileById(savedId);
      if (
        !savedFile.isTrashed() &&
        savedFile.getMimeType() === MimeType.HTML &&
        /^ClearWater_Dosing_/i.test(savedFile.getName())
      ) {
        return savedFile;
      }
    } catch (err) {
      console.warn('Saved latest report file ' + savedId + ' unavailable: ' + err.message);
    }
  }

  const folder = getOrCreateWaterGuruFolder_();
  const files = folder.getFilesByType(MimeType.HTML);
  let latestFile = null;
  let latestMs = -1;

  while (files.hasNext()) {
    const file = files.next();
    if (file.isTrashed()) continue;
    if (!/^ClearWater_Dosing_/i.test(file.getName())) continue;
    const createdMs = (file.getDateCreated() || new Date(0)).getTime();
    if (createdMs > latestMs) {
      latestMs = createdMs;
      latestFile = file;
    }
  }

  if (!latestFile) return null;
  props.setProperty(LATEST_HTML_REPORT_FILE_ID_KEY, latestFile.getId());
  return latestFile;
}

function getLatestHtmlReportContent_() {
  const latestFile = getLatestHtmlReportFile_();
  return latestFile ? latestFile.getBlob().getDataAsString() : null;
}

/**
 * Saves the generated ClearWater Dosing HTML report into the ClearWater Dosing Pool Project
 * Drive folder, moves any older HTML reports into the "Old Reports" subfolder, updates the
 * latest HTML report pointer, and returns the Drive file ID and Safari-ready Web App URL.
 *
 * @param {Object} reading Parsed WaterGuru reading object.
 * @param {Object} plan Calculated dosing plan.
 * @returns {{fileId: string, driveUrl: string, webAppUrl: string|null}} Saved HTML report metadata.
 */
function saveDosingHtmlReportToDrive(reading, plan) {
  const folder = getOrCreateWaterGuruFolder_();
  const isSuspicious = Boolean(plan && plan.suspicion && plan.suspicion.isSuspicious);
  const fileName =
    'ClearWater_Dosing_' +
    toDayKey(reading.timestamp) +
    (isSuspicious ? '_SUSPICIOUS' : '') +
    '.html';
  const bodyHtml = buildEmailReportHtml_(reading, plan, null);
  const html =
    '<!DOCTYPE html><html><head><meta charset="utf-8"></head>' +
    '<body style="margin:0;padding:12px;background-color:#F1F5F9;">' +
    bodyHtml +
    '</body></html>';
  const htmlBlob = Utilities.newBlob(html, MimeType.HTML, fileName);
  const file = folder.createFile(htmlBlob);
  const fileId = file.getId();

  moveOlderReportsToArchive_(folder, fileId);

  PropertiesService.getScriptProperties().setProperty(
    LATEST_HTML_REPORT_FILE_ID_KEY,
    fileId
  );

  const serviceUrl = ScriptApp.getService().getUrl();
  const webAppUrl = serviceUrl || null;
  console.log(
    'Saved ClearWater Dosing HTML report to Drive (' +
      fileName +
      ')' +
      (webAppUrl ? ' | Safari Web App URL: ' + webAppUrl : '')
  );

  return {
    fileId: fileId,
    driveUrl: file.getUrl(),
    webAppUrl: webAppUrl,
  };
}

/**
 * Moves all older ClearWater_Dosing_*.html reports in parentFolder (except
 * currentFileId) into the "Old Reports" subfolder.
 *
 * @param {GoogleAppsScript.Drive.Folder} parentFolder Folder containing generated reports.
 * @param {string} currentFileId Drive file ID of the newly created report to keep in place.
 * @returns {number} Number of older reports moved.
 */
function moveOlderReportsToArchive_(parentFolder, currentFileId) {
  const files = parentFolder.getFilesByType(MimeType.HTML);
  const olderReports = [];

  while (files.hasNext()) {
    const existingFile = files.next();
    if (existingFile.isTrashed()) continue;
    if (existingFile.getId() === currentFileId) continue;
    if (!/^ClearWater_Dosing_/i.test(existingFile.getName())) continue;
    olderReports.push(existingFile);
  }

  if (olderReports.length === 0) return 0;

  const oldReportsFolder = getOrCreateSubfolder(parentFolder, OLD_REPORTS_FOLDER_NAME);
  for (let i = 0; i < olderReports.length; i++) {
    olderReports[i].moveTo(oldReportsFolder);
  }

  console.log(
    'Moved ' +
      olderReports.length +
      ' older report(s) to "' +
      OLD_REPORTS_FOLDER_NAME +
      '".'
  );
  return olderReports.length;
}

/**
 * Manual helper: logs the Safari-ready Web App URL for the latest HTML report.
 *
 * @returns {string|null} Deployed Web App URL, or null if not yet deployed as a Web App.
 */
function getLatestWebAppReportLink() {
  const serviceUrl = ScriptApp.getService().getUrl();
  if (!serviceUrl) {
    console.warn(
      'Web App is not deployed yet. Click Deploy > New deployment > Web app (Anyone access) first.'
    );
    return null;
  }
  const reportUrl = serviceUrl + '?page=report';
  console.log('Latest ClearWater Dosing Safari Web App URL: ' + reportUrl);
  return reportUrl;
}

/**
 * Dispatches the ClearWater Dosing Safari Web App link through the active SMS
 * provider configured in CONFIG.SMS_PROVIDER ("none", "textbelt", or "twilio").
 *
 * @param {Object} reading Parsed reading object.
 * @param {Object} plan Calculated dosing plan.
 * @param {string|null} webAppUrl Deployed Safari Web App URL.
 * @param {{isTest?: boolean}=} options Optional settings.
 * @returns {{sentCount: number, skippedReason?: string}} SMS send summary.
 */
function sendDosingLinkSms_(reading, plan, webAppUrl, options) {
  const provider = String(CONFIG.SMS_PROVIDER || 'none')
    .trim()
    .toLowerCase();
  if (provider === 'textbelt') {
    return sendDosingLinkViaTextbelt_(reading, plan, webAppUrl, options);
  }
  if (provider === 'twilio') {
    return sendDosingLinkViaTwilio_(reading, plan, webAppUrl, options);
  }
  console.log('Skipping SMS: CONFIG.SMS_PROVIDER is "' + provider + '".');
  return { sentCount: 0, skippedReason: 'sms_disabled' };
}

/**
 * Sends the ClearWater Dosing Web App link via Twilio SMS using Script Properties:
 * TWILIO_ACCOUNT_SID, TWILIO_AUTH_TOKEN, TWILIO_FROM_NUMBER, and TWILIO_TO_NUMBER
 * (or TWILIO_TEST_TO_NUMBER when CONFIG.TEST_MODE or options.isTest is true).
 *
 * @param {Object} reading Parsed reading object.
 * @param {Object} plan Calculated dosing plan.
 * @param {string|null} webAppUrl Deployed Safari Web App URL.
 * @param {{isTest?: boolean}=} options Optional settings.
 * @returns {{sentCount: number, skippedReason?: string}} SMS send summary.
 */
// ⚠️ Sends SMS messages via Twilio's external API using your billed account - verify recipient numbers and message content.
function sendDosingLinkViaTwilio_(reading, plan, webAppUrl, options) {
  if (!webAppUrl) {
    console.warn('Skipping Twilio SMS: Web App URL is not available yet.');
    return { sentCount: 0, skippedReason: 'missing_web_app_url' };
  }

  const props = PropertiesService.getScriptProperties();
  const accountSid = String(props.getProperty('TWILIO_ACCOUNT_SID') || '').trim();
  const authToken = String(props.getProperty('TWILIO_AUTH_TOKEN') || '').trim();
  const fromNumber = String(props.getProperty('TWILIO_FROM_NUMBER') || '').trim();
  const isTest = Boolean(CONFIG.TEST_MODE || (options && options.isTest));
  const rawTo = String(
    isTest
      ? props.getProperty('TWILIO_TEST_TO_NUMBER') || ''
      : props.getProperty('TWILIO_TO_NUMBER') || ''
  ).trim();

  if (isTest && !rawTo) {
    console.warn(
      'Skipping Twilio SMS in test mode: set TWILIO_TEST_TO_NUMBER in Script Properties.'
    );
    return { sentCount: 0, skippedReason: 'missing_twilio_test_number' };
  }

  if (!accountSid || !authToken || !fromNumber || !rawTo) {
    console.warn(
      'Skipping Twilio SMS: set TWILIO_ACCOUNT_SID, TWILIO_AUTH_TOKEN, TWILIO_FROM_NUMBER, and TWILIO_TO_NUMBER in Script Properties.'
    );
    return { sentCount: 0, skippedReason: 'missing_twilio_config' };
  }

  const toNumbers = rawTo
    .split(',')
    .map(function (num) {
      return num.trim();
    })
    .filter(Boolean);

  if (toNumbers.length === 0) {
    console.warn('Skipping Twilio SMS: no valid recipient phone numbers found.');
    return { sentCount: 0, skippedReason: 'no_recipients' };
  }

  const isSuspicious = Boolean(plan && plan.suspicion && plan.suspicion.isSuspicious);
  const count = plan && Array.isArray(plan.recommendations) ? plan.recommendations.length : 0;
  const statusText = isSuspicious
    ? 'SUSPICIOUS DATA — Verify before dosing'
    : plan && plan.isPhMissing
      ? 'pH Missing (Acid Blocked)'
      : count === 0
        ? 'Pool Balanced'
        : count + (count === 1 ? ' Dose Needed' : ' Doses Needed');

  const topRec =
    plan && Array.isArray(plan.recommendations) && plan.recommendations.length > 0
      ? plan.recommendations[0]
      : null;
  const topStepLine = topRec
    ? '\nStep 1 (' + topRec.parameter + '): ' + topRec.chemical + ' — ' + topRec.amount
    : '';

  const smsBody =
    'ClearWater Dosing (' +
    CONFIG.POOL_NAME +
    '): ' +
    statusText +
    topStepLine +
    '\nOpen report: ' +
    webAppUrl;

  let sentCount = 0;
  for (let i = 0; i < toNumbers.length; i++) {
    try {
      sendTwilioSms_(accountSid, authToken, fromNumber, toNumbers[i], smsBody);
      sentCount += 1;
    } catch (err) {
      console.error('Failed to send Twilio SMS to ' + toNumbers[i] + ': ' + err.message);
    }
  }

  console.log('Twilio SMS complete. Sent: ' + sentCount + ' of ' + toNumbers.length + '.');
  return { sentCount: sentCount };
}

/**
 * Posts a single SMS message to the Twilio REST API with retry/backoff for rate limits.
 *
 * @param {string} accountSid Twilio Account SID.
 * @param {string} authToken Twilio Auth Token.
 * @param {string} fromNumber Twilio sender phone number in E.164 format.
 * @param {string} toNumber Recipient phone number in E.164 format.
 * @param {string} body SMS message body.
 * @returns {Object} Parsed Twilio JSON response.
 */
function sendTwilioSms_(accountSid, authToken, fromNumber, toNumber, body) {
  const endpoint = '/Accounts/' + encodeURIComponent(accountSid) + '/Messages.json';
  const url = TWILIO_BASE_URL + endpoint;
  const options = {
    method: 'post',
    headers: {
      Authorization: 'Basic ' + Utilities.base64Encode(accountSid + ':' + authToken),
    },
    payload: {
      To: toNumber,
      From: fromNumber,
      Body: body,
    },
    muteHttpExceptions: true,
  };

  for (let attempt = 1; attempt <= 3; attempt++) {
    const response = UrlFetchApp.fetch(url, options);
    const code = response.getResponseCode();

    if (code >= 200 && code < 300) {
      return JSON.parse(response.getContentText());
    }
    if (code === 429) {
      const retryAfter = Number(response.getHeaders()['Retry-After']) || attempt * 2;
      console.warn('Twilio rate limited (429). Retrying in ' + retryAfter + 's...');
      Utilities.sleep(retryAfter * 1000);
      continue;
    }
    if (code >= 400 && code < 500) {
      throw new Error('Twilio API error ' + code + ': ' + response.getContentText());
    }

    console.warn('Twilio attempt ' + attempt + ' failed with status ' + code + '. Retrying...');
    Utilities.sleep(Math.pow(2, attempt) * 1000);
  }

  throw new Error('Twilio SMS failed after 3 attempts.');
}

/**
 * Manual test helper: sends the latest ClearWater Dosing Safari Web App link
 * via Twilio SMS using TWILIO_TEST_TO_NUMBER (or TWILIO_TO_NUMBER).
 *
 * @returns {{sentCount: number, skippedReason?: string}} SMS send summary.
 */
function testTwilioSms() {

  const webAppUrl = getLatestWebAppReportLink();
  if (!webAppUrl) {
    throw new Error('Deploy the project as a Web App first so a report URL exists.');
  }
  return sendDosingLinkViaTwilio_(
    { timestamp: new Date() },
    { recommendations: [], isPhMissing: false, suspicion: { isSuspicious: false } },
    webAppUrl,
    { isTest: true }
  );
}

/**
 * Manual helper: checks which Twilio Script Properties are present vs. missing
 * or empty without printing any secret values.
 *
 * @returns {{missing: string[], present: string[]}} Key status summary.
 */
function checkTwilioProperties() {
  const keys = [
    'TWILIO_ACCOUNT_SID',
    'TWILIO_AUTH_TOKEN',
    'TWILIO_FROM_NUMBER',
    'TWILIO_TO_NUMBER',
    'TWILIO_TEST_TO_NUMBER',
  ];
  const props = PropertiesService.getScriptProperties();
  const missing = [];
  const present = [];

  for (let i = 0; i < keys.length; i++) {
    const key = keys[i];
    const val = String(props.getProperty(key) || '').trim();
    if (!val) {
      missing.push(key);
    } else {
      present.push(key);
    }
  }

  if (missing.length > 0) {
    console.warn('Missing or empty Twilio Script Properties: ' + missing.join(', '));
  } else {
    console.log('All Twilio Script Properties are set.');
  }

  if (present.length > 0) {
    console.log('Configured Twilio Script Properties: ' + present.join(', '));
  }

  return { missing: missing, present: present };
}

/**
 * Optional manual test: sends a sample [SUSPICIOUS DATA] HTML report to
 * CONFIG.TEST_RECIPIENT_EMAIL without modifying saved state properties.
 */
function testSuspiciousReadingEmail() {
  const props = PropertiesService.getScriptProperties();
  const reading = {
    id: 'test-suspicious-' + Date.now(),
    timestamp: new Date(),
    subject: 'Test Suspicious WaterGuru Reading',
    freeChlorine: 15.2,
    ph: 8.9,
    totalAlkalinity: 85,
    calciumHardness: 270,
    cyanuricAcid: 40,
    waterTempF: 78,
    boratesPpm: null,
    cassetteDaysLeft: 25,
    lowFlowDetected: true,
  };

  const cyaGuard = updateCyaGuardState(props, reading, false);
  const seasonState = updateSeasonState(props, reading, false);
  const suspicion = evaluateReadingSuspicion(props, reading, false);
  const plan = generateDosingPlan(reading, cyaGuard, seasonState, suspicion);
  const htmlReport = saveDosingHtmlReportToDrive(reading, plan);
  const recipientEmail = CONFIG.TEST_RECIPIENT_EMAIL || CONFIG.RECIPIENT_EMAIL;

  if (!hasSufficientEmailQuota(recipientEmail, 'testSuspiciousReadingEmail')) {
    return { sentCount: 0, reasons: suspicion.reasons, quotaExceeded: true };
  }

  sendClearWaterDosingEmail_(recipientEmail, reading, plan, htmlReport.webAppUrl);
  sendDosingLinkSms_(reading, plan, htmlReport.webAppUrl, { isTest: true });

  console.log('Sent test suspicious ClearWater Dosing report to ' + recipientEmail);
  return { sentCount: 1, reasons: suspicion.reasons };
}

/**
 * Optional manual reset: clears the saved last valid WaterGuru reading
 * baseline so the next real reading starts fresh after testing.
 *
 * @returns {{cleared: boolean}} Whether a saved baseline existed and was removed.
 */
function resetLastValidReading() {
  const props = PropertiesService.getScriptProperties();
  const hadValue = Boolean(props.getProperty(LAST_VALID_READING_KEY));
  props.deleteProperty(LAST_VALID_READING_KEY);
  console.log(
    hadValue
      ? 'Cleared ' + LAST_VALID_READING_KEY + ' from Script Properties.'
      : LAST_VALID_READING_KEY + ' was already empty.'
  );
  return { cleared: hadValue };
}

function toDayKey(dateObj) {
  const y = dateObj.getFullYear();
  const m = String(dateObj.getMonth() + 1).padStart(2, '0');
  const d = String(dateObj.getDate()).padStart(2, '0');
  return y + '-' + m + '-' + d;
}

function calendarDayDiff(dayA, dayB) {
  const a = dayA.split('-').map(Number);
  const b = dayB.split('-').map(Number);
  return Math.round((Date.UTC(b[0], b[1] - 1, b[2]) - Date.UTC(a[0], a[1] - 1, a[2])) / 86400000);
}

function updateCyaGuardState(props, reading, persist) {
  let state = {
    isPaused: false,
    warmDaysAboveThreshold: 0,
    lastWarmDayKey: null,
    lastColdTempF: null,
    lastColdDayKey: null,
  };
  try {
    const raw = props.getProperty(CYA_GUARD_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (parsed && typeof parsed === 'object') {
        state = Object.assign(state, parsed);
      }
    }
  } catch (e) {
    // Use default state
  }

  const temp = reading.waterTempF;
  const dayKey = toDayKey(reading.timestamp);
  const isCurrentlyCold = temp !== null && temp < COLD_TRIGGER_F;

  if (temp !== null) {
    if (temp < COLD_TRIGGER_F) {
      state.isPaused = true;
      state.warmDaysAboveThreshold = 0;
      state.lastWarmDayKey = null;
      state.lastColdTempF = temp;
      state.lastColdDayKey = dayKey;
    } else if (state.isPaused) {
      if (temp > WARM_RESUME_F) {
        if (state.lastWarmDayKey === dayKey) {
          // Same calendar day already counted
        } else if (state.lastWarmDayKey && calendarDayDiff(state.lastWarmDayKey, dayKey) === 1) {
          state.warmDaysAboveThreshold += 1;
          state.lastWarmDayKey = dayKey;
        } else {
          state.warmDaysAboveThreshold = 1;
          state.lastWarmDayKey = dayKey;
        }
        if (state.warmDaysAboveThreshold >= WARM_RESUME_DAYS) {
          state.isPaused = false;
        }
      } else {
        state.warmDaysAboveThreshold = 0;
        state.lastWarmDayKey = null;
      }
    }
  }

  if (persist) {
    props.setProperty(CYA_GUARD_KEY, JSON.stringify(state));
  }

  const suppressedCyaDose =
    state.isPaused && reading.cyanuricAcid !== null && reading.cyanuricAcid < CONFIG.TARGETS.cyaMin;

  return {
    isPaused: state.isPaused,
    isCurrentlyCold: isCurrentlyCold,
    warmDaysAboveThreshold: state.warmDaysAboveThreshold,
    requiredWarmDays: WARM_RESUME_DAYS,
    lastColdTempF: state.lastColdTempF,
    suppressedCyaDose: suppressedCyaDose,
  };
}

function updateSeasonState(props, reading, persist) {
  let state = {
    isSummer: null,
    streakCount: 0,
    streakTargetSummer: null,
    lastStreakDayKey: null,
  };
  try {
    const raw = props.getProperty(SEASON_STATE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (parsed && typeof parsed === 'object') {
        state = Object.assign(state, parsed);
      }
    }
  } catch (e) {
    // Use default state
  }

  if (state.isSummer === null) {
    state.isSummer = isSummerSeason(reading);
  }

  const temp = reading.waterTempF;
  const dayKey = toDayKey(reading.timestamp);

  if (temp !== null) {
    const tempIsSummer = temp >= SEASON_SUMMER_MIN_TEMP_F;
    if (tempIsSummer !== state.isSummer) {
      if (state.streakTargetSummer !== tempIsSummer) {
        state.streakTargetSummer = tempIsSummer;
        state.streakCount = 1;
        state.lastStreakDayKey = dayKey;
      } else if (state.lastStreakDayKey === dayKey) {
        // Same calendar day already counted
      } else if (state.lastStreakDayKey && calendarDayDiff(state.lastStreakDayKey, dayKey) === 1) {
        state.streakCount += 1;
        state.lastStreakDayKey = dayKey;
      } else {
        state.streakCount = 1;
        state.lastStreakDayKey = dayKey;
      }

      if (state.streakCount >= SEASON_SWITCH_DAYS) {
        state.isSummer = tempIsSummer;
        state.streakCount = 0;
        state.streakTargetSummer = null;
        state.lastStreakDayKey = null;
      }
    } else {
      state.streakCount = 0;
      state.streakTargetSummer = null;
      state.lastStreakDayKey = null;
    }
  }

  if (persist) {
    props.setProperty(SEASON_STATE_KEY, JSON.stringify(state));
  }

  return {
    isSummer: state.isSummer,
    streakCount: state.streakCount,
    streakTargetSummer: state.streakTargetSummer,
    requiredDays: SEASON_SWITCH_DAYS,
  };
}


function evaluateReadingSuspicion(props, reading, persist) {
  if (!reading || typeof reading !== 'object') {
    throw new Error(
      'evaluateReadingSuspicion() is an internal helper and requires a reading object. Run testWaterGuruCloud() or pollWaterGuruCloud() instead.'
    );
  }

  const reasons = [];

  if (reading.lowFlowDetected) {
    reasons.push('Low or insufficient flow warning detected in the WaterGuru reading.');
  }

  if (reading.ph === null) {
    reasons.push('pH was not reported.');
  } else if (reading.ph < 6.6 || reading.ph > 8.4) {
    reasons.push('pH (' + reading.ph + ') is outside plausible pool range (6.6–8.4).');
  }

  if (reading.freeChlorine === null) {
    reasons.push('Free Chlorine was not reported.');
  } else if (reading.freeChlorine > 12) {
    reasons.push('Free Chlorine (' + reading.freeChlorine + ' ppm) is unusually high (>12 ppm).');
  }

  if (
    reading.totalAlkalinity !== null &&
    (reading.totalAlkalinity < 20 || reading.totalAlkalinity > 220)
  ) {
    reasons.push(
      'Total Alkalinity (' + reading.totalAlkalinity + ' ppm) is outside plausible range (20–220 ppm).'
    );
  }

  if (
    reading.calciumHardness !== null &&
    (reading.calciumHardness < 50 || reading.calciumHardness > 800)
  ) {
    reasons.push(
      'Calcium Hardness (' + reading.calciumHardness + ' ppm) is outside plausible range (50–800 ppm).'
    );
  }

  if (reading.cyanuricAcid !== null && reading.cyanuricAcid > 150) {
    reasons.push('Cyanuric Acid (' + reading.cyanuricAcid + ' ppm) is unusually high (>150 ppm).');
  }

  if (reading.waterTempF !== null && (reading.waterTempF < 38 || reading.waterTempF > 104)) {
    reasons.push('Water Temperature (' + reading.waterTempF + '°F) is outside plausible range (38–104°F).');
  }

  let prev = null;
  try {
    const raw = props.getProperty(LAST_VALID_READING_KEY);
    if (raw) prev = JSON.parse(raw);
  } catch (e) {
    prev = null;
  }

  if (prev && prev.timestampMs && reading.id !== prev.id) {
    const daysBetween = (reading.timestamp.getTime() - prev.timestampMs) / 86400000;
    if (daysBetween >= 0 && daysBetween <= 7) {
      if (
        reading.freeChlorine !== null &&
        prev.freeChlorine !== null &&
        Math.abs(reading.freeChlorine - prev.freeChlorine) >= 5
      ) {
        reasons.push(
          'Free Chlorine jumped sharply (' + prev.freeChlorine + ' -> ' + reading.freeChlorine + ' ppm).'
        );
      }
      if (reading.ph !== null && prev.ph !== null && Math.abs(reading.ph - prev.ph) >= 0.7) {
        reasons.push('pH jumped sharply (' + prev.ph + ' -> ' + reading.ph + ').');
      }
      if (
        reading.totalAlkalinity !== null &&
        prev.totalAlkalinity !== null &&
        Math.abs(reading.totalAlkalinity - prev.totalAlkalinity) >= 50
      ) {
        reasons.push(
          'Total Alkalinity jumped sharply (' +
            prev.totalAlkalinity +
            ' -> ' +
            reading.totalAlkalinity +
            ' ppm).'
        );
      }
      const isColdWater =
        (reading.waterTempF !== null && reading.waterTempF < COLD_TRIGGER_F) ||
        (prev.waterTempF !== null && prev.waterTempF < COLD_TRIGGER_F);
      const maxChDelta = isColdWater ? 130 : 100;
      const maxCyaDelta = isColdWater ? 45 : 35;

      if (
        reading.calciumHardness !== null &&
        prev.calciumHardness !== null &&
        Math.abs(reading.calciumHardness - prev.calciumHardness) >= maxChDelta
      ) {
        reasons.push(
          'Calcium Hardness jumped sharply (' +
            prev.calciumHardness +
            ' -> ' +
            reading.calciumHardness +
            ' ppm).'
        );
      }
      if (
        reading.cyanuricAcid !== null &&
        prev.cyanuricAcid !== null &&
        Math.abs(reading.cyanuricAcid - prev.cyanuricAcid) >= maxCyaDelta
      ) {
        reasons.push(
          'Cyanuric Acid jumped sharply (' +
            prev.cyanuricAcid +
            ' -> ' +
            reading.cyanuricAcid +
            ' ppm).'
        );
      }
      if (
        reading.waterTempF !== null &&
        prev.waterTempF !== null &&
        Math.abs(reading.waterTempF - prev.waterTempF) >= 12
      ) {
        reasons.push(
          'Water Temperature jumped sharply (' + prev.waterTempF + '°F -> ' + reading.waterTempF + '°F).'
        );
      }
    }
  }

  const isSuspicious = reasons.length > 0;

  if (persist && !isSuspicious) {
    props.setProperty(
      LAST_VALID_READING_KEY,
      JSON.stringify({
        id: reading.id,
        timestampMs: reading.timestamp.getTime(),
        freeChlorine: reading.freeChlorine,
        ph: reading.ph,
        totalAlkalinity: reading.totalAlkalinity,
        calciumHardness: reading.calciumHardness,
        cyanuricAcid: reading.cyanuricAcid,
        waterTempF: reading.waterTempF,
      })
    );
  }

  return {
    isSuspicious: isSuspicious,
    reasons: reasons,
  };
}


// ---------- WaterGuru Text Parser (Shared by OCR & Historical Backfill) ----------

function htmlToStructuredText(html) {
  if (!html) return '';
  return html
    .replace(/<!--[\s\S]*?-->/g, ' ')
    .replace(/<style[\s\S]*?<\/style>/gi, ' ')
    .replace(/<script[\s\S]*?<\/script>/gi, ' ')
    .replace(/<head[\s\S]*?<\/head>/gi, ' ')
    .replace(
      /(\d)<\/(?:span|b|strong|small|sup|sub|font|em|i)>(?:<(?:span|b|strong|small|sup|sub|font|em|i)[^>]*>)?(\.\d{1,2})/gi,
      '$1$2'
    )
    .replace(
      /(\d\.)<\/(?:span|b|strong|small|sup|sub|font|em|i)>(?:<(?:span|b|strong|small|sup|sub|font|em|i)[^>]*>)?(\d{1,2})/gi,
      '$1$2'
    )
    .replace(/<(br|\/p|\/div|\/tr|\/li|\/h[1-6]|\/section|\/article)[^>]*>/gi, '\n')
    .replace(/<(td|th)[^>]*>/gi, '  ')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&nbsp;|&#160;|&#x00a0;|\u00a0/gi, ' ')
    .replace(/&#8203;|&#x200b;|[\u200b-\u200d\ufeff]/gi, '')
    .replace(/&deg;|&#176;|&#x00b0;/gi, '°')
    .replace(/&ndash;|&#8211;|&#x2013;/gi, '–')
    .replace(/&mdash;|&#8212;|&#x2014;/gi, '—')
    .replace(/&bull;|&#8226;|&#x2022;/gi, '•')
    .replace(/&amp;/gi, '&')
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/&quot;/gi, '"')
    .replace(/&#39;|&apos;/gi, "'")
    .replace(/\r\n/g, '\n')
    .replace(/[ \t]*\n[ \t]*/g, '\n')
    .replace(/\n{2,}/g, '\n')
    .replace(/[ \t]{2,}/g, '  ')
    .trim();
}

const WG_STATUS =
  '(?:ok|good|ideal|optimal|normal|balanced|in[ \\t]+range|within[ \\t]+range|out[ \\t]+of[ \\t]+range|(?:below|above)[ \\t]+(?:target|range|ideal)|(?:slightly|very|too)[ \\t]+(?:high|low|cold|cool|warm|hot)|high|low|cold|cool|warm|hot|chilly|attention|warning|alert|action[ \\t]+(?:required|needed)|current|measured|reading|today|latest|level|value)';

const WG_INLINE_RANGE =
  '(?:(?:ideal|target|recommended|normal|optimal|range)[ \\t]*:?[ \\t]*)?\\d{1,4}(?:\\.\\d{1,2})?[ \\t]*(?:-|–|—|\\bto\\b)[ \\t]*\\d{1,4}(?:\\.\\d{1,2})?(?:[ \\t]*(?:ppm|mg\\/l|°[ \\t]*[fc]?|\\bph\\b))?';

const WG_INTERVENING =
  '(?:[ \\t]*(?:' +
  WG_STATUS +
  '(?:[ \\t]*\\([^)\\n]{1,40}\\))?|(?:ideal|target|recommended|normal|optimal|range)[^\\n]{0,40}|' +
  WG_INLINE_RANGE +
  '|\\([^)\\n]{1,40}\\)|[✓✔⚠●○▪▸•·\\-–—]+)[ \\t]*\\n){0,3}';

const WG_INLINE_SKIP =
  '(?:(?:[ \\t]*(?:[:=|\\-–—•·✓✔⚠●○▸→]|\\bis(?:[ \\t]+(?:listed[ \\t]+as|currently|at|measured[ \\t]+at))?\\b|\\b' +
  WG_STATUS +
  '\\b|\\([^)\\n]{1,40}\\)|' +
  WG_INLINE_RANGE +
  ')[ \\t]*){1,6}|[ \\t]{1,16})';

function extractHtmlAttrText(html) {
  if (!html) return '';
  const values = [];
  const attrRegex = /\b(?:alt|title|aria-label)\s*=\s*(?:"([^"]{1,160})"|'([^']{1,160})')/gi;
  let m;
  while ((m = attrRegex.exec(html)) !== null) {
    const val = (m[1] || m[2] || '').trim();
    if (val) values.push(val);
  }
  return values.join('\n');
}

function parseBounded(raw, min, max) {
  if (!raw) return null;
  const val = parseFloat(String(raw).replace(/,/g, '').trim());
  if (!isFinite(val) || val < min || val > max) return null;
  return Math.round(val * 100) / 100;
}

function isRangeBoundary(text, start, end) {
  const after = text.slice(end);
  if (/^[ \t]*(?:-|–|—|\bto\b)[ \t]*\d/i.test(after)) return true;
  const before = text.slice(Math.max(0, start - 16), start);
  if (/\d[ \t]*(?:-|–|—|\bto\b)[ \t]*$/i.test(before)) return true;
  return false;
}

function hasMinAvgMax(text) {
  return /\bmin(?:imum)?\b[ \t|•·\/-]{1,20}\bavg(?:erage)?\b[ \t|•·\/-]{1,20}\bmax(?:imum)?\b/i.test(
    text
  );
}

function matchMinAvgMaxRow(text, labelPattern, numPattern, unitPattern, min, max) {
  if (!hasMinAvgMax(text)) return null;
  const rx = new RegExp(
    labelPattern +
      WG_INLINE_SKIP +
      '(?:' +
      numPattern +
      ')' +
      unitPattern +
      '[ \\t|]{1,16}(' +
      numPattern +
      ')' +
      unitPattern +
      '[ \\t|]{1,16}(?:' +
      numPattern +
      ')' +
      unitPattern,
    'gi'
  );
  let m;
  while ((m = rx.exec(text)) !== null) {
    const val = parseBounded(m[1], min, max);
    if (val !== null) return val;
  }
  return null;
}

function matchMetric(text, patterns, min, max) {
  for (let i = 0; i < patterns.length; i++) {
    const base = patterns[i];
    const flags = base.flags.indexOf('g') === -1 ? base.flags + 'g' : base.flags;
    const rx = new RegExp(base.source, flags);
    let m;
    while ((m = rx.exec(text)) !== null) {
      const raw = m[1];
      if (!raw) continue;
      const offset = m[0].lastIndexOf(raw);
      if (offset >= 0) {
        const start = m.index + offset;
        const end = start + raw.length;
        if (isRangeBoundary(text, start, end)) continue;
      }
      const val = parseBounded(raw, min, max);
      if (val !== null) return val;
    }
  }
  return null;
}

function parsePhValue(text) {
  const phLabel =
    '(?:(?:water|pool)[ \\t]+)?\\bph\\b(?:[ \\t]+(?:balance|level|value|reading)|[ \\t]*\\n[ \\t]*balance\\b)?';
  const phNum =
    '(?<![\\d.])([5-9](?:\\.\\d{1,2})?)(?![\\d.]|[ \\t]*[:%]|[ \\t]*(?:am|pm|ppm|mg\\/l|°|f\\b|c\\b|days?|hrs?|hours?|mins?|minutes?|gal|gallons?|oz|fl[ \\t]*oz|lbs?|pounds?)\\b)';

  const avgPh = matchMinAvgMaxRow(text, phLabel, '[5-9](?:\\.\\d{1,2})?', '(?:[ \\t]*\\bph\\b)?', 5.5, 9.5);
  if (avgPh !== null) return avgPh;

  return matchMetric(
    text,
    [
      new RegExp(phLabel + WG_INLINE_SKIP + phNum + '(?:[ \\t]*\\bph\\b)?', 'i'),
      new RegExp(phNum + '(?:[ \\t]*\\bph\\b)?' + WG_INLINE_SKIP + phLabel, 'i'),
      new RegExp(
        phLabel +
          '(?:[ \\t]*\\([^)\\n]{1,36}\\))?(?:[ \\t]*(?:[:=|\\-–—•·✓✔⚠●○▸→]|\\b' +
          WG_STATUS +
          '\\b))*[ \\t]*\\n' +
          WG_INTERVENING +
          '[ \\t]*(?:(?:\\b' +
          WG_STATUS +
          '\\b|[:=|\\-–—•·✓✔⚠●○▸→])[ \\t]*)*' +
          phNum +
          '(?:[ \\t]*\\bph\\b)?',
        'i'
      ),
      new RegExp(
        '^[ \\t]*' +
          phNum +
          '(?:[ \\t]*\\bph\\b)?(?:[ \\t]*(?:\\b' +
          WG_STATUS +
          '\\b|\\([^)\\n]{1,28}\\)))?[ \\t]*\\n' +
          WG_INTERVENING +
          '[ \\t]*' +
          phLabel,
        'im'
      ),
    ],
    5.5,
    9.5
  );
}

function parseWaterTempF(text) {
  const avgTemp = matchMinAvgMaxRow(
    text,
    '(?:water\\s*temp(?:erature)?|pool\\s*temp(?:erature)?|temp(?:erature)?)',
    '\\d{2,3}(?:\\.\\d)?',
    '[ \\t]*°?[ \\t]*f?\\b',
    32,
    115
  );
  if (avgTemp !== null) return avgTemp;

  const fVal = matchMetric(
    text,
    [
      new RegExp(
        '(?:water\\s*temp(?:erature)?|pool\\s*temp(?:erature)?|temp(?:erature)?)' +
          WG_INLINE_SKIP +
          '(\\d{2,3}(?:\\.\\d)?)[ \\t]*°?[ \\t]*f\\b',
        'i'
      ),
      new RegExp(
        '(\\d{2,3}(?:\\.\\d)?)[ \\t]*°[ \\t]*f\\b' +
          WG_INLINE_SKIP +
          '(?:water\\s*temp(?:erature)?|pool\\s*temp(?:erature)?|temp(?:erature)?)',
        'i'
      ),
      new RegExp(
        '(?:water\\s*temp(?:erature)?|pool\\s*temp(?:erature)?)' +
          WG_INLINE_SKIP +
          '(\\d{2,3}(?:\\.\\d)?)[ \\t]*°?(?=[ \\t]*$|[ \\t]*\\n)',
        'im'
      ),
      new RegExp(
        '(?:water\\s*temp(?:erature)?|pool\\s*temp(?:erature)?|temp(?:erature)?)[ \\t]*\\n' +
          WG_INTERVENING +
          '[ \\t]*(\\d{2,3}(?:\\.\\d)?)[ \\t]*°?[ \\t]*f\\b',
        'i'
      ),
    ],
    32,
    115
  );
  if (fVal !== null) return fVal;

  const cVal = matchMetric(
    text,
    [
      new RegExp(
        '(?:water\\s*temp(?:erature)?|pool\\s*temp(?:erature)?|temp(?:erature)?)' +
          WG_INLINE_SKIP +
          '(\\d{1,2}(?:\\.\\d)?)[ \\t]*°?[ \\t]*c\\b',
        'i'
      ),
    ],
    1,
    46
  );
  return cVal !== null ? Math.round(((cVal * 9) / 5 + 32) * 10) / 10 : null;
}

function parseWaterGuruMessage(input) {
  const textPart = (input.textBody || '').trim();
  const htmlPart = input.htmlBody ? htmlToStructuredText(input.htmlBody) : '';
  const cleanText = [textPart, htmlPart].filter(Boolean).join('\n\n').trim();
  if (!cleanText) return null;

  const freeChlorine =
    matchMinAvgMaxRow(
      cleanText,
      '(?:free\\s*chlorine|free\\s*cl|fcl|\\bfc\\b)',
      '\\d{1,2}(?:\\.\\d{1,2})?',
      '(?:[ \\t]*(?:ppm|mg\\/l))?',
      0,
      30
    ) ??
    matchMetric(
      cleanText,
      [
        new RegExp(
          '(?:free\\s*chlorine|free\\s*cl|fcl|\\bfc\\b)' +
            WG_INLINE_SKIP +
            '(\\d{1,2}(?:\\.\\d{1,2})?)[ \\t]*(?:ppm|mg\\/l)?',
          'i'
        ),
        new RegExp(
          '(\\d{1,2}(?:\\.\\d{1,2})?)[ \\t]*(?:ppm|mg\\/l)' +
            WG_INLINE_SKIP +
            '(?:free\\s*chlorine|free\\s*cl|\\bfc\\b)',
          'i'
        ),
        new RegExp(
          '(?:free\\s*chlorine|free\\s*cl)(?:[ \\t]*\\([^)\\n]{1,30}\\))?[ \\t]*\\n' +
            WG_INTERVENING +
            '[ \\t]*(\\d{1,2}(?:\\.\\d{1,2})?)[ \\t]*(?:ppm|mg\\/l)',
          'i'
        ),
        new RegExp(
          '(\\d{1,2}(?:\\.\\d{1,2})?)[ \\t]*(?:ppm|mg\\/l)[ \\t]*\\n' +
            WG_INTERVENING +
            '[ \\t]*(?:free\\s*chlorine|free\\s*cl)\\b',
          'i'
        ),
        new RegExp(
          '(?:free\\s*chlorine|free\\s*cl)(?:[ \\t]*\\([^)\\n]{1,30}\\))?[ \\t]*\\n' +
            WG_INTERVENING +
            '[ \\t]*(\\d{1,2}(?:\\.\\d{1,2})?)[ \\t]*(?=$|\\n)',
          'im'
        ),
      ],
      0,
      30
    );

  const ph =
    parsePhValue(cleanText) ?? (input.htmlBody ? parsePhValue(extractHtmlAttrText(input.htmlBody)) : null);

  const totalAlkalinity =
    matchMinAvgMaxRow(
      cleanText,
      '(?:total\\s*alkalinity|alkalinity(?:\\s*balance)?|\\bta\\b)',
      '\\d{1,3}(?:\\.\\d)?',
      '(?:[ \\t]*(?:ppm|mg\\/l))?',
      0,
      400
    ) ??
    matchMetric(
      cleanText,
      [
        new RegExp(
          '(?:total\\s*alkalinity|alkalinity(?:\\s*balance)?|\\bta\\b)' +
            WG_INLINE_SKIP +
            '(\\d{1,3}(?:\\.\\d)?)[ \\t]*(?:ppm|mg\\/l)?',
          'i'
        ),
        new RegExp(
          '(\\d{2,3}(?:\\.\\d)?)[ \\t]*(?:ppm|mg\\/l)' +
            WG_INLINE_SKIP +
            '(?:total\\s*alkalinity|alkalinity|\\bta\\b)',
          'i'
        ),
        new RegExp(
          '(?:total\\s*alkalinity|alkalinity(?:\\s*balance)?)(?:[ \\t]*\\([^)\\n]{1,30}\\))?[ \\t]*\\n' +
            WG_INTERVENING +
            '[ \\t]*(\\d{2,3}(?:\\.\\d)?)[ \\t]*(?:ppm|mg\\/l)',
          'i'
        ),
        new RegExp(
          '(?:total\\s*alkalinity|alkalinity(?:\\s*balance)?)(?:[ \\t]*\\([^)\\n]{1,30}\\))?[ \\t]*\\n' +
            WG_INTERVENING +
            '[ \\t]*(\\d{2,3}(?:\\.\\d)?)[ \\t]*(?=$|\\n)',
          'im'
        ),
      ],
      0,
      400
    );

  const calciumHardness =
    matchMinAvgMaxRow(
      cleanText,
      '(?:calcium\\s*hardness|water\\s*hardness|total\\s*hardness|hardness|\\bch\\b)',
      '\\d{1,4}(?:\\.\\d)?',
      '(?:[ \\t]*(?:ppm|mg\\/l))?',
      0,
      1200
    ) ??
    matchMetric(
      cleanText,
      [
        new RegExp(
          '(?:calcium\\s*hardness|water\\s*hardness|total\\s*hardness|hardness|\\bch\\b)' +
            WG_INLINE_SKIP +
            '(\\d{1,4}(?:\\.\\d)?)[ \\t]*(?:ppm|mg\\/l)?',
          'i'
        ),
        new RegExp(
          '(\\d{2,4}(?:\\.\\d)?)[ \\t]*(?:ppm|mg\\/l)' +
            WG_INLINE_SKIP +
            '(?:calcium\\s*hardness|water\\s*hardness|hardness|\\bch\\b)',
          'i'
        ),
        new RegExp(
          '(?:calcium\\s*hardness|water\\s*hardness|hardness)(?:[ \\t]*\\([^)\\n]{1,30}\\))?[ \\t]*\\n' +
            WG_INTERVENING +
            '[ \\t]*(\\d{2,4}(?:\\.\\d)?)[ \\t]*(?:ppm|mg\\/l)',
          'i'
        ),
        new RegExp(
          '(?:calcium\\s*hardness|water\\s*hardness|hardness)(?:[ \\t]*\\([^)\\n]{1,30}\\))?[ \\t]*\\n' +
            WG_INTERVENING +
            '[ \\t]*(\\d{2,4}(?:\\.\\d)?)[ \\t]*(?=$|\\n)',
          'im'
        ),
      ],
      0,
      1200
    );

  const cyanuricAcid =
    matchMinAvgMaxRow(
      cleanText,
      '(?:cyanuric\\s*acid|stabilizer|conditioner|\\bcya\\b)',
      '\\d{1,3}(?:\\.\\d)?',
      '(?:[ \\t]*(?:ppm|mg\\/l))?',
      0,
      300
    ) ??
    matchMetric(
      cleanText,
      [
        new RegExp(
          '(?:cyanuric\\s*acid|stabilizer|conditioner|\\bcya\\b)' +
            WG_INLINE_SKIP +
            '(\\d{1,3}(?:\\.\\d)?)[ \\t]*(?:ppm|mg\\/l)?',
          'i'
        ),
        new RegExp(
          '(\\d{1,3}(?:\\.\\d)?)[ \\t]*(?:ppm|mg\\/l)' +
            WG_INLINE_SKIP +
            '(?:cyanuric\\s*acid|stabilizer|\\bcya\\b)',
          'i'
        ),
        new RegExp(
          '(?:cyanuric\\s*acid|stabilizer|\\bcya\\b)(?:[ \\t]*\\([^)\\n]{1,30}\\))?[ \\t]*\\n' +
            WG_INTERVENING +
            '[ \\t]*(\\d{1,3}(?:\\.\\d)?)[ \\t]*(?:ppm|mg\\/l)',
          'i'
        ),
        new RegExp(
          '(?:cyanuric\\s*acid|stabilizer|\\bcya\\b)(?:[ \\t]*\\([^)\\n]{1,30}\\))?[ \\t]*\\n' +
            WG_INTERVENING +
            '[ \\t]*(\\d{1,3}(?:\\.\\d)?)[ \\t]*(?=$|\\n)',
          'im'
        ),
      ],
      0,
      300
    );

  const waterTempF = parseWaterTempF(cleanText);
  const boratesPpm = matchMetric(
    cleanText,
    [/(?:borates?|boron|boric\s*acid)[ \t]*(?:\(ppm\))?[ \t]*(?:is|:|-|\|)?[ \t]{1,12}(\d{1,3}(?:\.\d)?)[ \t]*(?:ppm|mg\/l)?/i],
    0,
    120
  );
  const cassetteDaysLeft = matchMetric(
    cleanText,
    [
      /(?:cassette|cartridge|pads?)[ \t]*(?:life|remaining|left)?[ \t]*(?:is|:|-|\|)?[ \t]{1,12}(\d{1,3})[ \t]*(?:days?|tests?)/i,
      /(\d{1,3})[ \t]*(?:days?|tests?)[ \t]*(?:remaining|left)[ \t]*(?:on|in)?[ \t]*(?:cassette|cartridge)/i,
    ],
    0,
    180
  );

  const lowFlowDetected =
    /\b(?:low|no|insufficient|poor|weak)\s+flow\b|\bflow\s*(?:error|warning|alert|issue|too\s*low)\b/i.test(
      cleanText
    );

  const isNotification = /\bwaterguru\s+notification\b/i.test(
    (input.subject || '') + '\n' + cleanText
  );
  const minCoreCount = isNotification ? 1 : 2;

  const coreCount = [
    freeChlorine,
    ph,
    totalAlkalinity,
    calciumHardness,
    cyanuricAcid,
    waterTempF,
  ].filter(function (v) {
    return v !== null;
  }).length;

  if (coreCount < minCoreCount) return null;

  return {
    id: input.id,
    timestamp: input.date instanceof Date ? input.date : new Date(),
    subject: input.subject || '',
    source: 'WaterGuru Email',
    freeChlorine: freeChlorine,
    ph: ph,
    totalAlkalinity: totalAlkalinity,
    calciumHardness: calciumHardness,
    cyanuricAcid: cyanuricAcid,
    waterTempF: waterTempF,
    boratesPpm: boratesPpm,
    cassetteDaysLeft: cassetteDaysLeft,
    lowFlowDetected: lowFlowDetected,
  };
}

// ---------- Chemistry & Dosing Rules Engine ----------

function round1(n) {
  return Math.round(n * 10) / 10;
}

function round2(n) {
  return Math.round(n * 100) / 100;
}

function formatFluidOz(flOz) {
  const rounded = flOz >= 20 ? Math.round(flOz) : round1(flOz);
  const ml = Math.round(flOz * 29.5735);
  if (flOz >= 128) {
    return round2(flOz / 128) + ' gal (' + rounded + ' fl oz / ' + ml + ' mL)';
  }
  const cups = flOz >= 16 ? round1(flOz / 8) : round2(flOz / 8);
  return rounded + ' fl oz (' + cups + ' cups / ' + ml + ' mL)';
}

function formatWeightOz(oz) {
  const grams = Math.round(oz * 28.3495);
  if (oz >= 16) {
    const wholeLbs = Math.floor(oz / 16);
    const remOz = Math.round(oz - wholeLbs * 16);
    const label = remOz > 0 ? wholeLbs + ' lb ' + remOz + ' oz' : wholeLbs + ' lb';
    return label + ' (' + round2(oz / 16) + ' lbs / ' + grams + ' g)';
  }
  return round1(oz) + ' oz (' + grams + ' g)';
}

function interpolate(x, table) {
  if (x <= table[0][0]) return table[0][1];
  const last = table[table.length - 1];
  if (x >= last[0]) return last[1];
  for (let i = 0; i < table.length - 1; i++) {
    const x0 = table[i][0];
    const y0 = table[i][1];
    const x1 = table[i + 1][0];
    const y1 = table[i + 1][1];
    if (x >= x0 && x <= x1) {
      return y0 + ((x - x0) / (x1 - x0)) * (y1 - y0);
    }
  }
  return last[1];
}

function calculateLsi(reading, phOverride) {
  const ph = phOverride !== undefined ? phOverride : reading.ph;
  if (ph === null || reading.totalAlkalinity === null || reading.calciumHardness === null) {
    return null;
  }
  const tempF = reading.waterTempF !== null ? reading.waterTempF : 78;
  const cya = reading.cyanuricAcid !== null ? reading.cyanuricAcid : 0;
  const tempTable = [
    [32, 0.0], [37, 0.1], [46, 0.2], [53, 0.3], [60, 0.4],
    [66, 0.5], [76, 0.6], [84, 0.7], [94, 0.8], [105, 0.9],
  ];
  const cyaTable = [
    [6.8, 0.19], [7.0, 0.23], [7.2, 0.28], [7.4, 0.31],
    [7.6, 0.33], [7.8, 0.35], [8.0, 0.36], [8.2, 0.37],
  ];
  const cyaFactor = interpolate(ph, cyaTable);
  const adjustedTa = Math.max(10, reading.totalAlkalinity - cya * cyaFactor);
  const ch = Math.max(10, reading.calciumHardness);
  const tempFactor = interpolate(tempF, tempTable);
  const calciumFactor = Math.log10(ch) - 0.4;
  const alkalinityFactor = Math.log10(adjustedTa);
  return round2(ph + tempFactor + calciumFactor + alkalinityFactor - 12.1);
}

function calcMuriatic3145FlOz(volGal, curPh, targetPh, taPpm, boratesPpm) {
  const deltaPh = Math.max(0, curPh - targetPh);
  if (deltaPh <= 0) return 0;
  const taRatio = Math.max(0.4, Math.min(2.5, taPpm / 80));
  const borateRatio = 1 + Math.min(80, Math.max(0, boratesPpm)) * 0.0024;
  const curve = curPh > 7.8 ? 0.92 : curPh < 7.4 ? 1.15 : 1.0;
  return (deltaPh / 0.2) * 6.8 * taRatio * borateRatio * curve * (volGal / 10000);
}

function calcSodaAshOz(volGal, curPh, targetPh, taPpm, boratesPpm) {
  const deltaPh = Math.max(0, targetPh - curPh);
  if (deltaPh <= 0) return 0;
  const taRatio = Math.max(0.5, Math.min(2.0, taPpm / 80));
  const borateRatio = 1 + Math.min(80, Math.max(0, boratesPpm)) * 0.0024;
  return (deltaPh / 0.2) * 6.0 * taRatio * borateRatio * (volGal / 10000);
}

function isSummerSeason(reading) {
  if (reading.waterTempF !== null) {
    return reading.waterTempF >= SEASON_SUMMER_MIN_TEMP_F;
  }
  const month = reading.timestamp.getMonth();
  return month >= 3 && month <= 9;
}

function formatSeasonTransition(seasonState) {
  if (
    !seasonState ||
    !seasonState.streakCount ||
    seasonState.streakTargetSummer === null ||
    seasonState.streakTargetSummer === undefined
  ) {
    return '';
  }
  const targetLabel = seasonState.streakTargetSummer ? 'Summer' : 'Winter';
  const condition = seasonState.streakTargetSummer
    ? '≥' + SEASON_SUMMER_MIN_TEMP_F + '°F'
    : '<' + SEASON_SUMMER_MIN_TEMP_F + '°F';
  return (
    'Transitioning to ' +
    targetLabel +
    ': ' +
    seasonState.streakCount +
    '/' +
    seasonState.requiredDays +
    ' days ' +
    condition
  );
}

function generateDosingPlan(reading, cyaGuard, seasonState, suspicion) {
  const volumeScale = CONFIG.VOLUME_GALLONS / 10000;
  const maxSingleAcidFlOz = 20 * volumeScale;
  const isOzoneUv = CONFIG.HAS_OZONE && CONFIG.HAS_UV;
  const isSummer = seasonState ? seasonState.isSummer : isSummerSeason(reading);
  const season = isSummer ? 'Summer' : 'Winter';
  const fcTarget = isOzoneUv
    ? isSummer
      ? CONFIG.TARGETS.fcSummerMin + '–' + CONFIG.TARGETS.fcSummerMax + ' ppm'
      : CONFIG.TARGETS.fcWinterMin + '–' + CONFIG.TARGETS.fcWinterMax + ' ppm'
    : '2.0–3.5 ppm';
  const isPhMissing = reading.ph === null;
  const isSuspicious = Boolean(suspicion && suspicion.isSuspicious);

  const effectiveBorates =
    reading.boratesPpm !== null ? reading.boratesPpm : CONFIG.BORATES_LOCKED_PPM;
  const borateDeduction = effectiveBorates > 0 ? Math.round((effectiveBorates / 50) * 18) : 0;
  const carbonateAlk =
    reading.totalAlkalinity !== null
      ? Math.max(0, reading.totalAlkalinity - borateDeduction)
      : null;

  const currentLsi = calculateLsi(reading);
  const normalPhCheck =
    reading.ph !== null && reading.ph >= 7.5 && reading.ph <= 7.7 ? reading.ph : 7.6;
  const lsiAtNormalPh = reading.ph !== null ? calculateLsi(reading, normalPhCheck) : null;
  const lowLsiAtNormalPh = lsiAtNormalPh !== null && lsiAtNormalPh < -0.3;

  const recommendations = [];
  let usesAcid = false;
  let usesChlorine = false;
  let workingTa = reading.totalAlkalinity;
  let workingPh = reading.ph;

  // Rule 2: Total Alkalinity (Borate-adjusted Carbonate Alkalinity)
  if (workingTa !== null) {
    if (workingTa < CONFIG.TARGETS.taMin) {
      const targetTa = CONFIG.TARGETS.taIdeal + borateDeduction;
      const deltaTa = Math.max(10, targetTa - workingTa);
      const oz = (deltaTa / 10) * 22.4 * volumeScale;
      recommendations.push({
        parameter: 'Total Alkalinity',
        chemical: CONFIG.ALKALINITY_PRODUCT_NAME,
        amount: formatWeightOz(oz),
        detail: workingTa + ' -> ' + targetTa + ' ppm',
        instructions:
          'Pre-dissolve baking soda separately in a 5-gallon bucket of pool water first (add chemical to water), then pour slowly while walking around the perimeter in front of active wall return jets with the pump running on high.',
      });
      workingTa = targetTa;
    } else if (
      !isPhMissing &&
      carbonateAlk !== null &&
      carbonateAlk > CONFIG.TARGETS.taMax + 10 &&
      workingPh !== null &&
      workingPh >= 7.8
    ) {
      const baseFlOz = calcMuriatic3145FlOz(
        CONFIG.VOLUME_GALLONS,
        workingPh,
        7.2,
        carbonateAlk,
        effectiveBorates
      );
      const rawAmount = baseFlOz * CONFIG.ACID_STRENGTH_MULTIPLIER;
      const isCapped = CONFIG.ACID_IS_LIQUID && rawAmount > maxSingleAcidFlOz;
      const amount = isCapped ? maxSingleAcidFlOz : rawAmount;
      recommendations.push({
        parameter: 'Total Alkalinity (Carbonate Alk Drawdown)',
        chemical: CONFIG.ACID_NAME + ' + Aeration',
        amount: CONFIG.ACID_IS_LIQUID ? formatFluidOz(amount) : formatWeightOz(amount),
        detail:
          'Carb Alk ' +
          carbonateAlk +
          ' ppm (raw ' +
          workingTa +
          ' - ' +
          borateDeduction +
          ' ppm borate buffer)' +
          (isCapped ? ' · max single dose (full drawdown ~' + formatFluidOz(rawAmount) + ')' : ''),
        instructions:
          'Pre-dilute acid separately in a 5-gallon bucket of pool water first (always add acid to water, never water to acid), then pour slowly while walking around the perimeter in front of active wall return jets with the pump running on high. Aerate to restore pH without raising TA.' +
          (isCapped
            ? ' Capped at the maximum safe single addition; circulate 2–4 hours and re-test before adding more.'
            : ''),
      });
      usesAcid = true;
      workingPh = CONFIG.TARGETS.phIdeal;
    }
  }

  // Rule 1: pH Balance (Strictly blocked when pH is missing)
  if (!isPhMissing && workingPh !== null) {
    const bufferTa = carbonateAlk !== null ? carbonateAlk : workingTa !== null ? workingTa : 80;
    if (workingPh > CONFIG.TARGETS.phMax) {
      const baseFlOz = calcMuriatic3145FlOz(
        CONFIG.VOLUME_GALLONS,
        workingPh,
        CONFIG.TARGETS.phIdeal,
        bufferTa,
        effectiveBorates
      );
      const rawAmount = baseFlOz * CONFIG.ACID_STRENGTH_MULTIPLIER;
      const isCapped = CONFIG.ACID_IS_LIQUID && rawAmount > maxSingleAcidFlOz;
      const amount = isCapped ? maxSingleAcidFlOz : rawAmount;
      recommendations.push({
        parameter: 'pH Balance',
        chemical: CONFIG.ACID_NAME,
        amount: CONFIG.ACID_IS_LIQUID ? formatFluidOz(amount) : formatWeightOz(amount),
        detail:
          workingPh +
          ' -> ' +
          CONFIG.TARGETS.phIdeal +
          (isCapped ? ' · max single dose (full target ~' + formatFluidOz(rawAmount) + ')' : ''),
        instructions:
          'Pre-dilute muriatic acid separately in a 5-gallon bucket of pool water first (always add acid to water, never water to acid), then pour slowly while walking around the perimeter in front of active wall return jets with the pump running on high. Thoroughly rinse the bucket afterward.' +
          (isCapped
            ? ' Capped at the maximum safe single addition; circulate 2–4 hours and re-test pH before adding more.'
            : ''),
      });
      usesAcid = true;
    } else if (workingPh < CONFIG.TARGETS.phMin) {
      const oz =
        calcSodaAshOz(
          CONFIG.VOLUME_GALLONS,
          workingPh,
          CONFIG.TARGETS.phIdeal,
          bufferTa,
          effectiveBorates
        ) * CONFIG.PH_UP_WEIGHT_FACTOR;
      recommendations.push({
        parameter: 'pH Balance',
        chemical: CONFIG.PH_UP_NAME,
        amount: formatWeightOz(oz),
        detail: workingPh + ' -> ' + CONFIG.TARGETS.phIdeal,
        instructions:
          'Pre-dissolve separately in a 5-gallon bucket of pool water first (add chemical to water), then pour slowly while walking around the perimeter in front of active wall return jets with the pump running on high.',
      });
    }
  }

  // Rule 3: Free Chlorine (Ozone + UV low-residual seasonal target)
  if (reading.freeChlorine !== null) {
    const shouldBoost = isOzoneUv
      ? isSummer
        ? reading.freeChlorine <= CONFIG.TARGETS.fcSummerMin
        : reading.freeChlorine <= 1.2
      : reading.freeChlorine < 2.0;

    if (shouldBoost) {
      const targetFc = isOzoneUv
        ? isSummer
          ? CONFIG.TARGETS.fcSummerMax
          : CONFIG.TARGETS.fcWinterMax
        : 3.5;
      const deltaFc = round2(targetFc - reading.freeChlorine);
      if (deltaFc > 0) {
        const rawAmount = deltaFc * CONFIG.CHLORINE_OZ_PER_10K_PER_PPM * volumeScale;
        recommendations.push({
          parameter: 'Free Chlorine',
          chemical: CONFIG.CHLORINE_NAME,
          amount: CONFIG.CHLORINE_IS_LIQUID ? formatFluidOz(rawAmount) : formatWeightOz(rawAmount),
          detail: reading.freeChlorine + ' -> ' + targetFc + ' ppm (+' + round1(deltaFc) + ' ppm FC)',
          instructions:
            'Pre-dilute liquid chlorine separately in a clean 5-gallon bucket of pool water first (add chemical to water), then pour slowly while walking around the perimeter in front of active wall return jets with the pump running on high.' +
            (usesAcid
              ? ' WAIT AT LEAST 30 MINUTES AND THOROUGHLY RINSE THE BUCKET after adding muriatic acid.'
              : ''),
        });
        usesChlorine = true;
      }
    }
  }

  // Rule 4: Calcium Hardness (Hold below 65°F unless LSI < -0.45 at normal pH 7.5-7.7)
  const isColdTemp =
    (reading.waterTempF !== null && reading.waterTempF < COLD_TRIGGER_F) ||
    Boolean(cyaGuard && cyaGuard.isPaused);
  const chColdDriftPaused =
    isColdTemp &&
    reading.calciumHardness !== null &&
    reading.calciumHardness >= 180 &&
    (lsiAtNormalPh === null || lsiAtNormalPh >= -0.45);
  if (
    reading.calciumHardness !== null &&
    !chColdDriftPaused &&
    (reading.calciumHardness < 230 ||
      (lowLsiAtNormalPh && reading.calciumHardness < CONFIG.TARGETS.chMax))
  ) {
    const targetCh = Math.max(CONFIG.TARGETS.chIdeal, reading.calciumHardness + 20);
    const deltaCh = targetCh - reading.calciumHardness;
    const oz = (deltaCh / 10) * CONFIG.CALCIUM_OZ_PER_10K_PER_10PPM * volumeScale;
    recommendations.push({
      parameter: 'Calcium Hardness',
      chemical: CONFIG.CALCIUM_NAME,
      amount: formatWeightOz(oz),
      detail: reading.calciumHardness + ' -> ' + targetCh + ' ppm',
      instructions:
        'Pre-dissolve calcium chloride separately in a 5-gallon bucket of cool pool water first (always add flakes to water — mixture gets warm), then pour slowly while walking around the perimeter in front of active wall return jets with the pump running on high.',
    });
  }

  // Rule 5: Cyanuric Acid (Paused below 65°F until 3 consecutive days > 65°F)
  if (
    reading.cyanuricAcid !== null &&
    reading.cyanuricAcid < CONFIG.TARGETS.cyaMin &&
    !cyaGuard.isPaused
  ) {
    const deltaCya = CONFIG.TARGETS.cyaIdeal - reading.cyanuricAcid;
    const rawAmount = (deltaCya / 10) * CONFIG.STABILIZER_OZ_PER_10K_PER_10PPM * volumeScale;
    recommendations.push({
      parameter: 'Cyanuric Acid (CYA)',
      chemical: CONFIG.STABILIZER_NAME,
      amount: CONFIG.STABILIZER_IS_LIQUID ? formatFluidOz(rawAmount) : formatWeightOz(rawAmount),
      detail: reading.cyanuricAcid + ' -> ' + CONFIG.TARGETS.cyaIdeal + ' ppm',
      instructions:
        'Pre-soak granules in a clean 5-gallon bucket of pool water (add chemical to water) or suspend in a clean nylon sock in front of an active wall return jet with the pump running on high; pour slowly around the perimeter once slurried and re-test after 48 hours.',
    });
  }

  const safetyNotices = [];
  if (isSuspicious) {
    safetyNotices.push(
      'SUSPICIOUS READING — VERIFY BEFORE DOSING: The dosing steps above were calculated from flagged WaterGuru values. Verify pool chemistry with a manual test kit before adding chemicals.'
    );
  }
  if (isPhMissing) {
    safetyNotices.push(
      'MISSING pH SAFETY CHECK: pH was not reported in the WaterGuru reading. All Muriatic Acid and pH-adjusting chemicals are blocked until a valid pH reading is available.'
    );
  }
  if (cyaGuard.isPaused) {
    safetyNotices.push(
      'COLD-WATER CYA SAFEGUARD ACTIVE: Water temperature (' +
        (reading.waterTempF !== null ? reading.waterTempF + '°F' : '<65°F') +
        ') causes cold optical pad drift (~10-15 ppm false-low). Automatic stabilizer dosing is paused until readings hold above 65°F for 3 consecutive days (' +
        cyaGuard.warmDaysAboveThreshold +
        '/3).'
    );
  }
  if (chColdDriftPaused) {
    safetyNotices.push(
      'COLD-WATER CH SAFEGUARD ACTIVE: Water temperature (' +
        (reading.waterTempF !== null ? reading.waterTempF + '°F' : '<65°F') +
        ') can cause optical CH variance (~30–40 ppm false-low). Automatic calcium dosing is paused while LSI (' +
        (lsiAtNormalPh !== null ? lsiAtNormalPh : currentLsi) +
        ') remains balanced above -0.45.'
    );
  }
  if (usesAcid && usesChlorine) {
    safetyNotices.push(
      'CRITICAL ACID/CHLORINE SEPARATION: Add ' +
        CONFIG.ACID_NAME +
        ' first, thoroughly rinse the 5-gallon bucket with fresh pool water, circulate with the pump running on high for at least 30 minutes, then pre-dilute and add ' +
        CONFIG.CHLORINE_NAME +
        ' separately. Never mix them.'
    );
  }
  safetyNotices.push(
    'UNIFORM-DEPTH APPLICATION: Pre-dilute every chemical separately in a 5-gallon bucket of pool water first (add chemical to water, never water to acid), then pour slowly while walking around the perimeter in front of active wall return jets with the pump running on high.'
  );

  const cassetteLow =
    reading.cassetteDaysLeft !== null &&
    reading.cassetteDaysLeft <= CONFIG.CASSETTE_REORDER_DAYS;

  return {
    season: season,
    seasonState: seasonState || null,
    fcTarget: fcTarget,
    isPhMissing: isPhMissing,
    effectiveBorates: effectiveBorates,
    borateDeduction: borateDeduction,
    carbonateAlk: carbonateAlk,
    currentLsi: currentLsi,
    cyaGuard: cyaGuard,
    chColdDriftPaused: chColdDriftPaused,
    suspicion: suspicion || { isSuspicious: false, reasons: [] },
    recommendations: recommendations,
    safetyNotices: safetyNotices,
    cassetteLow: cassetteLow,
  };
}

/**
 * Temporary one-time setup helper to store the remaining private configuration
 * values in Script Properties. Run once from the Apps Script toolbar, then
 * delete this function before pushing to GitHub.
 */
function setupRemainingPrivateSecrets() {
  const props = PropertiesService.getScriptProperties();
  props.setProperties({
    'CW_FALLBACK_ADMIN_EMAIL': 'sodakdave@gmail.com',
    'CW_SCREENSHOT_FORM_ID': '1KkQpLn3CBMvP_VGO2rq2FK-3fRBLI0fj5aYI79oPvW0',
    'CW_LESLIES_SAMPLE_FILE_ID': '13JXDV5IHqdQZH1ib8W-Z_Xpft3n6KO-F',
  });
  console.log('Remaining private secrets saved to Script Properties.');
}
