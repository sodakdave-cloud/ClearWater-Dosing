/**
 * ClearWater Dosing — WaterGuru Cloud Google Sheet Logger
 *
 * Creates and maintains a standalone Google Spreadsheet that logs every new
 * reading and raw measurement payload received by WaterGuru Cloud polling.
 */

const WG_SPREADSHEET_ID_KEY = 'WG_CLOUD_SPREADSHEET_ID';
const WG_DRIVE_FOLDER_NAME = 'ClearWater Dosing Pool Project';
const WG_SHEET_TAB_NAME = 'Readings';
const WG_CHARTS_TAB_NAME = 'Charts';
const WG_CHART_DATA_TAB_NAME = '_ChartData365';
const WG_CHART_WINDOW_DAYS = 365;

const WG_SHEET_HEADERS = [
  'Timestamp',
  'Reading ID',
  'Pool Name',
  'Season',
  'Free Chlorine (ppm)',
  'pH',
  'Total Alkalinity (ppm)',
  'Carbonate Alkalinity (ppm)',
  'Calcium Hardness (ppm)',
  'Cyanuric Acid (ppm)',
  'Water Temp (°F)',
  'LSI',
  'Skimmer Flow',
  'Low Flow Detected',
  'Cassette Days Left',
  'Suspicious',
  'Suspicion Reasons',
  'Recommended Doses',
  'Active Alerts',
  'Raw Measurements JSON',
];

/**
 * Manual setup helper: creates the WaterGuru Cloud Log spreadsheet (if it does
 * not exist yet), ensures it is stored in the ClearWater Dosing Pool Project
 * Drive folder, initializes headers, and logs the spreadsheet URL.
 *
 * @returns {{spreadsheetId: string, url: string}} The spreadsheet ID and URL.
 */
function setupWaterGuruSheet() {
  const ss = getOrCreateWaterGuruSpreadsheet_();
  const id = ss.getId();
  ensureSpreadsheetInFolder_(id);
  const url = ss.getUrl();
  console.log('WaterGuru Cloud Log Spreadsheet ready: ' + url + ' (ID: ' + id + ')');
  return { spreadsheetId: id, url: url };
}

/**
 * Manual helper: builds or refreshes the pool health time-series charts on the
 * Charts tab of the WaterGuru Cloud Log spreadsheet.
 *
 * @returns {{chartCount: number, url: string}} Chart refresh summary.
 */
function buildWaterGuruCharts() {
  const ss = getOrCreateWaterGuruSpreadsheet_();
  ensureSpreadsheetInFolder_(ss.getId());
  const chartCount = refreshWaterGuruCharts_(ss);
  const url = ss.getUrl();
  console.log('WaterGuru charts refreshed (' + chartCount + ' charts): ' + url);
  return { chartCount: chartCount, url: url };
}

/**
 * Run this function ONCE to install the weekly Sunday morning trigger that
 * emails the pool health charts to CONFIG.TEST_RECIPIENT_EMAIL.
 */
// ⚠️ Deletes existing sendWeeklyWaterGuruCharts triggers to avoid duplicate runs - verify you don't need any of them.
function setupWeeklyChartsTrigger() {
  const handler = 'sendWeeklyWaterGuruCharts';
  ScriptApp.getProjectTriggers()
    .filter(function (t) {
      return t.getHandlerFunction() === handler;
    })
    .forEach(function (t) {
      ScriptApp.deleteTrigger(t);
    });

  ScriptApp.newTrigger(handler)
    .timeBased()
    .onWeekDay(ScriptApp.WeekDay.SUNDAY)
    .atHour(8)
    .create();

  console.log('Weekly WaterGuru charts trigger installed: every Sunday around 8 AM.');
}

/**
 * Refreshes the pool health charts on the Charts tab and emails them as inline
 * PNG images to CONFIG.TEST_RECIPIENT_EMAIL.
 *
 * @returns {{sent: boolean, chartCount: number, url?: string, quotaExceeded?: boolean}} Send summary.
 */
function sendWeeklyWaterGuruCharts() {
  const ss = getOrCreateWaterGuruSpreadsheet_();
  ensureSpreadsheetInFolder_(ss.getId());
  const chartCount = refreshWaterGuruCharts_(ss);
  const url = ss.getUrl();

  if (chartCount === 0) {
    console.warn('sendWeeklyWaterGuruCharts: No charts available to email yet.');
    return { sent: false, chartCount: 0, url: url };
  }

  SpreadsheetApp.flush();

  const chartsSheet = ss.getSheetByName(WG_CHARTS_TAB_NAME);
  const charts = chartsSheet ? chartsSheet.getCharts() : [];
  if (charts.length === 0) {
    console.warn('sendWeeklyWaterGuruCharts: Charts sheet has no embedded charts.');
    return { sent: false, chartCount: 0, url: url };
  }

  const fallbackEmail =
    PropertiesService.getScriptProperties().getProperty('CW_FALLBACK_ADMIN_EMAIL') ||
    Session.getEffectiveUser().getEmail();
  const recipientEmail = CONFIG.TEST_RECIPIENT_EMAIL || fallbackEmail;
  if (!hasSufficientEmailQuota(recipientEmail, 'sendWeeklyWaterGuruCharts')) {
    return { sent: false, chartCount: charts.length, url: url, quotaExceeded: true };
  }

  const inlineImages = {};
  const htmlChartBlocks = [];
  const plainTitles = [];

  for (let i = 0; i < charts.length; i++) {
    const chart = charts[i];
    const title =
      (chart.getOptions() && chart.getOptions().get('title')) ||
      'Pool Health Chart ' + (i + 1);
    const cid = 'wg_chart_' + i;
    const blob = chart.getAs('image/png').setName('ClearWater_Chart_' + (i + 1) + '.png');

    inlineImages[cid] = blob;
    plainTitles.push('- ' + title);
    htmlChartBlocks.push(
      '<div style="margin-bottom:18px;">' +
        '<div style="font-size:13px;font-weight:700;color:#0F172A;margin-bottom:6px;">' +
        escapeHtml(title) +
        '</div>' +
        '<img src="cid:' +
        cid +
        '" alt="' +
        escapeHtml(title) +
        '" style="max-width:100%;height:auto;display:block;border:1px solid #E2E8F0;border-radius:6px;">' +
        '</div>'
    );
  }

  const dateStr = Utilities.formatDate(
    new Date(),
    Session.getScriptTimeZone(),
    'MMM d, yyyy'
  );
  const subject =
    'ClearWater Dosing — Weekly Pool Health Charts (' + CONFIG.POOL_NAME + ' · ' + dateStr + ')';

  const plainBody =
    'CLEARWATER DOSING — WEEKLY POOL HEALTH CHARTS\n' +
    'Pool: ' +
    CONFIG.POOL_NAME +
    '\n' +
    'Date: ' +
    dateStr +
    '\n\n' +
    'Included Charts:\n' +
    plainTitles.join('\n') +
    '\n\nView interactive spreadsheet: ' +
    url;

  const htmlBody =
    '<div style="font-family:-apple-system,BlinkMacSystemFont,Segoe UI,Roboto,sans-serif;max-width:720px;margin:0 auto;color:#0F172A;">' +
    '<div style="background:#0369A1;color:#FFFFFF;padding:16px 20px;border-radius:10px 10px 0 0;">' +
    '<div style="font-size:16px;font-weight:700;">ClearWater Dosing — Weekly Pool Health Charts</div>' +
    '<div style="font-size:12px;opacity:0.9;margin-top:2px;">' +
    escapeHtml(CONFIG.POOL_NAME) +
    ' · ' +
    escapeHtml(dateStr) +
    '</div></div>' +
    '<div style="border:1px solid #E2E8F0;border-top:none;padding:18px 20px;border-radius:0 0 10px 10px;background:#F8FAFC;">' +
    htmlChartBlocks.join('') +
    '<div style="margin-top:12px;font-size:12px;">' +
    '<a href="' +
    escapeHtml(url) +
    '" style="color:#0369A1;font-weight:700;text-decoration:none;">Open WaterGuru Cloud Log Spreadsheet</a>' +
    '</div></div></div>';

  GmailApp.sendEmail(recipientEmail, subject, plainBody, {
    htmlBody: htmlBody,
    inlineImages: inlineImages,
    name: 'ClearWater Dosing',
  });

  console.log(
    'Sent weekly WaterGuru pool health charts (' + charts.length + ' charts) to ' + recipientEmail
  );
  return { sent: true, chartCount: charts.length, url: url };
}

/**
 * Manual helper: fetches the latest WaterGuru Cloud dashboard and logs the
 * current reading to the spreadsheet without sending an email or advancing
 * LAST_WG_TIMESTAMP.
 *
 * @returns {{logged: boolean, duplicate?: boolean, url?: string}} Sync result.
 */
function syncLatestWaterGuruToSheet() {
  const dashboard = fetchWaterGuruDashboard();
  if (!dashboard) {
    console.warn('syncLatestWaterGuruToSheet: No dashboard data returned.');
    return { logged: false };
  }

  const waterBodies = dashboard.waterBodies || dashboard.pods || [];
  const pool = waterBodies.find(function (wb) {
    const name = (wb.name || '').toLowerCase();
    return name.indexOf('vegas') !== -1 || name.indexOf('pool') !== -1;
  });

  if (!pool) {
    console.warn('syncLatestWaterGuruToSheet: Vegas Pool not found in waterBodies.');
    return { logged: false };
  }

  const latestTimestamp = String(
    pool.latestMeasureTime ||
      pool.latestMeasurementTime ||
      pool.lastMeasurementTime ||
      (pool.measurements && pool.measurements[0] && pool.measurements[0].measureTime) ||
      ''
  );

  if (!latestTimestamp) {
    console.warn('syncLatestWaterGuruToSheet: Missing measurement timestamp.');
    return { logged: false };
  }

  const reading = parseWaterGuruCloudPool_(pool, latestTimestamp);
  if (!reading) {
    console.warn('syncLatestWaterGuruToSheet: Could not parse at least 2 core readings.');
    return { logged: false };
  }

  const props = PropertiesService.getScriptProperties();
  const cyaGuard = updateCyaGuardState(props, reading, false);
  const seasonState = updateSeasonState(props, reading, false);
  const suspicion = evaluateReadingSuspicion(props, reading, false);
  const plan = generateDosingPlan(reading, cyaGuard, seasonState, suspicion);

  return logWaterGuruCloudToSheet(pool, reading, plan);
}

/**
 * Manual test helper: syncs the latest WaterGuru Cloud reading to the
 * spreadsheet, refreshes the charts, and emails the chart PNGs and spreadsheet
 * link to CONFIG.TEST_RECIPIENT_EMAIL without sending the dosing report or
 * advancing LAST_WG_TIMESTAMP.
 *
 * @returns {{sync: Object, email: Object}} Combined sync and chart email results.
 */
function testWaterGuruSheetAndEmail() {
  const syncResult = syncLatestWaterGuruToSheet();
  const emailResult = sendWeeklyWaterGuruCharts();
  console.log(
    'testWaterGuruSheetAndEmail complete. Logged: ' +
      Boolean(syncResult && syncResult.logged) +
      ', Duplicate: ' +
      Boolean(syncResult && syncResult.duplicate) +
      ', Charts email sent: ' +
      Boolean(emailResult && emailResult.sent)
  );
  return { sync: syncResult, email: emailResult };
}

/**
 * Appends a WaterGuru Cloud reading and full payload details to the tracking
 * spreadsheet, skipping duplicates by Reading ID.
 *
 * @param {Object} pool Raw WaterBodyView object from prod-getDashboardView.
 * @param {Object} reading Parsed ClearWater reading object.
 * @param {Object} plan Calculated dosing plan from generateDosingPlan().
 * @returns {{logged: boolean, duplicate?: boolean, url: string}} Log result.
 */
function logWaterGuruCloudToSheet(pool, reading, plan) {
  const ss = getOrCreateWaterGuruSpreadsheet_();
  const sheet = getOrCreateReadingsSheet_(ss);
  const url = ss.getUrl();

  if (isReadingAlreadyLogged_(sheet, reading.id)) {
    console.log('WaterGuru reading already logged to sheet: ' + reading.id);
    return { logged: false, duplicate: true, url: url };
  }

  const measurements = Array.isArray(pool && pool.measurements) ? pool.measurements : [];
  const flowMeas = measurements.find(function (m) {
    return m && m.type === 'SKIMMER_FLOW';
  });
  let skimmerFlow = '';
  if (flowMeas) {
    const rawFlow =
      flowMeas.floatValue !== undefined
        ? flowMeas.floatValue
        : flowMeas.intValue !== undefined
          ? flowMeas.intValue
          : flowMeas.value;
    if (rawFlow !== undefined && rawFlow !== null && rawFlow !== '') {
      skimmerFlow = rawFlow;
    }
  }

  const alerts = Array.isArray(pool && pool.alerts) ? pool.alerts : [];
  const alertsSummary = alerts
    .map(function (a) {
      if (!a) return '';
      return [a.source, a.condition, a.message].filter(Boolean).join(': ');
    })
    .filter(Boolean)
    .join(' | ');

  const dosesSummary =
    plan && Array.isArray(plan.recommendations) && plan.recommendations.length > 0
      ? plan.recommendations
          .map(function (r) {
            return r.parameter + ': ' + r.chemical + ' (' + r.amount + ')';
          })
          .join('; ')
      : 'Balanced (no doses needed)';

  const suspicionReasons =
    plan && plan.suspicion && Array.isArray(plan.suspicion.reasons)
      ? plan.suspicion.reasons.join(' | ')
      : '';

  const row = [
    reading.timestamp instanceof Date ? reading.timestamp : new Date(),
    reading.id || '',
    (pool && pool.name) || CONFIG.POOL_NAME || '',
    (plan && plan.season) || '',
    reading.freeChlorine !== null ? reading.freeChlorine : '',
    reading.ph !== null ? reading.ph : '',
    reading.totalAlkalinity !== null ? reading.totalAlkalinity : '',
    plan && plan.carbonateAlk !== null ? plan.carbonateAlk : '',
    reading.calciumHardness !== null ? reading.calciumHardness : '',
    reading.cyanuricAcid !== null ? reading.cyanuricAcid : '',
    reading.waterTempF !== null ? reading.waterTempF : '',
    plan && plan.currentLsi !== null ? plan.currentLsi : '',
    skimmerFlow,
    reading.lowFlowDetected ? 'YES' : 'NO',
    reading.cassetteDaysLeft !== null ? reading.cassetteDaysLeft : '',
    plan && plan.suspicion && plan.suspicion.isSuspicious ? 'YES' : 'NO',
    suspicionReasons,
    dosesSummary,
    alertsSummary,
    JSON.stringify(measurements),
  ];

  sheet.appendRow(row);
  const lastRow = sheet.getLastRow();
  sheet.getRange(lastRow, 1).setNumberFormat('yyyy-mm-dd hh:mm:ss');
  refreshWaterGuruCharts_(ss);

  console.log('Logged WaterGuru Cloud reading ' + reading.id + ' to row ' + lastRow + '.');
  return { logged: true, url: url };
}

/**
 * Sorts the Readings tab chronologically and rebuilds the five pool-health
 * time-series charts on the Charts tab for the last 365 days.
 *
 * @param {GoogleAppsScript.Spreadsheet.Spreadsheet} ss Target spreadsheet.
 * @returns {number} Number of charts created.
 */
function refreshWaterGuruCharts_(ss) {
  const readingsSheet = getOrCreateReadingsSheet_(ss);
  const lastRow = readingsSheet.getLastRow();
  if (lastRow < 2) {
    console.warn('refreshWaterGuruCharts_: No readings available to chart yet.');
    return 0;
  }

  // Keep Readings sorted chronologically so time-series lines never zig-zag backward
  if (lastRow >= 3) {
    readingsSheet
      .getRange(2, 1, lastRow - 1, WG_SHEET_HEADERS.length)
      .sort({ column: 1, ascending: true });
  }

  let chartsSheet = ss.getSheetByName(WG_CHARTS_TAB_NAME);
  if (!chartsSheet) {
    chartsSheet = ss.insertSheet(WG_CHARTS_TAB_NAME);
  }
  chartsSheet.setHiddenGridlines(true);

  const titleCell = chartsSheet.getRange('A1');
  titleCell.setValue(
    'ClearWater Dosing — Pool Health Over Time (Last ' + WG_CHART_WINDOW_DAYS + ' Days)'
  );
  titleCell.setFontSize(14);
  titleCell.setFontWeight('bold');
  titleCell.setFontColor('#0369A1');

  const existingCharts = chartsSheet.getCharts();
  for (let i = 0; i < existingCharts.length; i++) {
    chartsSheet.removeChart(existingCharts[i]);
  }

  const cutoffMs = Date.now() - WG_CHART_WINDOW_DAYS * 24 * 60 * 60 * 1000;
  const chartColCount = 13;
  const allValues = readingsSheet.getRange(1, 1, lastRow, chartColCount).getValues();
  const recentRows = [allValues[0]];

  for (let i = 1; i < allValues.length; i++) {
    const ts = allValues[i][0];
    const tsMs = ts instanceof Date ? ts.getTime() : new Date(ts).getTime();
    if (isFinite(tsMs) && tsMs >= cutoffMs) {
      recentRows.push(allValues[i]);
    }
  }

  let chartDataSheet = ss.getSheetByName(WG_CHART_DATA_TAB_NAME);
  if (!chartDataSheet) {
    chartDataSheet = ss.insertSheet(WG_CHART_DATA_TAB_NAME);
  }
  if (!chartDataSheet.isSheetHidden()) {
    chartDataSheet.hideSheet();
  }
  chartDataSheet.clearContents();

  if (recentRows.length < 2) {
    console.warn(
      'refreshWaterGuruCharts_: No readings within the last ' +
        WG_CHART_WINDOW_DAYS +
        ' days to chart.'
    );
    return 0;
  }

  chartDataSheet.getRange(1, 1, recentRows.length, chartColCount).setValues(recentRows);
  chartDataSheet.getRange(2, 1, recentRows.length - 1, 1).setNumberFormat('yyyy-mm-dd hh:mm:ss');

  const chartLastRow = recentRows.length;
  const timeRange = chartDataSheet.getRange(1, 1, chartLastRow, 1);

  // 1. Free Chlorine (left axis) & pH (right axis)
  const fcPhChart = chartsSheet
    .newChart()
    .asLineChart()
    .addRange(timeRange)
    .addRange(chartDataSheet.getRange(1, 5, chartLastRow, 1))
    .addRange(chartDataSheet.getRange(1, 6, chartLastRow, 1))
    .setMergeStrategy(Charts.ChartMergeStrategy.MERGE_COLUMNS)
    .setHiddenDimensionStrategy(Charts.ChartHiddenDimensionStrategy.SHOW_BOTH)
    .setNumHeaders(1)
    .setPosition(2, 1, 0, 0)
    .setOption('title', 'Free Chlorine & pH Over Time')
    .setOption('width', 680)
    .setOption('height', 340)
    .setOption('legend', { position: 'top' })
    .setOption('interpolateNulls', true)
    .setOption('pointSize', 4)
    .setOption('hAxis', { title: 'Date', format: 'MMM d', slantedText: true })
    .setOption('series', {
      0: { targetAxisIndex: 0, color: '#0284C7' },
      1: { targetAxisIndex: 1, color: '#7C3AED' },
    })
    .setOption('vAxes', {
      0: { title: 'Free Chlorine (ppm)' },
      1: { title: 'pH' },
    })
    .build();

  // 2. Langelier Saturation Index (LSI)
  const lsiChart = chartsSheet
    .newChart()
    .asLineChart()
    .addRange(timeRange)
    .addRange(chartDataSheet.getRange(1, 12, chartLastRow, 1))
    .setMergeStrategy(Charts.ChartMergeStrategy.MERGE_COLUMNS)
    .setHiddenDimensionStrategy(Charts.ChartHiddenDimensionStrategy.SHOW_BOTH)
    .setNumHeaders(1)
    .setPosition(2, 9, 0, 0)
    .setOption('title', 'Langelier Saturation Index (Target: -0.30 to +0.30)')
    .setOption('width', 680)
    .setOption('height', 340)
    .setOption('legend', { position: 'top' })
    .setOption('interpolateNulls', true)
    .setOption('pointSize', 4)
    .setOption('hAxis', { title: 'Date', format: 'MMM d', slantedText: true })
    .setOption('vAxis', { title: 'LSI' })
    .setOption('series', {
      0: { color: '#0D9488' },
    })
    .build();

  // 3. Alkalinity, Calcium Hardness & Cyanuric Acid (all in ppm)
  const balanceChart = chartsSheet
    .newChart()
    .asLineChart()
    .addRange(timeRange)
    .addRange(chartDataSheet.getRange(1, 7, chartLastRow, 4))
    .setMergeStrategy(Charts.ChartMergeStrategy.MERGE_COLUMNS)
    .setHiddenDimensionStrategy(Charts.ChartHiddenDimensionStrategy.SHOW_BOTH)
    .setNumHeaders(1)
    .setPosition(20, 1, 0, 0)
    .setOption('title', 'Alkalinity, Calcium Hardness & CYA Over Time')
    .setOption('width', 680)
    .setOption('height', 340)
    .setOption('legend', { position: 'top' })
    .setOption('interpolateNulls', true)
    .setOption('pointSize', 4)
    .setOption('hAxis', { title: 'Date', format: 'MMM d', slantedText: true })
    .setOption('vAxis', { title: 'Concentration (ppm)' })
    .setOption('series', {
      0: { color: '#2563EB' },
      1: { color: '#38BDF8' },
      2: { color: '#D97706' },
      3: { color: '#16A34A' },
    })
    .build();

  // 4. Water Temperature (°F)
  const tempChart = chartsSheet
    .newChart()
    .asLineChart()
    .addRange(timeRange)
    .addRange(chartDataSheet.getRange(1, 11, chartLastRow, 1))
    .setMergeStrategy(Charts.ChartMergeStrategy.MERGE_COLUMNS)
    .setHiddenDimensionStrategy(Charts.ChartHiddenDimensionStrategy.SHOW_BOTH)
    .setNumHeaders(1)
    .setPosition(20, 9, 0, 0)
    .setOption('title', 'Water Temperature Over Time (°F)')
    .setOption('width', 680)
    .setOption('height', 340)
    .setOption('legend', { position: 'top' })
    .setOption('interpolateNulls', true)
    .setOption('pointSize', 4)
    .setOption('hAxis', { title: 'Date', format: 'MMM d', slantedText: true })
    .setOption('vAxis', { title: 'Temperature (°F)' })
    .setOption('series', {
      0: { color: '#EA580C' },
    })
    .build();

  // 5. Skimmer Flow
  const skimmerFlowChart = chartsSheet
    .newChart()
    .asLineChart()
    .addRange(timeRange)
    .addRange(chartDataSheet.getRange(1, 13, chartLastRow, 1))
    .setMergeStrategy(Charts.ChartMergeStrategy.MERGE_COLUMNS)
    .setHiddenDimensionStrategy(Charts.ChartHiddenDimensionStrategy.SHOW_BOTH)
    .setNumHeaders(1)
    .setOption('title', 'Skimmer Flow Over Time')
    .setPosition(38, 1, 0, 0)
    .setOption('width', 680)
    .setOption('height', 340)
    .setOption('legend', { position: 'top' })
    .setOption('interpolateNulls', true)
    .setOption('pointSize', 4)
    .setOption('hAxis', { title: 'Date', format: 'MMM d', slantedText: true })
    .setOption('vAxis', { title: 'Skimmer Flow' })
    .setOption('series', {
      0: { color: '#0891B2' },
    })
    .build();

  chartsSheet.insertChart(fcPhChart);
  chartsSheet.insertChart(lsiChart);
  chartsSheet.insertChart(balanceChart);
  chartsSheet.insertChart(tempChart);
  chartsSheet.insertChart(skimmerFlowChart);

  return 5;
}

/**
 * Returns the saved WaterGuru Cloud Log spreadsheet, or creates a new one in
 * the ClearWater Dosing Pool Project folder and stores its ID in Script Properties.
 *
 * @returns {GoogleAppsScript.Spreadsheet.Spreadsheet} The target spreadsheet.
 */
function getOrCreateWaterGuruSpreadsheet_() {
  const props = PropertiesService.getScriptProperties();
  const existingId = props.getProperty(WG_SPREADSHEET_ID_KEY);

  if (existingId) {
    try {
      return SpreadsheetApp.openById(existingId);
    } catch (err) {
      console.warn(
        'Saved WaterGuru spreadsheet (' +
          existingId +
          ') could not be opened (' +
          err.message +
          '). Creating a new spreadsheet.'
      );
    }
  }

  const ss = SpreadsheetApp.create('ClearWater Dosing — WaterGuru Cloud Log');
  props.setProperty(WG_SPREADSHEET_ID_KEY, ss.getId());
  ensureSpreadsheetInFolder_(ss.getId());

  const defaultSheet = ss.getSheets()[0];
  if (defaultSheet) {
    defaultSheet.setName(WG_SHEET_TAB_NAME);
    initializeReadingsHeaders_(defaultSheet);
  }

  console.log('Created new WaterGuru Cloud Log spreadsheet: ' + ss.getUrl());
  return ss;
}

/**
 * Finds the target Drive folder by name, or creates it if it does not exist.
 *
 * @returns {GoogleAppsScript.Drive.Folder} The target Drive folder.
 */
function getOrCreateWaterGuruFolder_() {
  const folders = DriveApp.getFoldersByName(WG_DRIVE_FOLDER_NAME);
  if (folders.hasNext()) {
    return folders.next();
  }
  console.log('Drive folder "' + WG_DRIVE_FOLDER_NAME + '" not found. Creating it.');
  return DriveApp.createFolder(WG_DRIVE_FOLDER_NAME);
}

/**
 * Ensures the WaterGuru Cloud Log spreadsheet is stored inside the target Drive folder.
 *
 * @param {string} spreadsheetId Spreadsheet file ID.
 */
function ensureSpreadsheetInFolder_(spreadsheetId) {
  const folder = getOrCreateWaterGuruFolder_();
  const targetFolderId = folder.getId();
  const file = DriveApp.getFileById(spreadsheetId);
  const parents = file.getParents();

  while (parents.hasNext()) {
    if (parents.next().getId() === targetFolderId) {
      return;
    }
  }

  file.moveTo(folder);
  console.log('Moved WaterGuru Cloud Log spreadsheet to Drive folder: ' + WG_DRIVE_FOLDER_NAME);
}

/**
 * Gets or creates the Readings sheet tab and ensures headers are initialized.
 *
 * @param {GoogleAppsScript.Spreadsheet.Spreadsheet} ss Target spreadsheet.
 * @returns {GoogleAppsScript.Spreadsheet.Sheet} The Readings sheet.
 */
function getOrCreateReadingsSheet_(ss) {
  let sheet = ss.getSheetByName(WG_SHEET_TAB_NAME);
  if (!sheet) {
    sheet = ss.insertSheet(WG_SHEET_TAB_NAME);
  }
  if (sheet.getLastRow() === 0) {
    initializeReadingsHeaders_(sheet);
  }
  return sheet;
}

/**
 * Writes and styles the header row on a newly created Readings sheet.
 *
 * @param {GoogleAppsScript.Spreadsheet.Sheet} sheet Target sheet.
 */
function initializeReadingsHeaders_(sheet) {
  const headerRange = sheet.getRange(1, 1, 1, WG_SHEET_HEADERS.length);
  headerRange.setValues([WG_SHEET_HEADERS]);
  headerRange.setFontWeight('bold');
  headerRange.setBackground('#0369A1');
  headerRange.setFontColor('#FFFFFF');
  sheet.setFrozenRows(1);
}

/**
 * Loads all existing Reading IDs from column B of the Readings sheet into a Set.
 *
 * @param {GoogleAppsScript.Spreadsheet.Sheet} sheet Target Readings sheet.
 * @returns {Set<string>} Set of already-logged Reading IDs.
 */
function getExistingReadingIdsSet_(sheet) {
  const ids = new Set();
  const lastRow = sheet.getLastRow();
  if (lastRow < 2) return ids;

  const existingIds = sheet.getRange(2, 2, lastRow - 1, 1).getValues();
  for (let i = 0; i < existingIds.length; i++) {
    const val = String(existingIds[i][0] || '').trim();
    if (val) ids.add(val);
  }
  return ids;
}

/**
 * Checks whether a Reading ID is already present in column B of the Readings sheet.
 *
 * @param {GoogleAppsScript.Spreadsheet.Sheet} sheet Target Readings sheet.
 * @param {string} readingId Unique reading identifier.
 * @returns {boolean} True if already logged.
 */
function isReadingAlreadyLogged_(sheet, readingId) {
  if (!readingId) return false;
  return getExistingReadingIdsSet_(sheet).has(String(readingId));
}

/**
 * Reads the WaterGuru Cloud Log Readings tab for read-only HTML display,
 * returning rows in reverse-chronological order (newest first).
 *
 * @param {number=} maxRows Maximum number of recent rows to return (default 250).
 * @returns {{hasSheet: boolean, totalRows: number, displayedRows: number, headers: string[], rows: Array<Array<string>>}}
 */
function getWaterGuruSheetReadOnlyData_(maxRows) {
  const limit = maxRows || 250;
  const props = PropertiesService.getScriptProperties();
  const existingId = props.getProperty(WG_SPREADSHEET_ID_KEY);
  if (!existingId) {
    return { hasSheet: false, totalRows: 0, displayedRows: 0, headers: [], rows: [] };
  }

  let ss;
  try {
    ss = SpreadsheetApp.openById(existingId);
  } catch (err) {
    console.warn('Unable to open WaterGuru spreadsheet for HTML view: ' + err.message);
    return { hasSheet: false, totalRows: 0, displayedRows: 0, headers: [], rows: [] };
  }

  const sheet = ss.getSheetByName(WG_SHEET_TAB_NAME);
  if (!sheet || sheet.getLastRow() < 1) {
    return {
      hasSheet: true,
      totalRows: 0,
      displayedRows: 0,
      headers: WG_SHEET_HEADERS.slice(),
      rows: [],
    };
  }

  const lastRow = sheet.getLastRow();
  const lastCol = Math.max(sheet.getLastColumn(), WG_SHEET_HEADERS.length);
  const headers = sheet
    .getRange(1, 1, 1, lastCol)
    .getValues()[0]
    .map(function (h) {
      return String(h || '');
    });

  if (lastRow < 2) {
    return { hasSheet: true, totalRows: 0, displayedRows: 0, headers: headers, rows: [] };
  }

  const totalRows = lastRow - 1;
  const startRow = Math.max(2, lastRow - limit + 1);
  const numRows = lastRow - startRow + 1;
  const rawValues = sheet.getRange(startRow, 1, numRows, lastCol).getValues();
  const tz = Session.getScriptTimeZone();
  const rows = [];

  for (let i = rawValues.length - 1; i >= 0; i--) {
    const formattedRow = rawValues[i].map(function (cell) {
      if (cell instanceof Date) {
        return Utilities.formatDate(cell, tz, 'yyyy-MM-dd HH:mm:ss');
      }
      if (cell === null || cell === undefined) {
        return '';
      }
      return String(cell);
    });
    rows.push(formattedRow);
  }

  return {
    hasSheet: true,
    totalRows: totalRows,
    displayedRows: rows.length,
    headers: headers,
    rows: rows,
  };
}

/**
 * Extracts the embedded pool health charts from the Charts tab as base64 PNG
 * data URLs for read-only HTML display in the Web App.
 *
 * @returns {{hasSheet: boolean, windowDays: number, charts: Array<{title: string, dataUrl: string}>}}
 */
function getWaterGuruChartsHtmlData_() {
  const props = PropertiesService.getScriptProperties();
  const existingId = props.getProperty(WG_SPREADSHEET_ID_KEY);
  if (!existingId) {
    return { hasSheet: false, windowDays: WG_CHART_WINDOW_DAYS, charts: [] };
  }

  let ss;
  try {
    ss = SpreadsheetApp.openById(existingId);
  } catch (err) {
    console.warn('Unable to open WaterGuru spreadsheet for Charts HTML view: ' + err.message);
    return { hasSheet: false, windowDays: WG_CHART_WINDOW_DAYS, charts: [] };
  }

  let chartsSheet = ss.getSheetByName(WG_CHARTS_TAB_NAME);
  let charts = chartsSheet ? chartsSheet.getCharts() : [];

  if (charts.length === 0) {
    const readingsSheet = ss.getSheetByName(WG_SHEET_TAB_NAME);
    if (readingsSheet && readingsSheet.getLastRow() >= 2) {
      refreshWaterGuruCharts_(ss);
      SpreadsheetApp.flush();
      chartsSheet = ss.getSheetByName(WG_CHARTS_TAB_NAME);
      charts = chartsSheet ? chartsSheet.getCharts() : [];
    }
  }

  const chartItems = [];
  for (let i = 0; i < charts.length; i++) {
    const chart = charts[i];
    const title =
      (chart.getOptions() && chart.getOptions().get('title')) ||
      'Pool Health Chart ' + (i + 1);
    const blob = chart.getAs('image/png');
    const dataUrl = 'data:image/png;base64,' + Utilities.base64Encode(blob.getBytes());
    chartItems.push({
      title: String(title),
      dataUrl: dataUrl,
    });
  }

  return {
    hasSheet: true,
    windowDays: WG_CHART_WINDOW_DAYS,
    charts: chartItems,
  };
}

/**
 * Reads time-series chemistry data from the Readings tab for interactive
 * browser charts in ChartsPage.html.
 *
 * @returns {{hasSheet: boolean, windowDays: number, points: Array<Object>, targets: Object}}
 */
function getWaterGuruInteractiveChartsData_() {
  const props = PropertiesService.getScriptProperties();
  const existingId = props.getProperty(WG_SPREADSHEET_ID_KEY);
  const targets = typeof CONFIG !== 'undefined' && CONFIG.TARGETS ? CONFIG.TARGETS : {};

  if (!existingId) {
    return {
      hasSheet: false,
      windowDays: WG_CHART_WINDOW_DAYS,
      points: [],
      targets: targets,
    };
  }

  let ss;
  try {
    ss = SpreadsheetApp.openById(existingId);
  } catch (err) {
    console.warn('Unable to open WaterGuru spreadsheet for interactive charts: ' + err.message);
    return {
      hasSheet: false,
      windowDays: WG_CHART_WINDOW_DAYS,
      points: [],
      targets: targets,
    };
  }

  const sheet = ss.getSheetByName(WG_SHEET_TAB_NAME);
  if (!sheet || sheet.getLastRow() < 2) {
    return {
      hasSheet: true,
      windowDays: WG_CHART_WINDOW_DAYS,
      points: [],
      targets: targets,
    };
  }

  const lastRow = sheet.getLastRow();
  const rawValues = sheet.getRange(2, 1, lastRow - 1, 16).getValues();
  const tz = Session.getScriptTimeZone();

  const toNum = function (val) {
    if (val === null || val === undefined || val === '') return null;
    const n = Number(val);
    return isFinite(n) ? n : null;
  };

  const points = [];
  for (let i = 0; i < rawValues.length; i++) {
    const row = rawValues[i];
    const rawTs = row[0];
    const d = rawTs instanceof Date ? rawTs : new Date(rawTs);
    if (isNaN(d.getTime())) continue;

    points.push({
      ts: d.getTime(),
      label: Utilities.formatDate(d, tz, 'MMM d, yyyy · h:mm a'),
      shortDate: Utilities.formatDate(d, tz, 'MMM d'),
      season: String(row[3] || ''),
      fc: toNum(row[4]),
      ph: toNum(row[5]),
      ta: toNum(row[6]),
      carbAlk: toNum(row[7]),
      ch: toNum(row[8]),
      cya: toNum(row[9]),
      tempF: toNum(row[10]),
      lsi: toNum(row[11]),
      flow: toNum(row[12]),
      lowFlow: row[13] === 'YES',
      suspicious: row[15] === 'YES',
    });
  }

  points.sort(function (a, b) {
    return a.ts - b.ts;
  });

  return {
    hasSheet: true,
    windowDays: WG_CHART_WINDOW_DAYS,
    points: points,
    targets: targets,
  };
}
