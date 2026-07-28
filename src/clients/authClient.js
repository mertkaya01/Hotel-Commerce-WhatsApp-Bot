// ============================================================
//  AUTH CLIENT KATMANI - Kimlik doğrulama transport'u
//  Sadece HTTP: /api/auth/login'e istek atar, JWT'yi döndürür.
//  İŞ MANTIĞI YOK (önbellek/yenileme Service'in işi).
// ============================================================

const axios = require('axios');
const { HOTEL_API_BASE_URL } = require('../config/apiConfig');

const http = axios.create({
  baseURL: HOTEL_API_BASE_URL,
  timeout: 60000,
  headers: { 'Content-Type': 'application/json' },
});

// POST /api/auth/login { email, password } -> AuthResponse
// AuthResponse: { token(JWT), email, firstName, lastName, role, emailVerified }
async function login(email, password) {
  const response = await http.post('/api/auth/login', { email, password });
  return response.data;
}

// POST /api/auth/wa-link/request { email } -> e-postaya 6 haneli kod yollar (kayıtlıysa)
async function requestWaCode(email) {
  const response = await http.post('/api/auth/wa-link/request', { email });
  return response.data;
}

// POST /api/auth/wa-link/verify { email, code } -> AuthResponse (o kullanıcının JWT'si)
async function verifyWaCode(email, code) {
  const response = await http.post('/api/auth/wa-link/verify', { email, code });
  return response.data;
}

module.exports = { login, requestWaCode, verifyWaCode };
