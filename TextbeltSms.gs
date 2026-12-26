/**
 * ClearWater Dosing — Textbelt SMS Sender
 *
 * Sends the ClearWater Dosing Safari Web App link via the Textbelt SMS API.
 */

const TEXTBELT_BASE_URL = 'https://textbelt.com/';
const TEXTBELT_ENDPOINT = 'text';

// [ACTION_REQUIRED]: Update with the recipient phone number
const TEXTBELT_TO_NUMBER = 'INSERT_PHONE_NUMBER_HERE';

/**
 * Sends the ClearWater Dosing Web App link via Textbelt SMS.
 * Reads TEXTBELT_API_KEY from Script Properties and recipient number(s) from
 * Script Properties (TEXTBELT_TO_NUMBER, or TEXTBELT_TEST_TO_NUMBER when
 * CONFIG.TEST_MODE or options.isTest is true) or the TEXTBELT_TO_NUMBER fallback constant.
 *
 * @param {Object} reading Parsed reading object.
 * @param {Object} plan Calculated dosing plan.
 * @param {string|null} webAppUrl Deployed Safari Web App URL.
 * @param {{isTest?: boolean}=} options Optional settings.
 * @returns {{sentCount: number, skippedReason?: string}} SMS send summary.
 */
// ⚠️ Sends SMS messages via Textbelt's external API - verify recipient numbers and message content.
function sendDosingLinkViaTextbelt_(reading, plan, webAppUrl, options) {
  if (!webAppUrl) {
    console.warn('Skipping Textbelt SMS: Web App URL is not available yet.');
    return { sentCount: 0, skippedReason: 'missing_web_app_url' };
  }

  const props = PropertiesService.getScriptProperties();
  const apiKey = String(props.getProperty('TEXTBELT_API_KEY') || '').trim();
  if (!apiKey) {
    console.warn('Skipping Textbelt SMS: set TEXTBELT_API_KEY in Script Properties.');
    return { sentCount: 0, skippedReason: 'missing_api_key' };
  }

  const isTest = Boolean(CONFIG.TEST_MODE || (options && options.isTest));
  const propTo = String(
    isTest
      ? props.getProperty('TEXTBELT_TEST_TO_NUMBERTEXTBELT_TEST_TO_NUMBER') || ''
      : props.getProperty('TEXTBELT_TO_NUMBER') || ''
  ).trim();
  const fallbackTo =
    !isTest && TEXTBELT_TO_NUMBER && TEXTBELT_TO_NUMBER !== 'INSERT_PHONE_NUMBER_HERE'
      ? String(TEXTBELT_TO_NUMBER).trim()
      : '';
  const rawTo = propTo || fallbackTo;

  if (isTest && !rawTo) {
    console.warn(
      'Skipping Textbelt SMS in test mode: set TEXTBELT_TEST_TO_NUMBER in Script Properties.'
    );
    return { sentCount: 0, skippedReason: 'missing_textbelt_test_number' };
  }

  if (!rawTo) {
    console.warn(
      'Skipping Textbelt SMS: set TEXTBELT_TO_NUMBER in the script or in Script Properties.'
    );
    return { sentCount: 0, skippedReason: 'missing_recipient_number' };
  }

  const toNumbers = rawTo
    .split(',')
    .map(function (num) {
      return num.trim();
    })
    .filter(Boolean);

  if (toNumbers.length === 0) {
    console.warn('Skipping Textbelt SMS: no valid recipient phone numbers found.');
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
      const result = sendTextbeltSms_(toNumbers[i], smsBody, apiKey);
      console.log(
        'Textbelt SMS sent (textId: ' +
          result.textId +
          ', quotaRemaining: ' +
          result.quotaRemaining +
          ').'
      );
      sentCount += 1;
    } catch (err) {
      console.error('Failed to send Textbelt SMS to ' + toNumbers[i] + ': ' + err.message);
    }
  }

  console.log('Textbelt SMS complete. Sent: ' + sentCount + ' of ' + toNumbers.length + '.');
  return { sentCount: sentCount };
}

/**
 * Posts a single SMS message to the Textbelt REST API with retry/backoff for rate limits.
 *
 * @param {string} phone Recipient phone number (10-digit US/Canada or E.164 format).
 * @param {string} message SMS message body.
 * @param {string} apiKey Textbelt API key.
 * @returns {Object} Parsed Textbelt JSON response.
 */
function sendTextbeltSms_(phone, message, apiKey) {
  const url = TEXTBELT_BASE_URL + TEXTBELT_ENDPOINT;
  const options = {
    method: 'post',
    payload: {
      phone: phone,
      message: message,
      key: apiKey,
    },
    muteHttpExceptions: true,
  };

  for (let attempt = 1; attempt <= 3; attempt++) {
    const response = UrlFetchApp.fetch(url, options);
    const code = response.getResponseCode();
    const content = response.getContentText();

    if (code >= 200 && code < 300) {
      const parsed = JSON.parse(content);
      if (!parsed.success) {
        throw new Error('Textbelt error: ' + (parsed.error || content));
      }
      return parsed;
    }

    if (code === 429) {
      const retryAfter = Number(response.getHeaders()['Retry-After']) || attempt * 2;
      console.warn('Textbelt rate limited (429). Retrying in ' + retryAfter + 's...');
      Utilities.sleep(retryAfter * 1000);
      continue;
    }

    if (code >= 400 && code < 500) {
      throw new Error('Textbelt API error ' + code + ': ' + content);
    }

    console.warn('Textbelt attempt ' + attempt + ' failed with status ' + code + '. Retrying...');
    Utilities.sleep(Math.pow(2, attempt) * 1000);
  }

  throw new Error('Textbelt SMS failed after 3 attempts.');
}

/**
 * Manual test helper: sends the latest ClearWater Dosing Safari Web App link
 * via Textbelt SMS.
 *
 * @returns {{sentCount: number, skippedReason?: string}} SMS send summary.
 */
function testTextbeltSms() {
  const webAppUrl = getLatestWebAppReportLink();
  if (!webAppUrl) {
    throw new Error('Deploy the project as a Web App first so a report URL exists.');
  }
  return sendDosingLinkViaTextbelt_(
    { timestamp: new Date() },
    { recommendations: [], isPhMissing: false, suspicion: { isSuspicious: false } },
    webAppUrl,
    { isTest: true }
  );
}

/**
 * Manual helper: checks which Textbelt Script Properties are present vs. missing
 * or empty without printing any secret values.
 *
 * @returns {{missing: string[], present: string[]}} Key status summary.
 */
function checkTextbeltProperties() {
  const keys = [
    'TEXTBELT_API_KEY',
    'TEXTBELT_TO_NUMBER',
    'TEXTBELT_TEST_TO_NUMBER',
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
    console.warn('Missing or empty Textbelt Script Properties: ' + missing.join(', '));
  } else {
    console.log('All Textbelt Script Properties are set.');
  }

  if (present.length > 0) {
    console.log('Configured Textbelt Script Properties: ' + present.join(', '));
  }

  return { missing: missing, present: present };
}
