// ============================================================
//  RESERVATION SERVICE KATMANI - "Rezervasyon beyni"
//  authService'ten JWT alır, Client ile korumalı endpoint'leri çağırır,
//  sonucu YORUMLAR. Token yenileme (401) tek yerde: withAuth.
// ============================================================

const {
  createReservation,
  getMyReservations: getMyReservationsClient,
  cancelReservation: cancelReservationClient,
} = require('../clients/reservationClient');
const { getToken, clearToken } = require('./authService');

// Korumalı bir çağrıyı token ile yapar; 401 gelirse token'ı BİR KEZ yenileyip
// tekrar dener. Böylece token süresi dolarsa bot kendini toparlar.
async function withAuth(fn) {
  let token = await getToken();
  try {
    return await fn(token);
  } catch (err) {
    if (err.response && err.response.status === 401) {
      clearToken();
      token = await getToken(true);
      return await fn(token);
    }
    throw err;
  }
}

// Hata objesini Handler'ın anlayacağı sade sonuca çevirir.
function mapError(err) {
  if (err.code === 'AUTH_CONFIG_MISSING') return { ok: false, error: 'AUTH_CONFIG_MISSING' };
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
async function reserve(payload) {
  try {
    const reservation = await withAuth((t) => createReservation(t, payload));
    return { ok: true, reservation };
  } catch (err) {
    return mapError(err);
  }
}

// Giriş yapan (test) hesabın rezervasyonları.
async function getMyReservations() {
  try {
    const reservations = await withAuth((t) => getMyReservationsClient(t));
    return { ok: true, reservations: reservations || [] };
  } catch (err) {
    return mapError(err);
  }
}

// id'li rezervasyonu iptal eder.
async function cancelReservation(id) {
  try {
    await withAuth((t) => cancelReservationClient(t, id));
    return { ok: true };
  } catch (err) {
    return mapError(err);
  }
}

module.exports = { reserve, getMyReservations, cancelReservation };
