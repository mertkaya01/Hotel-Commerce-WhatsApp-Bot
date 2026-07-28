// ============================================================
//  STATE MANAGEMENT KATMANI - Oturum Deposu (Session Store)
//  Her kullanıcı için "konuşmanın neresindeyiz + ne topladık"
//  bilgisini tutar. Şimdilik bellekte (in-memory) bir Map.
// ============================================================

const { STATES } = require('./states');

// Neden Map? Her kullanıcının AYRI bir oturumu olmalı. Anahtar = kullanıcı id'si
// (WhatsApp numarası), değer = o kullanıcının oturum nesnesi.
// Böylece 5 kişi aynı anda konuşsa bile birbirine karışmaz.
const sessions = new Map();

// Yeni/temiz bir oturum nesnesi üretir.
function bosOturum() {
  return {
    step: STATES.IDLE, // konuşmanın hangi durağında
    data: {},          // toplanan kriterler: { city, guests, checkIn, nights }
    filters: {},       // aktif filtreler: { rating, minPrice, maxPrice }
    results: null,     // son gösterilen arama sayfası: { page, hotels, totalResults }
    detail: null,      // açılan otel detayı: { name, hotelCode, rooms:[...] }
    selectedRoom: null,// seçilen oda: { id, roomType, capacity, pricePerNight }
  };
}

// Bir kullanıcının oturumunu getirir. Yoksa otomatik oluşturur.
// Neden "yoksa oluştur"? Çağıran kod "var mı yok mu" diye uğraşmasın;
// getSession dediğinde HER ZAMAN geçerli bir oturum eline geçsin.
function getSession(userId) {
  if (!sessions.has(userId)) {
    sessions.set(userId, bosOturum());
  }
  return sessions.get(userId);
}

// Oturumu sıfırlar (kullanıcı "iptal" / "baştan" derse - Modül 6).
function resetSession(userId) {
  sessions.set(userId, bosOturum());
  return sessions.get(userId);
}

module.exports = { getSession, resetSession };
