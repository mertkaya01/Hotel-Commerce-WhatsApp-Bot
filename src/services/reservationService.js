// ============================================================
//  RESERVATION SERVICE KATMANI - "Rezervasyon beyni"
//  Kullanıcının pairing token'ıyla korumalı endpoint'leri çağırır,
//  sonucu YORUMLAR. Token yönetimi tek yerde: withUserAuth.
// ============================================================

const {
  createReservation,
  getMyReservations: getMyReservationsClient,
  cancelReservation: cancelReservationClient,
} = require('../clients/reservationClient');
const { getUserToken, unpair } = require('./authService');

// Kullanıcının token'ıyla korumalı bir çağrı yapar.
// Bağlı değilse -> NOT_PAIRED. Token expired (401) -> bağlantıyı düşürür, TOKEN_EXPIRED.
async function withUserAuth(userId, fn) {
  const token = getUserToken(userId);
  if (!token) {
    const e = new Error('NOT_PAIRED');
    e.code = 'NOT_PAIRED';
    throw e;
  }
  try {
    return await fn(token);
  } catch (err) {
    if (err.response && err.response.status === 401) {
      unpair(userId); // token geçersiz -> yeniden pairing gerekli
      const e = new Error('TOKEN_EXPIRED');
      e.code = 'TOKEN_EXPIRED';
      throw e;
    }
    throw err;
  }
}

// Hata objesini Handler'ın anlayacağı sade sonuca çevirir.
function mapError(err) {
  if (err.code === 'NOT_PAIRED') return { ok: false, error: 'NOT_PAIRED' };
  if (err.code === 'TOKEN_EXPIRED') return { ok: false, error: 'TOKEN_EXPIRED' };
  const status = err.response && err.response.status;
  if (status === 400 || status === 409) {
    const data = err.response.data || {};
    return { ok: false, error: 'NOT_AVAILABLE', message: data.message || data.error };
  }
  if (status === 403 || status === 404) return { ok: false, error: 'NOT_FOUND' };
  console.error('🔴 Rezervasyon servis hatası:', status || '', err.message);
  return { ok: false, error: 'RESERVATION_FAILED' };
}

// payload: { roomId, checkIn, checkOut }
async function reserve(userId, payload) {
  try {
    const reservation = await withUserAuth(userId, (t) => createReservation(t, payload));
    return { ok: true, reservation };
  } catch (err) {
    return mapError(err);
  }
}

// Kullanıcının kendi rezervasyonları.
async function getMyReservations(userId) {
  try {
    const reservations = await withUserAuth(userId, (t) => getMyReservationsClient(t));
    return { ok: true, reservations: reservations || [] };
  } catch (err) {
    return mapError(err);
  }
}

// Kullanıcının id'li rezervasyonunu iptal eder.
async function cancelReservation(userId, id) {
  try {
    await withUserAuth(userId, (t) => cancelReservationClient(t, id));
    return { ok: true };
  } catch (err) {
    return mapError(err);
  }
}

module.exports = { reserve, getMyReservations, cancelReservation };
