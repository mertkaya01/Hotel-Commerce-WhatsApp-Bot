// ============================================================
//  CONFIG - Ortam (environment) yapılandırması
//  URL/port gibi ORTAMA GÖRE değişen değerleri tek yerde toplar.
//  Değer .env'den okunur; yoksa güvenli bir varsayılana düşer.
//  NEDEN kodda değil? Aynı kod farklı ortamlarda (local/deploy)
//  farklı URL ile çalışabilsin diye. Sır/adres koda gömülmez.
// ============================================================

const HOTEL_API_BASE_URL =
  process.env.HOTEL_API_BASE_URL || 'https://hotel-backend-5zna.onrender.com';

module.exports = { HOTEL_API_BASE_URL };
