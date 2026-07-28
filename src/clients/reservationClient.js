// ============================================================
//  RESERVATION CLIENT KATMANI - Rezervasyon transport'u
//  Korumalı endpoint: her isteğe Authorization: Bearer <JWT> ekler.
//  İŞ MANTIĞI YOK (token'ı nereden aldığımız Service'in işi).
// ============================================================

const axios = require('axios');
const { HOTEL_API_BASE_URL } = require('../config/apiConfig');

const http = axios.create({
  baseURL: HOTEL_API_BASE_URL,
  timeout: 60000,
  headers: { 'Content-Type': 'application/json' },
});

// Authorization header'ını üretir.
function authHeader(token) {
  return { headers: { Authorization: `Bearer ${token}` } };
}

// POST /api/reservations { roomId, checkIn, checkOut } -> ReservationResponse
async function createReservation(token, payload) {
  const response = await http.post('/api/reservations', payload, authHeader(token));
  return response.data;
}

// GET /api/reservations/me -> List<ReservationResponse> (giriş yapan kullanıcının)
async function getMyReservations(token) {
  const response = await http.get('/api/reservations/me', authHeader(token));
  return response.data;
}

// DELETE /api/reservations/{id} -> 204 (iptal)
async function cancelReservation(token, id) {
  await http.delete(`/api/reservations/${encodeURIComponent(id)}`, authHeader(token));
  return true;
}

module.exports = { createReservation, getMyReservations, cancelReservation };
