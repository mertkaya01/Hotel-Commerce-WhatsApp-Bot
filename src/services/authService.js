// ============================================================
//  AUTH SERVICE KATMANI - "Kimlik beyni"
//  .env'deki test hesabıyla login olur, JWT'yi ÖNBELLEKLER ve döndürür.
//  NEDEN önbellek? Her rezervasyonda tekrar login olmak yavaş ve gereksiz;
//  token'ı bir kez alıp saklarız, gerekince (401) yenileriz.
// ============================================================

const { login } = require('../clients/authClient');
const { RES_TEST_EMAIL, RES_TEST_PASSWORD } = require('../config/apiConfig');

let cachedToken = null; // bellekte tutulan JWT

// Geçerli bir JWT döndürür. forceRefresh=true ise yeniden login olur.
async function getToken(forceRefresh = false) {
  if (cachedToken && !forceRefresh) return cachedToken;

  if (!RES_TEST_EMAIL || !RES_TEST_PASSWORD) {
    // Config eksikse net hata ver (sessizce başarısız olma).
    const err = new Error('RES_TEST_EMAIL / RES_TEST_PASSWORD .env içinde tanımlı değil.');
    err.code = 'AUTH_CONFIG_MISSING';
    throw err;
  }

  const auth = await login(RES_TEST_EMAIL, RES_TEST_PASSWORD);
  cachedToken = auth.token;
  return cachedToken;
}

// Önbelleği temizler (ör. 401 sonrası bir sonraki çağrı yeniden login olsun).
function clearToken() {
  cachedToken = null;
}

module.exports = { getToken, clearToken };
