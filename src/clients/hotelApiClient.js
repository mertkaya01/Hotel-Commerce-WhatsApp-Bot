// ============================================================
//  API CLIENT KATMANI - "Telefon"
//  Java REST API'ye HTTP isteğini FİİLEN atan ince katman.
//  Sadece transport'u bilir: baseURL, timeout, endpoint yolu, axios.
//  İŞ MANTIĞI YOK. "Neden arıyoruz" bilmez, sadece "nasıl arıyoruz" bilir.
// ============================================================

const axios = require('axios');
const { HOTEL_API_BASE_URL } = require('../config/apiConfig');

// Önceden yapılandırılmış bir axios örneği (instance).
// Neden instance? baseURL/timeout'u tek yerde tanımlayıp her istekte
// tekrar yazmaktan kurtuluruz. Endpoint değişse tek yeri düzeltiriz.
const http = axios.create({
  baseURL: HOTEL_API_BASE_URL,
  timeout: 60000, // 60 sn (uyandırma/yavaş ağ payı)
  headers: { Accept: 'application/json' },
});

// GET /api/hotels/search — verilen filtrelerle otel arar.
// params örn: { city: 'Dalaman', size: 5, sort: 'rating_desc' }
// Java'nın @RequestParam'larına birebir uyar (city, country, rating, ...).
// Geçici hataları (ağ kopması / 5xx) otomatik tekrar dener.
// NEDEN: Backend/Solr anlık hıçkırabilir (özellikle ücretsiz hosting). Tek
// seferlik hata yüzünden kullanıcıya "olmadı" dememek için 2 kez daha deneriz.
async function withRetry(fn, retries = 2, delayMs = 600) {
  let lastErr;
  for (let deneme = 0; deneme <= retries; deneme++) {
    try {
      return await fn();
    } catch (err) {
      lastErr = err;
      const status = err.response && err.response.status;
      const gecici = !status || status >= 500; // ağ hatası ya da 5xx tekrarlanabilir
      if (!gecici || deneme === retries) break; // 4xx ise ya da hak bittiyse dur
      await new Promise((r) => setTimeout(r, delayMs));
    }
  }
  throw lastErr;
}

async function searchHotels(params) {
  // axios, params objesini otomatik ?city=...&size=... query string'ine çevirir.
  const response = await withRetry(() => http.get('/api/hotels/search', { params }));
  return response.data; // HotelSearchResponse (hotels, totalResults, page, size, facets)
}

// GET /api/hotels/{hotelCode} -> tek otelin detay bilgisi (HotelDetailResponse)
async function getHotelByCode(hotelCode) {
  const response = await withRetry(() =>
    http.get(`/api/hotels/${encodeURIComponent(hotelCode)}`),
  );
  return response.data;
}

// GET /api/hotels/{hotelCode}/rooms -> otelin odaları (List<RoomResponse>)
async function getHotelRooms(hotelCode) {
  const response = await withRetry(() =>
    http.get(`/api/hotels/${encodeURIComponent(hotelCode)}/rooms`),
  );
  return response.data;
}

module.exports = { searchHotels, getHotelByCode, getHotelRooms, HOTEL_API_BASE_URL };
