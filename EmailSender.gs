/**
 * ClearWater Dosing — Email Report Formatter & Sender
 *
 * Formats HTML and plain-text ClearWater Dosing reports, checks daily MailApp
 * quota, and sends dosing and OCR failure emails via GmailApp.
 */

/**
 * Logs the remaining daily email quota and returns whether enough quota
 * remains to send to all recipients in recipientEmail.
 *
 * @param {string} recipientEmail Comma-separated recipient email address(es).
 * @param {string=} contextLabel Optional label for execution log clarity.
 * @returns {boolean} True if remaining quota is sufficient to send.
 */
function hasSufficientEmailQuota(recipientEmail, contextLabel) {
  const needed = String(recipientEmail || '')
    .split(',')
    .map(function (addr) {
      return addr.trim();
    })
    .filter(Boolean).length;
  const required = Math.max(1, needed);
  const remaining = MailApp.getRemainingDailyQuota();
  const label = contextLabel ? ' [' + contextLabel + ']' : '';

  console.log(
    'Email quota' + label + ': ' + remaining + ' remaining, ' + required + ' needed.'
  );

  if (remaining < required) {
    console.warn(
      'Skipping email send' +
        label +
        ': daily quota too low (' +
        remaining +
        ' remaining, ' +
        required +
        ' needed).'
    );
    return false;
  }
  return true;
}

/**
 * Manual helper: logs the current remaining daily email quota to the execution log.
 *
 * @returns {number} Remaining daily email recipient quota.
 */
function checkEmailQuota() {
  const remaining = MailApp.getRemainingDailyQuota();
  console.log('Remaining daily email quota: ' + remaining);
  return remaining;
}

/**
 * Formats and sends a ClearWater Dosing report email via GmailApp.
 *
 * @param {string} recipientEmail Comma-separated recipient email address(es).
 * @param {Object} reading Parsed reading object.
 * @param {Object} plan Calculated dosing plan.
 * @param {string|null} webAppUrl Deployed Safari Web App URL.
 */
function sendClearWaterDosingEmail_(recipientEmail, reading, plan, webAppUrl) {
  const targetEmail =
    CONFIG.TEST_MODE && CONFIG.TEST_RECIPIENT_EMAIL
      ? CONFIG.TEST_RECIPIENT_EMAIL
      : recipientEmail;
  const email = formatClearWaterEmail(reading, plan, webAppUrl);
  GmailApp.sendEmail(targetEmail, email.subject, email.plainBody, {
    htmlBody: email.htmlBody,
    name: 'ClearWater Dosing',
  });
}

/**
 * Notifies the recipient if OCR text could not be parsed into a valid WaterGuru reading.
 *
 * @param {string} fileId Drive file ID of the screenshot.
 * @param {string} extractedText Raw text extracted via OCR.
 * @param {Date} timestamp Submission timestamp.
 * @param {string=} recipientEmail Optional override recipient address.
 */
function sendOcrParseFailureEmail(fileId, extractedText, timestamp, recipientEmail) {
  const targetEmail =
    CONFIG.TEST_MODE && CONFIG.TEST_RECIPIENT_EMAIL
      ? CONFIG.TEST_RECIPIENT_EMAIL
      : recipientEmail || CONFIG.RECIPIENT_EMAIL;
  if (!hasSufficientEmailQuota(targetEmail, 'sendOcrParseFailureEmail')) {
    return;
  }

  const timeStr = Utilities.formatDate(
    timestamp,
    Session.getScriptTimeZone(),
    'MMM d, yyyy · h:mm a z'
  );
  const subject = 'ClearWater Dosing — Could Not Read WaterGuru Screenshot';
  const body =
    'A WaterGuru screenshot was submitted at ' +
    timeStr +
    ', but fewer than 2 pool readings could be parsed from the image.\n\n' +
    'Screenshot Drive File ID: ' +
    fileId +
    '\n\n' +
    'Extracted OCR Text:\n' +
    (extractedText || '(No text detected)');

  GmailApp.sendEmail(targetEmail, subject, body, {
    name: 'ClearWater Dosing',
  });
}

function escapeHtml(str) {
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function buildRangeBarHtml_(value, scaleMin, scaleMax, greenMin, greenMax, isPaused) {
  if (value === null || value === undefined || isNaN(value)) return '';
  const span = Math.max(0.001, scaleMax - scaleMin);
  const clampPct = function (v) {
    return Math.max(0, Math.min(100, ((v - scaleMin) / span) * 100));
  };
  const leftRedPct = Math.round(clampPct(greenMin) * 10) / 10;
  const greenWidthPct = Math.round((clampPct(greenMax) - clampPct(greenMin)) * 10) / 10;
  const rightRedPct = Math.max(0, Math.round((100 - leftRedPct - greenWidthPct) * 10) / 10);
  const markerPct = Math.max(2, Math.min(98, Math.round(clampPct(value) * 10) / 10));
  const arrowRightPct = Math.max(0, Math.round((100 - markerPct) * 10) / 10);

  const trackBg = isPaused ? '#E2E8F0' : '#FECACA';
  const greenBg = isPaused ? '#94A3B8' : '#4ADE80';
  const arrowColor = isPaused ? '#64748B' : '#0F172A';

  return (
    '<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="border-collapse:collapse;margin-top:4px;">' +
      '<tr>' +
        '<td style="width:' + markerPct + '%;text-align:right;padding:0;line-height:11px;font-size:11px;color:' + arrowColor + ';">&#9660;</td>' +
        '<td style="width:' + arrowRightPct + '%;padding:0;line-height:11px;font-size:1px;">&nbsp;</td>' +
      '</tr>' +
    '</table>' +
    '<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="border-collapse:collapse;height:8px;border-radius:4px;overflow:hidden;">' +
      '<tr style="height:8px;">' +
        (leftRedPct > 0 ? '<td style="width:' + leftRedPct + '%;height:8px;background:' + trackBg + ';padding:0;font-size:1px;line-height:8px;">&nbsp;</td>' : '') +
        (greenWidthPct > 0 ? '<td style="width:' + greenWidthPct + '%;height:8px;background:' + greenBg + ';padding:0;font-size:1px;line-height:8px;">&nbsp;</td>' : '') +
        (rightRedPct > 0 ? '<td style="width:' + rightRedPct + '%;height:8px;background:' + trackBg + ';padding:0;font-size:1px;line-height:8px;">&nbsp;</td>' : '') +
      '</tr>' +
    '</table>'
  );
}

function buildEmailReportHtml_(reading, plan, webAppUrl) {
  const sourceLabel = reading.source || 'WaterGuru';
  const emailTimestampStr = Utilities.formatDate(
    reading.timestamp,
    Session.getScriptTimeZone(),
    'MMM d, yyyy · h:mm a z'
  );
  const isSuspicious = Boolean(plan.suspicion && plan.suspicion.isSuspicious);
  const seasonTransitionText = formatSeasonTransition(plan.seasonState);

  const htmlSuspiciousBanner = isSuspicious
    ? '<div style="background:#FEF2F2;border:2px solid #DC2626;color:#991B1B;border-radius:8px;padding:12px 14px;margin-bottom:14px;">' +
      '<div style="font-size:13px;font-weight:700;margin-bottom:4px;">SUSPICIOUS DATA — VERIFY BEFORE DOSING</div>' +
      '<div style="font-size:12px;margin-bottom:6px;">WaterGuru may have reported a bad reading (e.g., due to low flow). Double-check with a WaterGuru test before adding chemicals:</div>' +
      '<ul style="margin:0;padding-left:18px;font-size:12px;line-height:1.5;">' +
      plan.suspicion.reasons
        .map(function (reason) {
          return '<li>' + escapeHtml(reason) + '</li>';
        })
        .join('') +
      '</ul></div>'
    : '';

  const htmlDriveReportCard = webAppUrl
    ? '<div style="border:1px solid #BAE6FD;border-radius:8px;padding:12px 14px;margin-bottom:14px;background:#F0F9FF;">' +
      '<div style="font-size:13px;font-weight:700;color:#0369A1;margin-bottom:8px;">ClearWater Dosing Web App</div>' +
      '<a href="' +
      escapeHtml(webAppUrl) +
      '" style="display:inline-block;background:#0369A1;color:#FFFFFF;font-size:12px;font-weight:700;text-decoration:none;padding:8px 14px;border-radius:6px;margin-bottom:4px;">Open ClearWater Dosing Webpage</a>' +
      '</div>'
    : '';

  const htmlRetestCard = isSuspicious
    ? '<div style="border:2px solid #DC2626;border-radius:8px;padding:12px 14px;margin-bottom:14px;background:#FFFFFF;">' +
      '<div style="font-size:13px;font-weight:700;color:#B91C1C;margin-bottom:6px;">Retest WaterGuru (If Needed)</div>' +
      '<div style="font-size:12px;line-height:1.5;color:#B91C1C;margin-bottom:10px;">If a reading looks off or you run a new test in the WaterGuru app, take a screenshot of the updated results and upload it to generate a fresh report:</div>' +
      '<a href="' +
      escapeHtml(WATERGURU_UPLOAD_FORM_URL) +
      '" style="display:inline-block;background:#DC2626;color:#FFFFFF;font-size:12px;font-weight:700;text-decoration:none;padding:8px 14px;border-radius:6px;">Upload WaterGuru or Leslie\'s Screenshot</a></div>'
    : '<div style="border:none;border-radius:8px;padding:12px 14px;margin-top:12px;background:#FFFFFF;">' +
      '<div style="font-size:13px;font-weight:700;color:#0F172A;margin-bottom:6px;">Retest WaterGuru (If Needed)</div>' +
      '<div style="font-size:12px;line-height:1.5;color:#334155;margin-bottom:10px;">If a reading looks off or you run a new test in the WaterGuru app, take a screenshot of the updated results and upload it to generate a fresh report:</div>' +
      '<a href="' +
      escapeHtml(WATERGURU_UPLOAD_FORM_URL) +
      '" style="display:inline-block;background:#0369A1;color:#FFFFFF;font-size:12px;font-weight:700;text-decoration:none;padding:8px 14px;border-radius:6px;">Upload WaterGuru or Leslie\'s Screenshot</a></div>';

  const htmlSteps =
    plan.recommendations.length === 0
      ? '<div style="background:#DCFCE7;border:2px solid #16A34A;color:#14532D;border-radius:8px;padding:14px 16px;margin-bottom:10px;text-align:center;">' +
        '<div style="font-size:42px;font-weight:700;line-height:1.08;letter-spacing:0.03em;text-transform:uppercase;color:#15803D;margin-bottom:6px;">Pool Balanced</div>' +
        '<div style="font-size:13px;font-weight:400;color:#14532D;">No chemical additions needed today.</div>' +
        '</div>'
      : plan.recommendations
          .map(function (r, idx) {
            return (
              '<div style="border:1px solid #E2E8F0;border-radius:8px;padding:12px 14px;margin-bottom:10px;background:#FFFFFF;">' +
              '<div style="font-size:12px;color:#475569;font-weight:600;">Step ' +
              (idx + 1) +
              ' · ' +
              escapeHtml(r.parameter) +
              ' (' +
              escapeHtml(r.detail) +
              ')</div>' +
              '<div style="font-size:15px;font-weight:700;color:#0F172A;margin-top:4px;">' +
              escapeHtml(r.chemical) +
              ' — <span style="color:#0369A1;">' +
              escapeHtml(r.amount) +
              '</span></div>' +
              '<div style="font-size:13px;color:#334155;margin-top:6px;line-height:1.5;">' +
              escapeHtml(r.instructions) +
              '</div></div>'
            );
          })
          .join('');

  const htmlNotices = plan.safetyNotices
    .map(function (n) {
      const isAlert = /^SUSPICIOUS|^MISSING|^CRITICAL|^COLD-WATER (CYA|CH) SAFEGUARD/.test(n);
      const bg = isAlert ? '#FEF2F2' : '#F0F9FF';
      const border = isAlert ? '#FECACA' : '#BAE6FD';
      const color = isAlert ? '#991B1B' : '#075985';
      return (
        '<div style="background:' +
        bg +
        ';border:1px solid ' +
        border +
        ';color:' +
        color +
        ';border-radius:8px;padding:10px 12px;margin-bottom:8px;font-size:12px;line-height:1.5;">' +
        escapeHtml(n) +
        '</div>'
      );
    })
    .join('');

  const isSummerSeasonActive = plan.season === 'Summer';

  const fcBarHtml = buildRangeBarHtml_(
    reading.freeChlorine,
    0,
    isSummerSeasonActive ? 6.0 : 5.0,
    isSummerSeasonActive ? CONFIG.TARGETS.fcSummerMin : CONFIG.TARGETS.fcWinterMin,
    isSummerSeasonActive ? CONFIG.TARGETS.fcSummerMax : CONFIG.TARGETS.fcWinterMax,
    false
  );
  const phBarHtml = buildRangeBarHtml_(
    reading.ph,
    6.8,
    8.4,
    CONFIG.TARGETS.phMin,
    CONFIG.TARGETS.phMax,
    false
  );
  const taBarHtml = buildRangeBarHtml_(
    plan.carbonateAlk,
    40,
    150,
    CONFIG.TARGETS.taMin,
    CONFIG.TARGETS.taMax,
    false
  );
  const chBarHtml = buildRangeBarHtml_(
    reading.calciumHardness,
    120,
    400,
    CONFIG.TARGETS.chMin,
    CONFIG.TARGETS.chMax,
    Boolean(plan.chColdDriftPaused)
  );
  const cyaBarHtml = buildRangeBarHtml_(
    reading.cyanuricAcid,
    0,
    80,
    CONFIG.TARGETS.cyaMin,
    CONFIG.TARGETS.cyaMax,
    Boolean(plan.cyaGuard && plan.cyaGuard.isPaused)
  );
  const lsiBarHtml = buildRangeBarHtml_(plan.currentLsi, -0.8, 0.8, -0.3, 0.3, false);
  const tempBarHtml = buildRangeBarHtml_(
    reading.waterTempF,
    40,
    95,
    COLD_TRIGGER_F,
    SEASON_SUMMER_MIN_TEMP_F,
    false
  );

  const renderMetricRow = function (
    label,
    targetSubtext,
    valueText,
    valueSubtext,
    barHtml,
    isMissing,
    isLast
  ) {
    const rowBg = isMissing ? '#FEF2F2' : '#FFFFFF';
    const labelColor = isMissing ? '#B91C1C' : '#475569';
    const labelWeight = isMissing ? '700' : '600';
    const subColor = isMissing ? '#B91C1C' : '#64748B';
    const valColor = isMissing ? '#B91C1C' : '#0F172A';
    const borderStyle = isLast ? '' : 'border-bottom:1px solid #E2E8F0;';

    return (
      '<div style="padding:10px 12px;background:' +
      rowBg +
      ';' +
      borderStyle +
      '">' +
      '<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="border-collapse:collapse;">' +
      '<tr>' +
      '<td style="vertical-align:top;color:' +
      labelColor +
      ';font-weight:' +
      labelWeight +
      ';font-size:13px;">' +
      label +
      (targetSubtext
        ? '<div style="font-size:11px;font-weight:400;color:' +
          subColor +
          ';margin-top:2px;">' +
          targetSubtext +
          '</div>'
        : '') +
      '</td>' +
      '<td style="vertical-align:top;text-align:right;font-weight:700;font-size:13px;color:' +
      valColor +
      ';">' +
      valueText +
      (valueSubtext
        ? '<div style="font-size:11px;font-weight:400;color:' +
          subColor +
          ';margin-top:2px;">' +
          valueSubtext +
          '</div>'
        : '') +
      '</td>' +
      '</tr>' +
      '</table>' +
      barHtml +
      '</div>'
    );
  };

  const readingsHtml =
    '<div style="margin:14px 0;background:#FFFFFF;border:1px solid #E2E8F0;border-radius:8px;overflow:hidden;">' +
    renderMetricRow(
      'Free Chlorine',
      'Target: ' + escapeHtml(plan.fcTarget),
      reading.freeChlorine !== null ? reading.freeChlorine + ' ppm' : 'Not reported',
      '',
      fcBarHtml,
      reading.freeChlorine === null,
      false
    ) +
    renderMetricRow(
      'pH Balance',
      'Target: ' +
        CONFIG.TARGETS.phMin +
        '–' +
        CONFIG.TARGETS.phMax +
        ' (ideal ' +
        CONFIG.TARGETS.phIdeal +
        ')',
      reading.ph !== null ? String(reading.ph) : 'MISSING — Safety Block',
      '',
      phBarHtml,
      plan.isPhMissing,
      false
    ) +
    renderMetricRow(
      'Total Alkalinity',
      'Carb Alk Target: ' +
        CONFIG.TARGETS.taMin +
        '–' +
        CONFIG.TARGETS.taMax +
        ' ppm (ideal ' +
        CONFIG.TARGETS.taIdeal +
        ')',
      reading.totalAlkalinity !== null ? reading.totalAlkalinity + ' ppm' : 'Not reported',
      reading.totalAlkalinity !== null ? 'Carb Alk ' + plan.carbonateAlk + ' ppm' : '',
      taBarHtml,
      reading.totalAlkalinity === null,
      false
    ) +
    renderMetricRow(
      'Calcium Hardness',
      'Target: ' +
        CONFIG.TARGETS.chMin +
        '–' +
        CONFIG.TARGETS.chMax +
        ' ppm (ideal ' +
        CONFIG.TARGETS.chIdeal +
        ')',
      reading.calciumHardness !== null
        ? reading.calciumHardness + ' ppm' + (plan.chColdDriftPaused ? ' (Paused)' : '')
        : 'Not reported',
      '',
      chBarHtml,
      reading.calciumHardness === null,
      false
    ) +
    renderMetricRow(
      'Cyanuric Acid (CYA)',
      'Target: ' +
        CONFIG.TARGETS.cyaMin +
        '–' +
        CONFIG.TARGETS.cyaMax +
        ' ppm (ideal ' +
        CONFIG.TARGETS.cyaIdeal +
        ')',
      reading.cyanuricAcid !== null
        ? reading.cyanuricAcid + ' ppm' + (plan.cyaGuard.isPaused ? ' (Paused)' : '')
        : 'Not reported',
      '',
      cyaBarHtml,
      reading.cyanuricAcid === null,
      false
    ) +
    renderMetricRow(
      'Water Temperature',
      'Cold Guard: <' + COLD_TRIGGER_F + '°F · Summer Mode: ≥' + SEASON_SUMMER_MIN_TEMP_F + '°F',
      reading.waterTempF !== null ? reading.waterTempF + '°F' : 'Not reported',
      '',
      tempBarHtml,
      reading.waterTempF === null,
      false
    ) +
    renderMetricRow(
      'LSI',
      'Target: -0.30 to +0.30',
      plan.currentLsi !== null
        ? (plan.currentLsi >= 0 ? '+' : '') + plan.currentLsi.toFixed(2)
        : 'Incomplete',
      '',
      lsiBarHtml,
      false,
      true
    ) +
    '</div>';

  return (
    '<div style="font-family:-apple-system,BlinkMacSystemFont,Segoe UI,Roboto,sans-serif;max-width:640px;margin:0 auto;color:#0F172A;">' +
    '<div style="background:' +
    (isSuspicious ? '#991B1B' : '#0369A1') +
    ';color:#FFFFFF;padding:16px 20px;border-radius:10px 10px 0 0;">' +
    '<div style="font-size:16px;font-weight:700;">ClearWater Dosing Report</div>' +
    (isSuspicious
      ? '<div style="margin-top:6px;"><span style="display:inline-block;background:#FEE2E2;color:#991B1B;font-size:11px;font-weight:700;padding:2px 8px;border-radius:4px;white-space:nowrap;">SUSPICIOUS DATA</span></div>'
      : '') +
    '<div style="font-size:12px;opacity:0.9;margin-top:2px;">' +
    escapeHtml(CONFIG.POOL_NAME) +
    ' · ' +
    CONFIG.VOLUME_GALLONS.toLocaleString() +
    ' gal · Uniform Depth · Ozone + UV · ' +
    plan.effectiveBorates +
    ' ppm Borates · ' +
    escapeHtml(plan.season) +
    ' Season' +
    (seasonTransitionText ? ' · ' + escapeHtml(seasonTransitionText) : '') +
    '</div>' +
    '<div style="margin-top:6px;padding-top:6px;border-top:1px solid rgba(255,255,255,0.25);font-size:12px;font-weight:600;">' +
    escapeHtml(sourceLabel) +
    ': ' +
    escapeHtml(emailTimestampStr) +
    '</div></div>' +
    '<div style="border:1px solid #E2E8F0;border-top:none;padding:18px 20px;border-radius:0 0 10px 10px;background:#F8FAFC;">' +
    htmlSuspiciousBanner +
    htmlDriveReportCard +
    (isSuspicious ? htmlRetestCard : '') +
    '<div style="font-size:13px;font-weight:700;color:#0F172A;margin:0 0 8px;">Recommended Dosing Plan (' +
    escapeHtml(plan.season) +
    ')</div>' +
    htmlSteps +
    readingsHtml +
    htmlNotices +
    (isSuspicious ? '' : htmlRetestCard) +
    '</div></div>'
  );
}

function formatClearWaterEmail(reading, plan, webAppUrl) {
  const sourceLabel = reading.source || 'WaterGuru';
  const emailTimestampStr = Utilities.formatDate(
    reading.timestamp,
    Session.getScriptTimeZone(),
    'MMM d, yyyy · h:mm a z'
  );
  const dateStr = reading.timestamp.toLocaleDateString('en-US', {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
  });
  const count = plan.recommendations.length;
  const isSuspicious = Boolean(plan.suspicion && plan.suspicion.isSuspicious);
  const subject =
    (isSuspicious ? '[SUSPICIOUS DATA] ' : '') +
    'ClearWater Dosing — ' +
    CONFIG.POOL_NAME +
    ' (' +
    dateStr +
    '): ' +
    (plan.isPhMissing
      ? 'pH Missing (Acid Blocked)'
      : count === 0
        ? 'Balanced'
        : count + (count === 1 ? ' Dose' : ' Doses'));

  const seasonTransitionText = formatSeasonTransition(plan.seasonState);

  const lines = [
    'CLEARWATER DOSING — AUTOMATED WATERGURU REPORT',
    'Pool: ' +
      CONFIG.POOL_NAME +
      ' | ' +
      CONFIG.VOLUME_GALLONS.toLocaleString() +
      ' gal | Uniform Depth | ' +
      (CONFIG.HAS_OZONE && CONFIG.HAS_UV ? 'Ozone + UV | ' : '') +
      plan.effectiveBorates +
      ' ppm Borates',
    sourceLabel + ': ' + emailTimestampStr,
    'Season: ' + plan.season + (seasonTransitionText ? ' (' + seasonTransitionText + ')' : ''),
    '',
  ];

  if (webAppUrl) {
    lines.push('OPEN CLEARWATER DOSING WEBPAGE');
    lines.push(webAppUrl);
    lines.push('');
  }

  const retestPlainLines = [
    'RETEST WATERGURU (IF NEEDED)',
    'If a reading looks off or you run a new test in the WaterGuru app, take a screenshot of the updated results and upload it here to generate a fresh report:',
    WATERGURU_UPLOAD_FORM_URL,
    '',
  ];

  if (isSuspicious) {
    lines.push('*** SUSPICIOUS READING DETECTED — VERIFY WITH MANUAL TEST BEFORE DOSING ***');
    for (let i = 0; i < plan.suspicion.reasons.length; i++) {
      lines.push('* ' + plan.suspicion.reasons[i]);
    }
    lines.push('');
    Array.prototype.push.apply(lines, retestPlainLines);
  }

  lines.push('RECOMMENDED DOSING PLAN (' + plan.season + ')');

  if (plan.recommendations.length === 0) {
    lines.push('No chemical additions needed today.');
  } else {
    for (let i = 0; i < plan.recommendations.length; i++) {
      const r = plan.recommendations[i];
      lines.push(
        'Step ' +
          (i + 1) +
          ' — ' +
          r.parameter +
          ' (' +
          r.detail +
          '): ' +
          r.chemical +
          ' -> ' +
          r.amount
      );
      lines.push('  Instructions: ' + r.instructions);
    }
  }

  lines.push(
    '',
    'CURRENT READINGS',
    '- Free Chlorine: ' +
      (reading.freeChlorine !== null ? reading.freeChlorine + ' ppm' : 'Not reported') +
      ' [Target: ' +
      plan.fcTarget +
      ']',
    '- pH Balance: ' +
      (reading.ph !== null ? String(reading.ph) : 'MISSING — Safety Block Active') +
      ' [Target: ' +
      CONFIG.TARGETS.phMin +
      '–' +
      CONFIG.TARGETS.phMax +
      ' (ideal ' +
      CONFIG.TARGETS.phIdeal +
      ')]',
    '- Total Alkalinity: ' +
      (reading.totalAlkalinity !== null
        ? reading.totalAlkalinity +
          ' ppm (Carbonate Alk: ' +
          plan.carbonateAlk +
          ' ppm after -' +
          plan.borateDeduction +
          ' ppm borate buffer)'
        : 'Not reported') +
      ' [Target: ' +
      CONFIG.TARGETS.taMin +
      '–' +
      CONFIG.TARGETS.taMax +
      ' ppm (ideal ' +
      CONFIG.TARGETS.taIdeal +
      ')]',
    '- Calcium Hardness: ' +
      (reading.calciumHardness !== null ? reading.calciumHardness + ' ppm' : 'Not reported') +
      (plan.chColdDriftPaused ? ' [Cold-Water Safeguard Active]' : '') +
      ' [Target: ' +
      CONFIG.TARGETS.chMin +
      '–' +
      CONFIG.TARGETS.chMax +
      ' ppm (ideal ' +
      CONFIG.TARGETS.chIdeal +
      ')]',
    '- Cyanuric Acid (CYA): ' +
      (reading.cyanuricAcid !== null ? reading.cyanuricAcid + ' ppm' : 'Not reported') +
      (plan.cyaGuard.isPaused ? ' [Cold-Water Safeguard Active]' : '') +
      ' [Target: ' +
      CONFIG.TARGETS.cyaMin +
      '–' +
      CONFIG.TARGETS.cyaMax +
      ' ppm (ideal ' +
      CONFIG.TARGETS.cyaIdeal +
      ')]',
    '- Water Temperature: ' + (reading.waterTempF !== null ? reading.waterTempF + '°F' : 'Not reported'),
    '- Borates: ' + plan.effectiveBorates + ' ppm' + (reading.boratesPpm === null ? ' (locked buffer)' : ''),
    '- Langelier Saturation Index (LSI): ' +
      (plan.currentLsi !== null ? (plan.currentLsi >= 0 ? '+' : '') + plan.currentLsi.toFixed(2) : 'Incomplete') +
      ' [Target: -0.30 to +0.30]',
    ''
  );

  if (plan.safetyNotices.length > 0) {
    lines.push('SAFETY & GUARDRAILS');
    for (let i = 0; i < plan.safetyNotices.length; i++) {
      lines.push('* ' + plan.safetyNotices[i]);
    }
    lines.push('');
  }

  if (plan.cassetteLow) {
    lines.push('');
    lines.push(
      'CASSETTE REMINDER: ' +
        reading.cassetteDaysLeft +
        ' days remaining. Reorder ' +
        CONFIG.CASSETTE_MODEL +
        '.'
    );
  }

  lines.push('');
  if (!isSuspicious) {
    Array.prototype.push.apply(lines, retestPlainLines);
  }

  const htmlBody = buildEmailReportHtml_(reading, plan, webAppUrl);

  return {
    subject: subject,
    plainBody: lines.join('\n'),
    htmlBody: htmlBody,
  };
}

/**
 * Manual helper: fetches the latest WaterGuru Cloud reading, logs it to the
 * spreadsheet (skipping duplicates by Reading ID), saves the HTML report, and
 * sends the ClearWater Dosing email (plus SMS if enabled) without advancing
 * LAST_WG_TIMESTAMP.
 *
 * @returns {{logged: boolean, duplicate?: boolean, url?: string, sent: boolean, quotaExceeded?: boolean}} Sync and send summary.
 */
function syncLatestWaterGuruAndSendEmail() {
  const dashboard = fetchWaterGuruDashboard();
  if (!dashboard) {
    console.warn('syncLatestWaterGuruAndSendEmail: No dashboard data returned.');
    return { logged: false, sent: false };
  }

  const waterBodies = dashboard.waterBodies || dashboard.pods || [];
  const pool = waterBodies.find(function (wb) {
    const name = (wb.name || '').toLowerCase();
    return name.indexOf('vegas') !== -1 || name.indexOf('pool') !== -1;
  });

  if (!pool) {
    console.warn('syncLatestWaterGuruAndSendEmail: Vegas Pool not found in waterBodies.');
    return { logged: false, sent: false };
  }

  const latestTimestamp = String(
    pool.latestMeasureTime ||
      pool.latestMeasurementTime ||
      pool.lastMeasurementTime ||
      (pool.measurements && pool.measurements[0] && pool.measurements[0].measureTime) ||
      ''
  );

  if (!latestTimestamp) {
    console.warn('syncLatestWaterGuruAndSendEmail: Missing measurement timestamp.');
    return { logged: false, sent: false };
  }

  const reading = parseWaterGuruCloudPool_(pool, latestTimestamp);
  if (!reading) {
    console.warn('syncLatestWaterGuruAndSendEmail: Could not parse at least 2 core readings.');
    return { logged: false, sent: false };
  }

  const props = PropertiesService.getScriptProperties();
  const cyaGuard = updateCyaGuardState(props, reading, false);
  const seasonState = updateSeasonState(props, reading, false);
  const suspicion = evaluateReadingSuspicion(props, reading, false);
  const plan = generateDosingPlan(reading, cyaGuard, seasonState, suspicion);

  const logResult = logWaterGuruCloudToSheet(pool, reading, plan);

  const recipientEmail =
    CONFIG.TEST_MODE && CONFIG.TEST_RECIPIENT_EMAIL
      ? CONFIG.TEST_RECIPIENT_EMAIL
      : CONFIG.RECIPIENT_EMAIL;
  if (!hasSufficientEmailQuota(recipientEmail, 'syncLatestWaterGuruAndSendEmail')) {
    return {
      logged: logResult.logged,
      duplicate: Boolean(logResult.duplicate),
      url: logResult.url,
      sent: false,
      quotaExceeded: true,
    };
  }

  const htmlReport = saveDosingHtmlReportToDrive(reading, plan);
  sendClearWaterDosingEmail_(recipientEmail, reading, plan, htmlReport.webAppUrl);
  sendDosingLinkSms_(reading, plan, htmlReport.webAppUrl, {
    isTest: Boolean(CONFIG.TEST_MODE),
  });

  console.log(
    'syncLatestWaterGuruAndSendEmail complete. Sent dosing report to ' +
      recipientEmail +
      ' for ' +
      latestTimestamp
  );

  return {
    logged: logResult.logged,
    duplicate: Boolean(logResult.duplicate),
    url: logResult.url,
    sent: true,
  };
}
