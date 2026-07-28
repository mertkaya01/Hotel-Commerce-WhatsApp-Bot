// ============================================================
//  SERVICE KATMANI - "Beyin" (iş mantığı)
//  Temiz kriterleri alır -> API Client'ı çağırır -> sonucu YORUMLAR.
//  HTTP/axios detayını bilmez; Handler'a sade, yorumlanmış sonuç verir.
// ============================================================

const {
  searchHotels,
  getHotelByCode,
  getHotelRooms,
} = require('../clients/hotelApiClient');
const { asciiFold } = require('../utils/turkish');

const PAGE_SIZE = 5; // her sayfada kaç otel

// Şehir için denenecek yazım adayları: Türkçe hali + ASCII-folded hali.
// (Veri tutarsız: kimi şehir "Çaykara", kimi "Sile" gibi folded saklı.)
function cityAdaylari(city) {
  return [...new Set([city, asciiFold(city)])];
}

// Aktif filtreleri backend query parametrelerine çevirir (yalnızca tanımlı olanlar).
function filtreParams(filters = {}) {
  const p = {};
  if (filters.rating) p.rating = filters.rating;         // "FIVE_STAR" gibi enum
  if (filters.minPrice != null) p.minPrice = filters.minPrice;
  if (filters.maxPrice != null) p.maxPrice = filters.maxPrice;
  return p;
}

// criteria: { city, guests, checkIn, nights } ; page: 0-tabanlı ; filters: {rating,minPrice,maxPrice}
// Döner: { ok:true, hotels, totalResults, page, size, fuzzy, suggestions? } | { ok:false, error }
async function searchByCriteria(criteria, page = 0, filters = {}) {
  try {
    const fp = filtreParams(filters); // filtreler her sorguya eklenir

    // 1) ÖNCE tam eşleşme: şehrin Türkçe + folded yazımlarını sırayla dene.
    let data = null;
    let hotels = [];
    let fuzzy = false;
    for (const aday of cityAdaylari(criteria.city)) {
      const d = await searchHotels({ city: aday, sort: 'rating_desc', page, size: PAGE_SIZE, ...fp });
      if (!data) data = d; // en azından totalResults=0 için elde tut
      if ((d.hotels || []).length > 0) {
        data = d;
        hotels = d.hotels;
        break; // sonuç veren ilk yazım kazanır
      }
    }

    // 2) Tam eşleşme yoksa GENİŞ arama: q (full-text), alaka sırasına göre.
    //    (Her sayfada tutarlı olsun diye page'e bağlı değil, koşula bağlı.)
    if (hotels.length === 0) {
      const alt = await searchHotels({ q: criteria.city, page, size: PAGE_SIZE, ...fp });
      if ((alt.hotels || []).length > 0) {
        data = alt;
        hotels = alt.hotels;
        fuzzy = true; // sonuçlar "ilgili", tam eşleşme değil
      }
    }

    // 3) Hâlâ boşsa (ilk sayfa): mevcut şehirlerden öner (çıkmaza sokma).
    if (hotels.length === 0 && page === 0) {
      const suggestions = await getAvailableCities(8);
      return { ok: true, hotels: [], totalResults: 0, page, size: PAGE_SIZE, suggestions };
    }

    return {
      ok: true,
      hotels,
      totalResults: data.totalResults || 0,
      page,
      size: PAGE_SIZE,
      fuzzy,
    };
  } catch (err) {
    console.error('🔴 Otel arama hatası:', err.message);
    return { ok: false, error: 'BACKEND_UNREACHABLE' };
  }
}

// Tek otelin detayını + odalarını birlikte getirir.
// Döner: { ok:true, detail, rooms } | { ok:false, error }
async function getHotelDetail(hotelCode) {
  try {
    // İki isteği PARALEL at (Promise.all) -> daha hızlı.
    const [detail, rooms] = await Promise.all([
      getHotelByCode(hotelCode),
      getHotelRooms(hotelCode),
    ]);
    return { ok: true, detail, rooms: rooms || [] };
  } catch (err) {
    console.error('🔴 Otel detay hatası:', err.message);
    return { ok: false, error: 'DETAIL_UNREACHABLE' };
  }
}

// Sistemde otel bulunan şehirleri facet'ten çeker (öneri için).
async function getAvailableCities(limit = 8) {
  try {
    const data = await searchHotels({ size: 0 });
    const cityFacet = (data.facets && data.facets.cityName) || [];
    return cityFacet.slice(0, limit).map((f) => f.value);
  } catch {
    return [];
  }
}

module.exports = { searchByCriteria, getHotelDetail, PAGE_SIZE };
