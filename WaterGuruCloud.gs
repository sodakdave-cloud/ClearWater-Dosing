const WG_CONFIG = {
  REGION: "us-west-2",
  USER_POOL_ID: "us-west-2_icsnuWQWw",
  CLIENT_ID: "7pk5du7fitqb419oabb3r92lni",
  IDENTITY_POOL_ID: "us-west-2:691e3287-5776-40f2-a502-759de65a8f1c",
  IDP_URL: "https://cognito-idp.us-west-2.amazonaws.com",
  IDENTITY_URL: "https://cognito-identity.us-west-2.amazonaws.com",
  LAMBDA_HOST: "lambda.us-west-2.amazonaws.com",
  LAMBDA_PATH: "/2015-03-31/functions/prod-getDashboardView/invocations",
  CLIENT_TYPE: "WEB_APP",
  CLIENT_VERSION: "0.2.3"
};

/**
 * Installs a 5-minute time-driven trigger for pollWaterGuruCloud().
 */
// ⚠️ Deletes existing pollWaterGuruCloud triggers to avoid duplicate runs - verify you don't need any of them.
function setupWaterGuruCloudTrigger() {
  const handler = "pollWaterGuruCloud";
  ScriptApp.getProjectTriggers()
    .filter(t => t.getHandlerFunction() === handler)
    .forEach(t => ScriptApp.deleteTrigger(t));

  ScriptApp.newTrigger(handler)
    .timeBased()
    .everyMinutes(5)
    .create();

  console.log("WaterGuru Cloud auto-trigger installed: polling every 5 minutes.");
}

/**
 * Main polling function: Run this on a 5-minute Time-Driven Trigger.
 * Checks for a newer reading timestamp and triggers your ClearWater Dosing report.
 */
function pollWaterGuruCloud() {
  return processWaterGuruCloud_({ isTest: false });
}

/**
 * Optional manual test: fetches the latest WaterGuru Cloud reading and sends
 * the ClearWater Dosing report to CONFIG.TEST_RECIPIENT_EMAIL without updating
 * LAST_WG_TIMESTAMP or saved state properties.
 *
 * @returns {{sentCount: number, timestamp?: string, quotaExceeded?: boolean}} Processing summary.
 */
function testWaterGuruCloud() {
  return processWaterGuruCloud_({ isTest: true });
}

/**
 * Shared WaterGuru Cloud polling and test runner.
 *
 * @param {{isTest?: boolean}=} options Optional settings; set isTest: true for dry-run state.
 * @returns {{sentCount: number, timestamp?: string, quotaExceeded?: boolean}} Processing summary.
 */
function processWaterGuruCloud_(options) {
  const isTest = Boolean(options && options.isTest);
  const props = PropertiesService.getScriptProperties();
  const dashboard = fetchWaterGuruDashboard();

  if (!dashboard) return { sentCount: 0 };

  // Locate your Vegas Pool (ignores your Hill City hot tub)
  const waterBodies = dashboard.waterBodies || dashboard.pods || [];
  const pool = waterBodies.find(wb =>
    (wb.name || "").toLowerCase().includes("vegas") ||
    (wb.name || "").toLowerCase().includes("pool")
  );

  if (!pool) {
    Logger.log("Vegas Pool not found in waterBodies list.");
    return { sentCount: 0 };
  }

  Logger.log("Vegas Pool latestMeasureTime: " + pool.latestMeasureTime);

  // Extract the latest measurement timestamp
  const latestTimestamp = String(
    pool.latestMeasureTime ||
    pool.latestMeasurementTime ||
    pool.lastMeasurementTime ||
    (pool.measurements && pool.measurements[0] && pool.measurements[0].measureTime) ||
    ""
  );
  const lastProcessed = props.getProperty("LAST_WG_TIMESTAMP") || "";

  if (!latestTimestamp || (!isTest && latestTimestamp === lastProcessed)) {
    Logger.log("No new measurement yet. Latest timestamp: " + latestTimestamp);
    return { sentCount: 0, timestamp: latestTimestamp };
  }

  Logger.log("New WaterGuru measurement detected: " + latestTimestamp);

  const reading = parseWaterGuruCloudPool_(pool, latestTimestamp);
  if (!reading) {
    Logger.log("Could not parse at least 2 core readings from WaterGuru Cloud payload.");
    return { sentCount: 0, timestamp: latestTimestamp };
  }

  const persist = !isTest;
  const cyaGuard = updateCyaGuardState(props, reading, persist);
  const seasonState = updateSeasonState(props, reading, persist);
  const suspicion = evaluateReadingSuspicion(props, reading, persist);
  const plan = generateDosingPlan(reading, cyaGuard, seasonState, suspicion);

  if (persist) {
    try {
      logWaterGuruCloudToSheet(pool, reading, plan);
    } catch (sheetErr) {
      console.error("Failed to log WaterGuru Cloud reading to sheet: " + sheetErr.message);
    }
  }

  const recipientEmail =
    (isTest || CONFIG.TEST_MODE) && CONFIG.TEST_RECIPIENT_EMAIL
      ? CONFIG.TEST_RECIPIENT_EMAIL
      : CONFIG.RECIPIENT_EMAIL;
  const quotaLabel = isTest ? "testWaterGuruCloud" : "pollWaterGuruCloud";
  if (!hasSufficientEmailQuota(recipientEmail, quotaLabel)) {
    return { sentCount: 0, timestamp: latestTimestamp, quotaExceeded: true };
  }

  const htmlReport = saveDosingHtmlReportToDrive(reading, plan);

  sendClearWaterDosingEmail_(recipientEmail, reading, plan, htmlReport.webAppUrl);
  sendDosingLinkSms_(reading, plan, htmlReport.webAppUrl, { isTest: isTest });

  if (persist) {
    // Save timestamp after sending so a failed send or quota skip can retry on the next run
    props.setProperty("LAST_WG_TIMESTAMP", latestTimestamp);
  }
  Logger.log(
    (isTest ? "[TEST] " : "") +
      "Sent ClearWater Dosing report from WaterGuru Cloud to " +
      recipientEmail +
      " for " +
      latestTimestamp
  );
  return { sentCount: 1, timestamp: latestTimestamp };
}

/**
 * Maps a WaterGuru Cloud WaterBodyView object into the ClearWater reading structure.
 *
 * @param {Object} pool WaterBodyView object from prod-getDashboardView.
 * @param {string} latestTimestamp ISO timestamp string for the measurement.
 * @returns {Object|null} Reading object compatible with the ClearWater dosing pipeline.
 */
function parseWaterGuruCloudPool_(pool, latestTimestamp) {
  const measurements = Array.isArray(pool.measurements) ? pool.measurements : [];
  const byType = {};
  for (let i = 0; i < measurements.length; i++) {
    const m = measurements[i];
    if (m && m.type) {
      byType[m.type] = m;
    }
  }

  const getMeasNum = type => {
    const m = byType[type];
    if (!m) return null;
    const raw =
      m.floatValue !== undefined ? m.floatValue :
      m.intValue !== undefined ? m.intValue :
      m.value;
    if (raw === undefined || raw === null || raw === "") return null;
    const num = Number(raw);
    return isFinite(num) ? Math.round(num * 100) / 100 : null;
  };

  const freeChlorine = getMeasNum("FREE_CL");
  const ph = getMeasNum("PH");
  const totalAlkalinity = getMeasNum("TA");
  const calciumHardness = getMeasNum("CH");
  const cyanuricAcid = getMeasNum("CYA");
  const waterTempF =
    pool.waterTemp !== undefined && pool.waterTemp !== null && isFinite(Number(pool.waterTemp))
      ? Math.round(Number(pool.waterTemp) * 10) / 10
      : null;

  const coreCount = [
    freeChlorine,
    ph,
    totalAlkalinity,
    calciumHardness,
    cyanuricAcid,
    waterTempF
  ].filter(v => v !== null).length;

  if (coreCount < 2) return null;

  let cassetteDaysLeft = null;
  const pods = Array.isArray(pool.pods) ? pool.pods : [];
  for (let i = 0; i < pods.length; i++) {
    const refillables = Array.isArray(pods[i].refillables) ? pods[i].refillables : [];
    const lab = refillables.find(r => r && r.type === "LAB");
    if (lab && lab.timeLeftText) {
      const weeksMatch = /(\d+)\s*weeks?/i.exec(lab.timeLeftText);
      const daysMatch = /(\d+)\s*days?/i.exec(lab.timeLeftText);
      const monthsMatch = /(\d+)\s*months?/i.exec(lab.timeLeftText);
      if (daysMatch) {
        cassetteDaysLeft = Number(daysMatch[1]);
      } else if (weeksMatch) {
        cassetteDaysLeft = Number(weeksMatch[1]) * 7;
      } else if (monthsMatch) {
        cassetteDaysLeft = Number(monthsMatch[1]) * 30;
      }
      break;
    }
  }

  const flowMeas = byType["SKIMMER_FLOW"];
  const flowVal = getMeasNum("SKIMMER_FLOW");
  const alerts = Array.isArray(pool.alerts) ? pool.alerts : [];
  const lowFlowDetected = Boolean(
    (flowMeas && (
      flowMeas.status === "RED" ||
      flowMeas.firstAlertCondition === "LOW" ||
      flowMeas.firstAlertCondition === "VERY_LOW" ||
      (flowVal !== null && flowVal <= 0.5)
    )) ||
    alerts.some(a =>
      a && a.source === "SKIMMER_FLOW" &&
      (a.condition === "LOW" || a.condition === "VERY_LOW")
    )
  );

  const parsedDate = new Date(latestTimestamp);
  const timestamp = isNaN(parsedDate.getTime()) ? new Date() : parsedDate;

  return {
    id: "wg-cloud-" + latestTimestamp,
    timestamp: timestamp,
    subject: "WaterGuru Cloud (" + (pool.name || "Vegas Pool") + ")",
    source: "WaterGuru Cloud",
    freeChlorine: freeChlorine,
    ph: ph,
    totalAlkalinity: totalAlkalinity,
    calciumHardness: calciumHardness,
    cyanuricAcid: cyanuricAcid,
    waterTempF: waterTempF,
    boratesPpm: null,
    cassetteDaysLeft: cassetteDaysLeft,
    lowFlowDetected: lowFlowDetected
  };
}

/**
 * Authenticates via cached Refresh Token (or full SRP login) and invokes prod-getDashboardView.
 */
function fetchWaterGuruDashboard() {
  const props = PropertiesService.getScriptProperties();
  const email = props.getProperty("WG_EMAIL");
  const password = props.getProperty("WG_PASSWORD");

  if (!email || !password) {
    throw new Error("Missing WG_EMAIL or WG_PASSWORD in Script Properties.");
  }

  let idToken = props.getProperty("WG_ID_TOKEN");
  let tokenExp = Number(props.getProperty("WG_TOKEN_EXP") || 0);
  const nowSec = Math.floor(Date.now() / 1000);

  // 1. Refresh or perform full Cognito SRP login if token is missing or within 5 mins of expiry
  if (!idToken || nowSec >= tokenExp - 300) {
    const refreshToken = props.getProperty("WG_REFRESH_TOKEN");
    let authResult = null;

    if (refreshToken) {
      authResult = cognitoRefresh_(refreshToken);
    }
    if (!authResult) {
      authResult = cognitoSrpLogin_(email, password);
    }

    idToken = authResult.IdToken;
    props.setProperty("WG_ID_TOKEN", idToken);
    props.setProperty("WG_TOKEN_EXP", String(nowSec + (authResult.ExpiresIn || 3600)));
    if (authResult.RefreshToken) {
      props.setProperty("WG_REFRESH_TOKEN", authResult.RefreshToken);
    }
  }

  // Extract userId ('cognito:username' or 'sub') from JWT payload
  const claims = JSON.parse(Utilities.newBlob(Utilities.base64DecodeWebSafe(idToken.split(".")[1])).getDataAsString());
  const userId = claims["cognito:username"] || claims["sub"];

  // 2. Exchange ID Token for temporary AWS IAM credentials via Cognito Identity Pool
  const idpKey = "cognito-idp." + WG_CONFIG.REGION + ".amazonaws.com/" + WG_CONFIG.USER_POOL_ID;
  const logins = {};
  logins[idpKey] = idToken;

  let identityId = props.getProperty("WG_IDENTITY_ID");
  if (!identityId) {
    const idResp = awsJsonPost_(WG_CONFIG.IDENTITY_URL, "AWSCognitoIdentityService.GetId", {
      IdentityPoolId: WG_CONFIG.IDENTITY_POOL_ID,
      Logins: logins
    });
    identityId = idResp.IdentityId;
    props.setProperty("WG_IDENTITY_ID", identityId);
  }

  const credsResp = awsJsonPost_(WG_CONFIG.IDENTITY_URL, "AWSCognitoIdentityService.GetCredentialsForIdentity", {
    IdentityId: identityId,
    Logins: logins
  });
  const creds = credsResp.Credentials;

  // 3. Invoke prod-getDashboardView Lambda using AWS SigV4 signed POST
  const payloadStr = JSON.stringify({
    userId: userId,
    clientType: WG_CONFIG.CLIENT_TYPE,
    clientVersion: WG_CONFIG.CLIENT_VERSION
  });

  const headers = buildSigV4Headers_({
    accessKey: creds.AccessKeyId,
    secretKey: creds.SecretKey,
    sessionToken: creds.SessionToken,
    host: WG_CONFIG.LAMBDA_HOST,
    path: WG_CONFIG.LAMBDA_PATH,
    body: payloadStr,
    service: "lambda",
    region: WG_CONFIG.REGION
  });
  headers["User-Agent"] = "aws-sdk-iOS/2.24.3 iOS/14.7.1 en_US invoker";

  const lambdaRes = UrlFetchApp.fetch("https://" + WG_CONFIG.LAMBDA_HOST + WG_CONFIG.LAMBDA_PATH, {
    method: "post",
    headers: headers,
    payload: payloadStr,
    muteHttpExceptions: true
  });

  if (lambdaRes.getResponseCode() !== 200) {
    props.deleteProperty("WG_ID_TOKEN");
    props.deleteProperty("WG_IDENTITY_ID");
    throw new Error("Lambda error (" + lambdaRes.getResponseCode() + "): " + lambdaRes.getContentText());
  }

  return JSON.parse(lambdaRes.getContentText());
}

// ============================================================================
// AWS COGNITO SRP & SIGV4 CRYPTO HELPERS (Ported from api.py / pycognito)
// ============================================================================

function cognitoRefresh_(refreshToken) {
  try {
    const res = awsJsonPost_(WG_CONFIG.IDP_URL, "AWSCognitoIdentityProviderService.InitiateAuth", {
      AuthFlow: "REFRESH_TOKEN_AUTH",
      ClientId: WG_CONFIG.CLIENT_ID,
      AuthParameters: { REFRESH_TOKEN: refreshToken }
    });
    return res.AuthenticationResult || null;
  } catch (e) {
    Logger.log("Token refresh failed, falling back to full SRP login: " + e.message);
    PropertiesService.getScriptProperties().deleteProperty("WG_REFRESH_TOKEN");
    return null;
  }
}

function cognitoSrpLogin_(username, password) {
  const N_HEX = "FFFFFFFFFFFFFFFFC90FDAA22168C234C4C6628B80DC1CD129024E088A67CC74020BBEA63B139B22514A08798E3404DDEF9519B3CD3A431B302B0A6DF25F14374FE1356D6D51C245E485B576625E7EC6F44C42E9A637ED6B0BFF5CB6F406B7EDEE386BFB5A899FA5AE9F24117C4B1FE649286651ECE45B3DC2007CB8A163BF0598DA48361C55D39A69163FA8FD24CF5F83655D23DCA3AD961C62F356208552BB9ED529077096966D670C354E4ABC9804F1746C08CA18217C32905E462E36CE3BE39E772C180E86039B2783A2EC07A28FB5C55DF06F4C52C9DE2BCBF6955817183995497CEA956AE515D2261898FA051015728E5A8AAAC42DAD33170D04507A33A85521ABDF1CBA64ECFB850458DBEF0A8AEA71575D060C7DB3970F85A6E1E4C7ABF5AE8CDB0933D71E8C94E04A25619DCEE3D2261AD2EE6BF12FFA06D98A0864D87602733EC86A64521F2B18177B200CBBE117577A615D6C770988C0BAD946E208E24FA074E5AB3143DB5BFCE0FD108E4B82D120A93AD2CAFFFFFFFFFFFFFFFF";
  const ZERO = BigInt("0");
  const N = BigInt("0x" + N_HEX);
  const g = BigInt("2");
  const k = BigInt("0x" + sha256HexBytes_(hexToBytes_(padHex_(N_HEX) + padHex_("2"))));

  // Generate random 256-bit 'a' and compute A = g^a mod N
  const aBytes = [];
  for (let i = 0; i < 32; i++) aBytes.push(Math.floor(Math.random() * 256));
  const a = BigInt("0x" + bytesToHex_(aBytes)) % N;
  const A = modPow_(g, a, N);

  const initRes = awsJsonPost_(WG_CONFIG.IDP_URL, "AWSCognitoIdentityProviderService.InitiateAuth", {
    AuthFlow: "USER_SRP_AUTH",
    ClientId: WG_CONFIG.CLIENT_ID,
    AuthParameters: {
      USERNAME: username,
      SRP_A: A.toString(16)
    }
  });

  if (initRes.ChallengeName !== "PASSWORD_VERIFIER") {
    throw new Error("Unexpected Cognito challenge: " + initRes.ChallengeName);
  }

  const params = initRes.ChallengeParameters;
  const userIdForSrp = params.USER_ID_FOR_SRP;
  const saltHex = params.SALT;
  const B = BigInt("0x" + params.SRP_B);
  const secretBlockB64 = params.SECRET_BLOCK;

  const u = BigInt("0x" + sha256HexBytes_(hexToBytes_(padHex_(A.toString(16)) + padHex_(B.toString(16)))));
  const poolSuffix = WG_CONFIG.USER_POOL_ID.split("_")[1];

  // x = H(salt | H(poolSuffix + userIdForSrp + ":" + password))
  const userPassHash = sha256HexStr_(poolSuffix + userIdForSrp + ":" + password);
  const x = BigInt("0x" + sha256HexBytes_(hexToBytes_(padHex_(saltHex) + userPassHash)));

  // S = (B - k * g^x)^(a + u * x) mod N
  const gModX = modPow_(g, x, N);
  let base = (B - ((k * gModX) % N)) % N;
  if (base < ZERO) base += N;
  const exp = a + (u * x);

  const S = modPow_(base, exp, N);

  // HKDF to derive 16-byte key
  const ikm = hexToBytes_(padHex_(S.toString(16)));
  const saltBytes = hexToBytes_(padHex_(u.toString(16)));
  const prk = hmacBytes_(saltBytes, ikm);
  const infoBytes = Utilities.newBlob("Caldera Derived Key").getBytes().concat([1]);
  const derivedKey = hmacBytes_(prk, infoBytes).slice(0, 16);

  // Format timestamp: "Thu Dec 24 20:33:00 UTC 2026"
  const now = new Date();
  const days = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
  const months = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
  const pad2 = n => String(n).padStart(2, "0");
  const timestamp = days[now.getUTCDay()] + " " + months[now.getUTCMonth()] + " " + now.getUTCDate() + " " +
    pad2(now.getUTCHours()) + ":" + pad2(now.getUTCMinutes()) + ":" + pad2(now.getUTCSeconds()) + " UTC " + now.getUTCFullYear();

  // Signature = Base64(HMAC-SHA256(derivedKey, poolSuffix + userIdForSrp + secretBlock + timestamp))
  const msgBytes = Utilities.newBlob(poolSuffix + userIdForSrp).getBytes()
    .concat(Utilities.base64Decode(secretBlockB64))
    .concat(Utilities.newBlob(timestamp).getBytes());
  const signatureB64 = Utilities.base64Encode(hmacBytes_(derivedKey, msgBytes));

  const resp = awsJsonPost_(WG_CONFIG.IDP_URL, "AWSCognitoIdentityProviderService.RespondToAuthChallenge", {
    ChallengeName: "PASSWORD_VERIFIER",
    ClientId: WG_CONFIG.CLIENT_ID,
    ChallengeResponses: {
      USERNAME: userIdForSrp,
      PASSWORD_CLAIM_SECRET_BLOCK: secretBlockB64,
      PASSWORD_CLAIM_SIGNATURE: signatureB64,
      TIMESTAMP: timestamp
    }
  });

  return resp.AuthenticationResult;
}

function buildSigV4Headers_(opts) {
  const now = new Date();
  const iso = now.toISOString().replace(/[:-]|\.\d{3}/g, "");
  const amzDate = iso.slice(0, 15) + "Z";
  const dateStamp = iso.slice(0, 8);

  const canonicalHeaders =
    "content-type:application/x-amz-json-1.0\n" +
    "host:" + opts.host + "\n" +
    "x-amz-date:" + amzDate + "\n" +
    "x-amz-security-token:" + opts.sessionToken + "\n";
  const signedHeaders = "content-type;host;x-amz-date;x-amz-security-token";
  const payloadHash = sha256HexStr_(opts.body);

  const canonicalRequest = [
    "POST",
    opts.path,
    "",
    canonicalHeaders,
    signedHeaders,
    payloadHash
  ].join("\n");

  const scope = dateStamp + "/" + opts.region + "/" + opts.service + "/aws4_request";
  const stringToSign = [
    "AWS4-HMAC-SHA256",
    amzDate,
    scope,
    sha256HexStr_(canonicalRequest)
  ].join("\n");

  const kDate = hmacStrToBytes_("AWS4" + opts.secretKey, dateStamp);
  const kRegion = hmacBytes_(kDate, Utilities.newBlob(opts.region).getBytes());
  const kService = hmacBytes_(kRegion, Utilities.newBlob(opts.service).getBytes());
  const kSigning = hmacBytes_(kService, Utilities.newBlob("aws4_request").getBytes());
  const signature = bytesToHex_(hmacBytes_(kSigning, Utilities.newBlob(stringToSign).getBytes()));

  return {
    "Content-Type": "application/x-amz-json-1.0",
    "X-Amz-Date": amzDate,
    "X-Amz-Security-Token": opts.sessionToken,
    "Authorization": "AWS4-HMAC-SHA256 Credential=" + opts.accessKey + "/" + scope + ", SignedHeaders=" + signedHeaders + ", Signature=" + signature
  };
}

function awsJsonPost_(url, target, payloadObj) {
  const res = UrlFetchApp.fetch(url, {
    method: "post",
    contentType: "application/x-amz-json-1.1",
    headers: { "X-Amz-Target": target },
    payload: JSON.stringify(payloadObj),
    muteHttpExceptions: true
  });
  const text = res.getContentText();
  if (res.getResponseCode() !== 200) {
    throw new Error(target + " failed (" + res.getResponseCode() + "): " + text);
  }
  return JSON.parse(text);
}

// --- Low-level BigInt & Byte Utilities ---
function modPow_(base, exp, mod) {
  const ZERO = BigInt("0");
  const ONE = BigInt("1");
  const TWO = BigInt("2");
  let result = ONE;
  base = base % mod;
  while (exp > ZERO) {
    if (exp % TWO === ONE) result = (result * base) % mod;
    exp = exp / TWO;
    base = (base * base) % mod;
  }
  return result;
}

function padHex_(hex) {
  let h = hex.length % 2 === 1 ? "0" + hex : hex;
  if (parseInt(h.slice(0, 2), 16) >= 0x80) h = "00" + h;
  return h;
}

function hexToBytes_(hex) {
  const bytes = [];
  for (let i = 0; i < hex.length; i += 2) {
    let b = parseInt(hex.substr(i, 2), 16);
    if (b > 127) b -= 256;
    bytes.push(b);
  }
  return bytes;
}

function bytesToHex_(bytes) {
  return bytes.map(b => ((b < 0 ? b + 256 : b).toString(16)).padStart(2, "0")).join("");
}

function sha256HexStr_(str) {
  return bytesToHex_(Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, str, Utilities.Charset.UTF_8));
}

function sha256HexBytes_(bytes) {
  return bytesToHex_(Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, bytes));
}

function hmacStrToBytes_(keyStr, msgStr) {
  return Utilities.computeHmacSha256Signature(msgStr, keyStr);
}

function hmacBytes_(keyBytes, msgBytes) {
  return Utilities.computeHmacSha256Signature(msgBytes, keyBytes);
}
