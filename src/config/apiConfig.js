// ============================================================
//  CONFIG - Ortam (environment) yapılandırması
//  URL/port gibi ORTAMA GÖRE değişen değerleri tek yerde toplar.
//  Değer .env'den okunur; yoksa güvenli bir varsayılana düşer.
//  NEDEN kodda değil? Aynı kod farklı ortamlarda (local/deploy)
//  farklı URL ile çalışabilsin diye. Sır/adres koda gömülmez.
// ============================================================

const HOTEL_API_BASE_URL =
  process.env.HOTEL_API_BASE_URL || 'https://hotel-backend-5zna.onrender.com';

// Proje 4: rezervasyon için test hesabı kimliği (.env'den).
// Koda GÖMÜLMEZ; bota özel bir "servis hesabı" gibi düşün.
const RES_TEST_EMAIL = process.env.RES_TEST_EMAIL || '';
const RES_TEST_PASSWORD = process.env.RES_TEST_PASSWORD || '';

module.exports = { HOTEL_API_BASE_URL, RES_TEST_EMAIL, RES_TEST_PASSWORD };
