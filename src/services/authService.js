// ============================================================
//  AUTH SERVICE KATMANI - Kullanıcı-başına oturum (pairing)
//  Her WhatsApp kullanıcısı, web'de ürettiği pairing kodunu bota yazar;
//  bot bunu o kullanıcıya ÖZEL bir JWT'ye çevirip bellekte saklar.
//  Böylece herkes KENDİ hesabıyla rezervasyon yapar (test hesabı DEĞİL).
// ============================================================

const { requestWaCode, verifyWaCode } = require('../clients/authClient');

// userId (WhatsApp id) -> { token(JWT), email }
const sessions = new Map();

// 1) E-postaya kod gönder (kayıtlıysa). Bir şey saklamaz.
async function requestCode(email) {
  await requestWaCode(email);
}

// 2) Kodu doğrula: geçerliyse kullanıcının token'ını saklar.
// Başarısızsa (geçersiz/expired kod) authClient hata fırlatır (400).
async function verifyCode(userId, email, code) {
  const auth = await verifyWaCode(email, code);
  sessions.set(userId, { token: auth.token, email: auth.email });
  return { email: auth.email };
}

function getUserToken(userId) {
  const s = sessions.get(userId);
  return s ? s.token : null;
}

function getUserEmail(userId) {
  const s = sessions.get(userId);
  return s ? s.email : null;
}

function isPaired(userId) {
  return sessions.has(userId);
}

// Token geçersizleşince (401) ya da kullanıcı "çıkış" deyince bağlantıyı kaldırır.
function unpair(userId) {
  sessions.delete(userId);
}

module.exports = { requestCode, verifyCode, getUserToken, getUserEmail, isPaired, unpair };
