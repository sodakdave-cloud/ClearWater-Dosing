/**
 * ClearWater Dosing — Google Form Screenshot OCR Handler
 *
 * Reads WaterGuru app screenshots uploaded via a Google Form, extracts text
 * using Google Drive OCR, and plugs into the existing ClearWater Dosing engine.
 */

const _ocrProps = PropertiesService.getScriptProperties();
const FORM_ID = _ocrProps.getProperty('CW_SCREENSHOT_FORM_ID') || '';
const LESLIES_SAMPLE_DRIVE_FILE_ID = _ocrProps.getProperty('CW_LESLIES_SAMPLE_FILE_ID') || '';
const DRIVE_WATCH_PROCESSED_KEY = 'CLEARWATER_DRIVE_WATCH_PROCESSED_IDS_V1';
const DRIVE_WATCH_INTERVAL_MINUTES = 15;
const DRIVE_PROCESSED_SUBFOLDER_NAME = 'Processed';


/**
 * Run this function ONCE after setting FORM_ID to attach the Form submit trigger.
 */
// ⚠️ Deletes existing onWaterGuruScreenshotSubmit triggers to avoid duplicate runs - verify you don't need any of them.
function setupFormTrigger() {
  if (!FORM_ID || FORM_ID === 'INSERT_GOOGLE_FORM_ID_HERE') {
    throw new Error('Set FORM_ID to your Google Form ID before running setupFormTrigger().');
  }

  const handler = 'onWaterGuruScreenshotSubmit';
  ScriptApp.getProjectTriggers()
    .filter(function (t) {
      return t.getHandlerFunction() === handler;
    })
    .forEach(function (t) {
      ScriptApp.deleteTrigger(t);
    });

  ScriptApp.newTrigger(handler)
    .forForm(FORM_ID)
    .onFormSubmit()
    .create();

  console.log('Form submit trigger installed for Form ID: ' + FORM_ID);
}

/**
 * Run this function ONCE after setting CONFIG.DRIVE_WATCH_FOLDER_ID to install the
 * scheduled Drive folder watcher trigger.
 */
// ⚠️ Deletes existing checkDriveFolderAndSendDosing triggers to avoid duplicate runs - verify you don't need any of them.
function setupDriveFolderTrigger() {
  extractDriveFolderId(CONFIG.DRIVE_WATCH_FOLDER_ID);

  const handler = 'checkDriveFolderAndSendDosing';
  ScriptApp.getProjectTriggers()
    .filter(function (t) {
      return t.getHandlerFunction() === handler;
    })
    .forEach(function (t) {
      ScriptApp.deleteTrigger(t);
    });

  ScriptApp.newTrigger(handler)
    .timeBased()
    .everyMinutes(DRIVE_WATCH_INTERVAL_MINUTES)
    .create();

  console.log(
    'Drive folder watcher trigger installed: checking every ' +
      DRIVE_WATCH_INTERVAL_MINUTES +
      ' minutes.'
  );
}

/**
 * Removes the scheduled Drive folder watcher trigger.
 */
function removeDriveFolderTrigger() {
  const handler = 'checkDriveFolderAndSendDosing';
  ScriptApp.getProjectTriggers()
    .filter(function (t) {
      return t.getHandlerFunction() === handler;
    })
    .forEach(function (t) {
      ScriptApp.deleteTrigger(t);
    });

  console.log('Drive folder watcher trigger removed.');
}

/**
 * Scheduled background job: checks CONFIG.DRIVE_WATCH_FOLDER_ID for new Leslie's or
 * WaterGuru images, emails one ClearWater Dosing report per new image, and
 * moves processed images into a "Processed" subfolder.
 *
 * @returns {{processedCount: number, sentCount: number, movedCount: number}} Processing summary.
 */
function checkDriveFolderAndSendDosing() {
  const folderId = extractDriveFolderId(CONFIG.DRIVE_WATCH_FOLDER_ID);
  const folder = DriveApp.getFolderById(folderId);
  const props = PropertiesService.getScriptProperties();
  const processedIds = loadDriveProcessedIds(props);
  const processedSet = new Set(processedIds);

  const pendingFiles = [];
  const files = folder.getFiles();
  while (files.hasNext()) {
    const file = files.next();
    if (file.isTrashed()) continue;

    const mimeType = file.getMimeType() || '';
    if (!/^image\//i.test(mimeType)) continue;

    const fileId = file.getId();
    if (processedSet.has(fileId)) continue;

    pendingFiles.push({
      id: fileId,
      name: file.getName() || fileId,
      createdMs: (file.getDateCreated() || new Date()).getTime(),
      file: file,
    });
  }

  if (pendingFiles.length === 0) {
    console.log('No new pool readout images found in Drive folder ' + folderId + '.');
    return { processedCount: 0, sentCount: 0, movedCount: 0 };
  }

  // Process oldest to newest so CYA and seasonal streaks update in chronological order
  pendingFiles.sort(function (a, b) {
    return a.createdMs - b.createdMs;
  });

  const processedFolder = getOrCreateSubfolder(folder, DRIVE_PROCESSED_SUBFOLDER_NAME);
  let processedCount = 0;
  let sentCount = 0;
  let movedCount = 0;

  for (let i = 0; i < pendingFiles.length; i++) {
    const item = pendingFiles[i];
    try {
      const result = processDriveReadingFile(item.id, { isTest: false });
      if (result.quotaExceeded) {
        break;
      }
      sentCount += result.sentCount || 0;
      processedCount += 1;
      processedSet.add(item.id);
      processedIds.push(item.id);

      item.file.moveTo(processedFolder);
      movedCount += 1;
    } catch (err) {
      console.error('Failed to process Drive image ' + item.name + ' (' + item.id + '): ' + err.message);
    }
  }

  saveDriveProcessedIds(props, processedIds);
  console.log(
    'Drive folder watch complete. Processed: ' +
      processedCount +
      ', Reports sent: ' +
      sentCount +
      ', Moved to ' +
      DRIVE_PROCESSED_SUBFOLDER_NAME +
      ': ' +
      movedCount
  );
  return { processedCount: processedCount, sentCount: sentCount, movedCount: movedCount };
}

/**
 * Finds an existing subfolder by name inside parentFolder, or creates it if missing.
 *
 * @param {GoogleAppsScript.Drive.Folder} parentFolder Parent Drive folder.
 * @param {string} subfolderName Name of the subfolder to locate or create.
 * @returns {GoogleAppsScript.Drive.Folder} The matching or newly created subfolder.
 */
function getOrCreateSubfolder(parentFolder, subfolderName) {
  const subfolders = parentFolder.getFoldersByName(subfolderName);
  if (subfolders.hasNext()) {
    return subfolders.next();
  }
  return parentFolder.createFolder(subfolderName);
}

/**
 * Extracts a Google Drive folder ID from a Drive folder URL or returns the ID as-is.
 *
 * @param {string} folderIdOrUrl Drive folder ID or URL.
 * @returns {string} Normalized Drive folder ID.
 */
function extractDriveFolderId(folderIdOrUrl) {
  const raw = String(folderIdOrUrl || '').trim();
  if (!raw || raw === 'INSERT_DRIVE_FOLDER_ID_HERE') {
    throw new Error('Set CONFIG.DRIVE_WATCH_FOLDER_ID to your Google Drive folder ID or URL first.');
  }
  const pathMatch = /\/folders\/([a-zA-Z0-9_-]{10,})/.exec(raw);
  if (pathMatch && pathMatch[1]) return pathMatch[1];

  const queryMatch = /[?&]id=([a-zA-Z0-9_-]{10,})/.exec(raw);
  if (queryMatch && queryMatch[1]) return queryMatch[1];

  return raw;
}

function loadDriveProcessedIds(props) {
  try {
    const raw = props.getProperty(DRIVE_WATCH_PROCESSED_KEY);
    const parsed = raw ? JSON.parse(raw) : [];
    return Array.isArray(parsed) ? parsed : [];
  } catch (e) {
    return [];
  }
}

function saveDriveProcessedIds(props, ids) {
  const trimmed = ids.slice(-200);
  props.setProperty(DRIVE_WATCH_PROCESSED_KEY, JSON.stringify(trimmed));
}

/**
 * Optional manual test: processes the most recent Google Form submission.
 */
function testLatestFormScreenshot() {
  if (!FORM_ID || FORM_ID === 'INSERT_GOOGLE_FORM_ID_HERE') {
    throw new Error('Set FORM_ID to your Google Form ID before running testLatestFormScreenshot().');
  }

  const form = FormApp.openById(FORM_ID);
  const responses = form.getResponses();
  if (responses.length === 0) {
    throw new Error('No responses found in Google Form ' + FORM_ID + '. Submit a screenshot first.');
  }

  const latest = responses[responses.length - 1];
  return processFormScreenshotResponse(latest, true);
}

/**
 * Manual runner: parses the Leslie's Water Analysis image on Google Drive and emails
 * a ClearWater Dosing report (uses test mode by default so saved state is not overwritten).
 *
 * @returns {{sentCount: number, fileId: string}} Processing summary.
 */
function processLesliesDriveFile() {
  return processDriveReadingFile(LESLIES_SAMPLE_DRIVE_FILE_ID, { isTest: true });
}

/**
 * Extracts a Google Drive file ID from a Drive URL or returns the ID as-is.
 *
 * @param {string} fileIdOrUrl Drive file ID or sharing URL.
 * @returns {string} Normalized Drive file ID.
 */
function extractDriveFileId(fileIdOrUrl) {
  const raw = String(fileIdOrUrl || '').trim();
  if (!raw) {
    throw new Error('A Google Drive file ID or URL is required.');
  }
  const pathMatch = /\/d\/([a-zA-Z0-9_-]{10,})/.exec(raw);
  if (pathMatch && pathMatch[1]) return pathMatch[1];

  const queryMatch = /[?&]id=([a-zA-Z0-9_-]{10,})/.exec(raw);
  if (queryMatch && queryMatch[1]) return queryMatch[1];

  return raw;
}

/**
 * Runs Drive OCR on any WaterGuru or Leslie's Pool image file in Google Drive
 * and emails the resulting ClearWater Dosing plan.
 *
 * @param {string} fileIdOrUrl Drive file ID or sharing URL.
 * @param {{isTest?: boolean}=} options Optional settings; set isTest: false to persist state.
 * @returns {{sentCount: number, fileId: string, quotaExceeded?: boolean}} Processing summary.
 */
function processDriveReadingFile(fileIdOrUrl, options) {
  const fileId = extractDriveFileId(fileIdOrUrl);
  const isTest = Boolean(options && options.isTest);
  const recipientEmail =
    (isTest || CONFIG.TEST_MODE) && CONFIG.TEST_RECIPIENT_EMAIL
      ? CONFIG.TEST_RECIPIENT_EMAIL
      : CONFIG.RECIPIENT_EMAIL;
  const file = DriveApp.getFileById(fileId);
  const fileName = file.getName() || 'Drive Pool Readout';
  const fallbackTimestamp = file.getDateCreated() || new Date();

  const extractedText = extractTextFromDriveImage(fileId);
  console.log('Extracted ' + extractedText.length + ' characters from Drive file ' + fileId);

  const reading = parseWaterGuruScreenshotOcr(extractedText, {
    id: 'drive-' + fileId,
    subject: fileName,
    timestamp: fallbackTimestamp,
  });

  if (!reading) {
    console.warn('Could not parse at least 2 core readings from Drive file ' + fileId);
    sendOcrParseFailureEmail(fileId, extractedText, fallbackTimestamp, recipientEmail);
    return { sentCount: 0, fileId: fileId };
  }

  if (!hasSufficientEmailQuota(recipientEmail, 'processDriveReadingFile')) {
    return { sentCount: 0, fileId: fileId, quotaExceeded: true };
  }

  const props = PropertiesService.getScriptProperties();
  const persist = !isTest;
  const cyaGuard = updateCyaGuardState(props, reading, persist);
  const seasonState = updateSeasonState(props, reading, persist);
  const suspicion = evaluateReadingSuspicion(props, reading, persist);
  const plan = generateDosingPlan(reading, cyaGuard, seasonState, suspicion);
  if (persist) {
    try {
      logWaterGuruCloudToSheet({ name: reading.subject, measurements: [], alerts: [] }, reading, plan);
    } catch (sheetErr) {
      console.error('Failed to log Drive reading to sheet: ' + sheetErr.message);
    }
  }
  const htmlReport = saveDosingHtmlReportToDrive(reading, plan);

  sendClearWaterDosingEmail_(recipientEmail, reading, plan, htmlReport.webAppUrl);
  sendDosingLinkSms_(reading, plan, htmlReport.webAppUrl, { isTest: isTest });

  console.log('Sent ClearWater Dosing report from Drive file ' + fileId + ' to ' + recipientEmail);
  return { sentCount: 1, fileId: fileId };
}

/**
 * Installable onFormSubmit trigger handler for WaterGuru screenshot uploads.
 *
 * @param {GoogleAppsScript.Events.FormsOnFormSubmit} e Form submit event object.
 */
function onWaterGuruScreenshotSubmit(e) {
  if (!e || !e.response) {
    throw new Error('onWaterGuruScreenshotSubmit() must be triggered by a Google Form submission.');
  }
  return processFormScreenshotResponse(e.response, false);
}

/**
 * Extracts uploaded image file IDs from a FormResponse, runs OCR, and emails the dosing plan.
 *
 * @param {GoogleAppsScript.Forms.FormResponse} formResponse The submitted form response.
 * @param {boolean} isTest If true, avoids persisting state changes.
 * @returns {{sentCount: number, fileCount: number}} Processing summary.
 */
function processFormScreenshotResponse(formResponse, isTest) {
  const recipientEmail =
    (isTest || CONFIG.TEST_MODE) && CONFIG.TEST_RECIPIENT_EMAIL
      ? CONFIG.TEST_RECIPIENT_EMAIL
      : CONFIG.RECIPIENT_EMAIL;
  const fileIds = [];
  const itemResponses = formResponse.getItemResponses();

  for (let i = 0; i < itemResponses.length; i++) {
    const itemResponse = itemResponses[i];
    if (itemResponse.getItem().getType() === FormApp.ItemType.FILE_UPLOAD) {
      const uploaded = itemResponse.getResponse();
      if (Array.isArray(uploaded)) {
        for (let j = 0; j < uploaded.length; j++) {
          if (uploaded[j]) fileIds.push(uploaded[j]);
        }
      }
    }
  }

  if (fileIds.length === 0) {
    console.warn('Form submission contained no uploaded screenshot files.');
    return { sentCount: 0, fileCount: 0 };
  }

  const props = PropertiesService.getScriptProperties();
  const timestamp = formResponse.getTimestamp() || new Date();
  let sentCount = 0;

  for (let i = 0; i < fileIds.length; i++) {
    const fileId = fileIds[i];
    const extractedText = extractTextFromDriveImage(fileId);
    console.log('Extracted ' + extractedText.length + ' characters from screenshot ' + fileId);

    const reading = parseWaterGuruScreenshotOcr(extractedText, {
      id: 'form-' + fileId + '-' + timestamp.getTime(),
      subject: 'WaterGuru App Screenshot',
      timestamp: timestamp,
    });

    if (!reading) {
      console.warn('Could not parse at least 2 core readings from screenshot ' + fileId);
      sendOcrParseFailureEmail(fileId, extractedText, timestamp, recipientEmail);
      continue;
    }

    if (!hasSufficientEmailQuota(recipientEmail, 'processFormScreenshotResponse')) {
      break;
    }

    const persist = !isTest;
    const cyaGuard = updateCyaGuardState(props, reading, persist);
    const seasonState = updateSeasonState(props, reading, persist);
    const suspicion = evaluateReadingSuspicion(props, reading, persist);
    const plan = generateDosingPlan(reading, cyaGuard, seasonState, suspicion);
    if (persist) {
      try {
        logWaterGuruCloudToSheet({ name: reading.subject, measurements: [], alerts: [] }, reading, plan);
      } catch (sheetErr) {
        console.error('Failed to log Form screenshot reading to sheet: ' + sheetErr.message);
      }
    }
    const htmlReport = saveDosingHtmlReportToDrive(reading, plan);

    sendClearWaterDosingEmail_(recipientEmail, reading, plan, htmlReport.webAppUrl);
    sendDosingLinkSms_(reading, plan, htmlReport.webAppUrl, { isTest: isTest });

    sentCount += 1;
    console.log('Sent ClearWater Dosing report from screenshot ' + fileId + ' to ' + recipientEmail);
  }

  return { sentCount: sentCount, fileCount: fileIds.length };
}

/**
 * Normalizes common Drive OCR artifacts from WaterGuru app screenshots.
 *
 * @param {string} rawText Raw OCR text.
 * @returns {string} Cleaned text ready for parsing.
 */
function normalizeOcrText(rawText) {
  if (!rawText) return '';
  return String(rawText)
    .replace(/\r\n/g, '\n')
    .replace(/(\d)\s*[°ºo]\s*([FC])\b/gi, '$1°$2')
    .replace(/(\d)\s*[°º]\b/gi, '$1°')
    .replace(/[ \t]+/g, ' ')
    .replace(/[ \t]*\n[ \t]*/g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

/**
 * Detects whether OCR text came from a Leslie's Pool Water Analysis readout.
 *
 * @param {string} text Normalized OCR text.
 * @returns {boolean} True if text matches a Leslie's readout.
 */
function isLesliesWaterAnalysis(text) {
  if (!text) return false;
  return (
    /\bleslie'?s\b/i.test(text) &&
    /\b(?:water\s*analysis|accublue|water\s*test\s*quality\s*score|free\s*chlorine)\b/i.test(text)
  );
}

/**
 * Extracts the "TEST COMPLETED MM/DD/YY HH:MM AM/PM" timestamp from a Leslie's readout.
 *
 * @param {string} text Normalized OCR text.
 * @param {Date} fallbackDate Fallback date if not found.
 * @returns {Date} Parsed test completion date.
 */
function extractLesliesCompletedDate(text, fallbackDate) {
  const match =
    /\btest\s+completed\s+(\d{1,2})\/(\d{1,2})\/(\d{2,4})(?:\s+(\d{1,2}):(\d{2})\s*(am|pm))?/i.exec(
      text
    );
  if (!match) {
    return fallbackDate instanceof Date ? fallbackDate : new Date();
  }

  const month = parseInt(match[1], 10) - 1;
  const day = parseInt(match[2], 10);
  let year = parseInt(match[3], 10);
  if (year < 100) year += 2000;

  let hours = match[4] ? parseInt(match[4], 10) : 12;
  const minutes = match[5] ? parseInt(match[5], 10) : 0;
  const meridiem = match[6] ? match[6].toLowerCase() : '';
  if (meridiem === 'pm' && hours < 12) hours += 12;
  if (meridiem === 'am' && hours === 12) hours = 0;

  const parsed = new Date(year, month, day, hours, minutes, 0, 0);
  return isNaN(parsed.getTime())
    ? fallbackDate instanceof Date
      ? fallbackDate
      : new Date()
    : parsed;
}

/**
 * Extracts a single chemistry result from a Leslie's Water Analysis table row,
 * handling both pipe-delimited rows and multi-line table cells while skipping
 * the Ideal Range column and recovering missing OCR decimal points on pH (e.g. 81 -> 8.1).
 *
 * @param {string[]} lines Non-empty normalized OCR lines.
 * @param {RegExp} labelRegex Pattern matching the test name.
 * @param {number} min Minimum valid reading.
 * @param {number} max Maximum valid reading.
 * @param {{allowMissingDecimalPh?: boolean}=} options Optional parsing flags.
 * @returns {number|null} Parsed metric value or null.
 */
function extractLesliesMetric(lines, labelRegex, min, max, options) {
  const stopLabelRegex =
    /\b(?:free\s*chlorine|total\s*chlorine|p\s*h|total\s*alkalinity|calcium\s*hardness|cyanuric\s*acid|ir[oa]n|copper|phosphates?|tds)\b/i;

  for (let i = 0; i < lines.length; i++) {
    const labelMatch = labelRegex.exec(lines[i]);
    if (!labelMatch) continue;

    for (let offset = 0; offset <= 4; offset++) {
      const idx = i + offset;
      if (idx >= lines.length) break;
      if (offset > 0 && stopLabelRegex.test(lines[idx])) break;

      let candidate = lines[idx];
      if (offset === 0) {
        candidate = candidate.slice(labelMatch.index + labelMatch[0].length);
      }
      const nextStop = stopLabelRegex.exec(candidate);
      if (nextStop) {
        candidate = candidate.slice(0, nextStop.index);
      }

      // Remove Ideal Range column values (e.g. "1-4 ppm", "7.2-7.8", "80-120 ppm", "Within 0.2 of FAC")
      candidate = candidate
        .replace(
          /\d{1,4}(?:\.\d{1,2})?\s*(?:-|–|—|\bto\b)\s*\d{1,4}(?:\.\d{1,2})?(?:\s*(?:ppm|ppb|mg\/l))?/gi,
          ' '
        )
        .replace(/\bwithin\s+\d+(?:\.\d+)?\s+of\s+\w+/gi, ' ')
        .replace(/[|]/g, ' ');

      if (options && options.allowMissingDecimalPh) {
        candidate = candidate.replace(/\b7\.2\s*(?:-|–|—|\bto\b|\s+)\s*7\.8\b/i, ' ');
      }

      const numMatch = /(-?\d{1,4}(?:\.\d{1,2})?)/.exec(candidate);
      if (!numMatch || !numMatch[1]) continue;

      let num = parseFloat(numMatch[1]);
      if (
        options &&
        options.allowMissingDecimalPh &&
        isFinite(num) &&
        num >= 55 &&
        num <= 95 &&
        Math.floor(num) === num
      ) {
        num = Math.round((num / 10) * 10) / 10;
      }

      const bounded = parseBounded(num, min, max);
      if (bounded !== null) return bounded;
    }
  }
  return null;
}

/**
 * Parses a Leslie's Pool Water Analysis OCR readout into a ClearWater reading object.
 *
 * @param {string} normalizedText Normalized OCR text.
 * @param {{id: string, subject: string, timestamp: Date}} meta Reading metadata.
 * @returns {Object|null} Parsed reading object, or null if fewer than 2 core readings matched.
 */
function parseLesliesWaterAnalysisOcr(normalizedText, meta) {
  const tableStartMatch = /\bTEST\s+IDEAL\s+RANGE\b/i.exec(normalizedText);
  const tableText = (tableStartMatch ? normalizedText.slice(tableStartMatch.index) : normalizedText)
    .replace(/(^|[^a-zA-Z0-9_])[pр]\s*[hн](?=$|[^a-zA-Z0-9_])/gi, '$1pH');

  const lines = tableText
    .split('\n')
    .map(function (line) {
      return line.trim();
    })
    .filter(Boolean);

  const freeChlorine = extractLesliesMetric(lines, /\bfree\s*chlorine\b/i, 0, 30);
  const ph = extractLesliesMetric(lines, /\bp\s*h\b/i, 5.5, 9.5, {
    allowMissingDecimalPh: true,
  });
  const totalAlkalinity = extractLesliesMetric(lines, /\btotal\s*alkalinity\b/i, 0, 400);
  const calciumHardness = extractLesliesMetric(lines, /\bcalcium\s*hardness\b/i, 0, 1200);
  const cyanuricAcid = extractLesliesMetric(lines, /\bcyanuric\s*acid\b/i, 0, 300);

  const coreCount = [
    freeChlorine,
    ph,
    totalAlkalinity,
    calciumHardness,
    cyanuricAcid,
  ].filter(function (v) {
    return v !== null;
  }).length;

  if (coreCount < 2) return null;

  return {
    id: meta.id,
    timestamp: extractLesliesCompletedDate(normalizedText, meta.timestamp),
    subject: meta.subject || "Leslie's Water Analysis",
    source: "Leslie's",
    freeChlorine: freeChlorine,
    ph: ph,
    totalAlkalinity: totalAlkalinity,
    calciumHardness: calciumHardness,
    cyanuricAcid: cyanuricAcid,
    waterTempF: null,
    boratesPpm: null,
    cassetteDaysLeft: null,
    lowFlowDetected: false,
  };
}

/**
 * Extracts readings from side-by-side WaterGuru app UI cards where two labels
 * appear on the same line or on adjacent lines (e.g., "FC" / "Flow OK" / "pH",
 * "Saturation Index" / "Cyanuric Acid (CYA)", or "Total Alkalinity" / "Calcium Hardness").
 *
 * @param {string[]} lines Non-empty normalized OCR lines.
 * @returns {{freeChlorine: number|null, ph: number|null, totalAlkalinity: number|null, calciumHardness: number|null, cyanuricAcid: number|null}}
 */
function extractPairedMetrics(lines) {
  const result = {
    freeChlorine: null,
    ph: null,
    totalAlkalinity: null,
    calciumHardness: null,
    cyanuricAcid: null,
  };

  function extractLineNumbers(line) {
    const cleaned = String(line || '')
      .replace(/\d{1,4}(?:\.\d{1,2})?\s*(?:-|–|—|\bto\b)\s*\d{1,4}(?:\.\d{1,2})?/gi, ' ')
      .replace(/\b\d{1,2}:\d{2,3}\b/g, ' ')
      .replace(/\$\s*\d+(?:\.\d{1,2})?/g, ' ')
      .replace(/\b\d+(?:\.\d+)?\s*(?:hours?|hrs?|mins?|minutes?|days?|weeks?|%)\b/gi, ' ');
    const matches = cleaned.match(/-?\b\d{1,4}(?:\.\d{1,2})?\b/g);
    return matches ? matches.map(Number) : [];
  }

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];

    if (/\bfc\b/i.test(line)) {
      let phLineIdx = /\bph\b/i.test(line) ? i : -1;
      if (phLineIdx === -1) {
        for (let j = i + 1; j <= Math.min(lines.length - 1, i + 3); j++) {
          if (/\bph\b/i.test(lines[j])) {
            phLineIdx = j;
            break;
          }
        }
      }

      if (phLineIdx !== -1) {
        const beforeNums = [];
        for (let k = Math.max(0, i - 5); k < i; k++) {
          const nums = extractLineNumbers(lines[k]);
          for (let n = 0; n < nums.length; n++) {
            if (nums[n] >= 0 && nums[n] <= 30) {
              beforeNums.push(nums[n]);
            }
          }
        }

        if (beforeNums.length >= 2) {
          const pair = beforeNums.slice(-2);
          const fcFirst =
            phLineIdx > i || line.search(/\bfc\b/i) < line.search(/\bph\b/i);
          const rawFc = fcFirst ? pair[0] : pair[1];
          const rawPh = fcFirst ? pair[1] : pair[0];
          if (result.freeChlorine === null) result.freeChlorine = parseBounded(rawFc, 0, 30);
          if (result.ph === null) result.ph = parseBounded(rawPh, 5.5, 9.5);
        }
      }
    }

    const siMatch = /\bsaturation\s*index\b/i.exec(line);
    if (siMatch) {
      let cyaLineIdx = -1;
      let cyaMatch = /\b(?:cyanuric\s*acid|stabilizer|conditioner|cya)\b/i.exec(line);
      if (cyaMatch) {
        cyaLineIdx = i;
      } else {
        for (let j = i + 1; j <= Math.min(lines.length - 1, i + 2); j++) {
          const nextCya = /\b(?:cyanuric\s*acid|stabilizer|conditioner|cya)\b/i.exec(lines[j]);
          if (nextCya) {
            cyaLineIdx = j;
            cyaMatch = nextCya;
            break;
          }
        }
      }

      if (cyaLineIdx !== -1) {
        let hasBetweenNums = false;
        for (let b = i + 1; b < cyaLineIdx; b++) {
          if (extractLineNumbers(lines[b]).length > 0) {
            hasBetweenNums = true;
            break;
          }
        }

        const afterNums = [];
        for (let k = cyaLineIdx + 1; k <= Math.min(lines.length - 1, cyaLineIdx + 4); k++) {
          const nums = extractLineNumbers(lines[k]);
          for (let n = 0; n < nums.length; n++) {
            afterNums.push(nums[n]);
          }
          if (afterNums.length >= (hasBetweenNums ? 1 : 2)) break;
        }

        if (hasBetweenNums && afterNums.length >= 1) {
          if (result.cyanuricAcid === null) result.cyanuricAcid = parseBounded(afterNums[0], 0, 300);
        } else if (!hasBetweenNums && afterNums.length >= 2) {
          const cyaFirst = cyaLineIdx === i && cyaMatch.index < siMatch.index;
          const rawCya = cyaFirst ? afterNums[0] : afterNums[1];
          if (result.cyanuricAcid === null) result.cyanuricAcid = parseBounded(rawCya, 0, 300);
        }
      }
    }

    const taMatch = /\b(?:total\s*alkalinity|alkalinity|ta)\b/i.exec(line);
    if (taMatch) {
      let chLineIdx = -1;
      let chMatch = /\b(?:calcium\s*hardness|water\s*hardness|total\s*hardness|hardness|ch)\b/i.exec(line);
      if (chMatch) {
        chLineIdx = i;
      } else {
        for (let j = i + 1; j <= Math.min(lines.length - 1, i + 2); j++) {
          const nextCh = /\b(?:calcium\s*hardness|water\s*hardness|total\s*hardness|hardness|ch)\b/i.exec(
            lines[j]
          );
          if (nextCh) {
            chLineIdx = j;
            chMatch = nextCh;
            break;
          }
        }
      }

      if (chLineIdx !== -1) {
        const afterNums = [];
        for (let k = chLineIdx + 1; k <= Math.min(lines.length - 1, chLineIdx + 5); k++) {
          const nums = extractLineNumbers(lines[k]);
          for (let n = 0; n < nums.length; n++) {
            afterNums.push(nums[n]);
          }
          if (afterNums.length >= 2) break;
        }

        if (afterNums.length >= 2) {
          const taFirst = chLineIdx > i || taMatch.index < chMatch.index;
          const rawTa = taFirst ? afterNums[0] : afterNums[1];
          const rawCh = taFirst ? afterNums[1] : afterNums[0];
          if (result.totalAlkalinity === null) result.totalAlkalinity = parseBounded(rawTa, 0, 400);
          if (result.calciumHardness === null) result.calciumHardness = parseBounded(rawCh, 0, 1200);
        }
      }
    }
  }

  return result;
}

/**
 * Parses WaterGuru app screenshot OCR text (and Leslie's Pool Water Analysis sheets),
 * falling back to line-proximity heuristics when mobile UI layout separates labels,
 * status badges, and numbers across lines.
 *
 * @param {string} rawText Raw OCR text extracted from the screenshot.
 * @param {{id: string, subject: string, timestamp: Date}} meta Reading metadata.
 * @returns {Object|null} Parsed reading object, or null if fewer than 2 core readings matched.
 */
function parseWaterGuruScreenshotOcr(rawText, meta) {
  const normalized = normalizeOcrText(rawText);
  if (!normalized) return null;

  if (isLesliesWaterAnalysis(normalized)) {
    const lesliesReading = parseLesliesWaterAnalysisOcr(normalized, meta);
    if (lesliesReading) return lesliesReading;
  }

  const base = parseWaterGuruMessage({
    id: meta.id,
    subject: meta.subject,
    from: '',
    date: meta.timestamp,
    textBody: normalized,
    htmlBody: '',
  });

  const lines = normalized
    .split('\n')
    .map(function (line) {
      return line.trim();
    })
    .filter(Boolean);

  const paired = extractPairedMetrics(lines);

  const freeChlorine =
    paired.freeChlorine ??
    (base && base.freeChlorine !== null ? base.freeChlorine : null) ??
    extractMetricNearLabel(lines, /\b(?:free\s*chlorine|free\s*cl|fcl|fc)\b/i, 0, 30, {
      numberPattern: /(\d{1,2}(?:\.\d{1,2})?)/,
    });

  const ph =
    paired.ph ??
    (base && base.ph !== null ? base.ph : null) ??
    extractMetricNearLabel(lines, /\b(?:water\s+|pool\s+)?ph(?:\s+balance)?\b/i, 5.5, 9.5, {
      numberPattern: /(?<![\d.])([5-9](?:\.\d{1,2})?)(?![\d.]|\s*(?:%|am|pm|ppm|mg\/l|°|days?)\b)/i,
    });

  const totalAlkalinity =
    paired.totalAlkalinity ??
    (base && base.totalAlkalinity !== null ? base.totalAlkalinity : null) ??
    extractMetricNearLabel(lines, /\b(?:total\s*alkalinity|alkalinity|ta)\b/i, 0, 400, {
      numberPattern: /(\d{2,3}(?:\.\d)?)/,
    });

  const calciumHardness =
    paired.calciumHardness ??
    (base && base.calciumHardness !== null ? base.calciumHardness : null) ??
    extractMetricNearLabel(lines, /\b(?:calcium\s*hardness|water\s*hardness|total\s*hardness|hardness|ch)\b/i, 0, 1200, {
      numberPattern: /(\d{2,4}(?:\.\d)?)/,
    });

  const cyanuricAcid =
    paired.cyanuricAcid ??
    (base && base.cyanuricAcid !== null ? base.cyanuricAcid : null) ??
    extractMetricNearLabel(lines, /\b(?:cyanuric\s*acid|stabilizer|conditioner|cya)\b/i, 0, 300, {
      numberPattern: /(\d{1,3}(?:\.\d)?)/,
    });

  const waterTempF =
    (base && base.waterTempF !== null ? base.waterTempF : null) ??
    extractScreenshotTempF(lines);

  const boratesPpm =
    (base && base.boratesPpm !== null ? base.boratesPpm : null) ??
    extractMetricNearLabel(lines, /\b(?:borates?|boron|boric\s*acid)\b/i, 0, 120, {
      numberPattern: /(\d{1,3}(?:\.\d)?)/,
    });

  const cassetteDaysLeft =
    (base && base.cassetteDaysLeft !== null ? base.cassetteDaysLeft : null) ??
    extractMetricNearLabel(lines, /\b(?:cassette|cartridge|pads?)\b/i, 0, 180, {
      numberPattern: /(\d{1,3})\s*(?:days?|tests?)/i,
    });

  const lowFlowDetected =
    (base && base.lowFlowDetected) ||
    /\b(?:low|no|insufficient|poor|weak)\s+flow\b|\bflow\s*(?:error|warning|alert|issue|too\s*low)\b/i.test(
      normalized
    );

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

  if (coreCount < 2) return null;

  return {
    id: meta.id,
    timestamp: meta.timestamp instanceof Date ? meta.timestamp : new Date(),
    subject: meta.subject || 'WaterGuru App Screenshot',
    source: 'WaterGuru',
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

/**
 * Searches a small window of lines around a matching label for a bounded numeric reading,
 * ignoring target range expressions (e.g., "7.2 - 7.6").
 *
 * @param {string[]} lines Non-empty OCR lines.
 * @param {RegExp} labelRegex Pattern identifying the metric label.
 * @param {number} min Minimum valid value.
 * @param {number} max Maximum valid value.
 * @param {{numberPattern: RegExp}} options Regex with capture group 1 for the value.
 * @returns {number|null} Parsed value or null.
 */
function extractMetricNearLabel(lines, labelRegex, min, max, options) {
  const offsets = [0, 1, 2, 3, 4, -1, -2, -3];
  const numRx = options.numberPattern;

  for (let i = 0; i < lines.length; i++) {
    if (!labelRegex.test(lines[i])) continue;

    for (let k = 0; k < offsets.length; k++) {
      const idx = i + offsets[k];
      if (idx < 0 || idx >= lines.length) continue;

      let candidate = lines[idx];
      if (offsets[k] === 0) {
        candidate = candidate.replace(labelRegex, ' ');
      }
      if (/^\s*(?:ideal|target|recommended|normal|optimal|range)\b/i.test(candidate)) {
        continue;
      }

      // Strip inline target ranges like "7.2 - 7.6" or "240 to 300" before extracting the reading
      candidate = candidate.replace(
        /\d{1,4}(?:\.\d{1,2})?\s*(?:-|–|—|\bto\b)\s*\d{1,4}(?:\.\d{1,2})?/gi,
        ' '
      );

      const match = numRx.exec(candidate);
      if (match && match[1]) {
        const val = parseBounded(match[1], min, max);
        if (val !== null) return val;
      }
    }
  }
  return null;
}

/**
 * Extracts water temperature in Fahrenheit from OCR lines near temperature labels,
 * "Pool <temp>°" headers, or standalone degree symbols.
 *
 * @param {string[]} lines Non-empty OCR lines.
 * @returns {number|null} Temperature in °F or null.
 */
function extractScreenshotTempF(lines) {
  const fNearLabel = extractMetricNearLabel(
    lines,
    /\b(?:water\s*temp(?:erature)?|pool\s*temp(?:erature)?|temp(?:erature)?)\b/i,
    32,
    115,
    { numberPattern: /(\d{2,3}(?:\.\d)?)\s*°?\s*f?\b/i }
  );
  if (fNearLabel !== null) return fNearLabel;

  const cNearLabel = extractMetricNearLabel(
    lines,
    /\b(?:water\s*temp(?:erature)?|pool\s*temp(?:erature)?|temp(?:erature)?)\b/i,
    1,
    46,
    { numberPattern: /(\d{1,2}(?:\.\d)?)\s*°\s*c\b/i }
  );
  if (cNearLabel !== null) return Math.round(((cNearLabel * 9) / 5 + 32) * 10) / 10;

  for (let i = 0; i < lines.length; i++) {
    const poolInline = /\bpool\s+(\d{2,3}(?:\.\d)?)\s*°(?:\s*f\b|(?![a-z0-9]))/i.exec(lines[i]);
    if (poolInline && poolInline[1]) {
      const val = parseBounded(poolInline[1], 32, 115);
      if (val !== null) return val;
    }
    if (/^pool$/i.test(lines[i]) && i + 1 < lines.length) {
      const nextDeg = /^(\d{2,3}(?:\.\d)?)\s*°(?:\s*f\b|(?![a-z0-9]))$/i.exec(lines[i + 1]);
      if (nextDeg && nextDeg[1]) {
        const val = parseBounded(nextDeg[1], 32, 115);
        if (val !== null) return val;
      }
    }
  }

  for (let i = 0; i < lines.length; i++) {
    const degMatch = /\b(\d{2,3}(?:\.\d)?)\s*°(?:\s*f\b|(?![a-z0-9]))/i.exec(lines[i]);
    if (degMatch && degMatch[1]) {
      const val = parseBounded(degMatch[1], 32, 115);
      if (val !== null) return val;
    }
  }
  return null;
}

/**
 * Uses Drive API v3 to convert an image file into a temporary Google Doc with OCR,
 * reads the extracted text, and moves the temporary doc to Trash.
 *
 * @param {string} fileId Drive file ID of the uploaded screenshot.
 * @returns {string} Extracted OCR text.
 */
function extractTextFromDriveImage(fileId) {
  let ocrDocId = null;
  try {
    const ocrDoc = Drive.Files.copy(
      {
        name: 'ClearWater_OCR_Temp_' + Date.now(),
        mimeType: MimeType.GOOGLE_DOCS,
      },
      fileId,
      { ocrLanguage: 'en' }
    );
    ocrDocId = ocrDoc.id;
    const doc = DocumentApp.openById(ocrDocId);
    return doc.getBody().getText() || '';
  } finally {
    if (ocrDocId) {
      try {
        DriveApp.getFileById(ocrDocId).setTrashed(true);
      } catch (cleanupErr) {
        console.warn('Could not trash temporary OCR doc ' + ocrDocId + ': ' + cleanupErr.message);
      }
    }
  }
}
