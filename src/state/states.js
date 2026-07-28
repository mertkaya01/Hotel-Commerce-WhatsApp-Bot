// ============================================================
//  STATE MANAGEMENT KATMANI - Durak (state) tanımları
//  Konuşmanın geçebileceği tüm "duraklar" burada tek yerde durur.
// ============================================================

// Neden bir obje/sabit? Kod içinde 'ASK_CITY' gibi düz metin yazmak yerine
// STATES.ASK_CITY kullanırız. Yazım hatası yaparsak (örn 'ASK_CTY')
// program anında hata verir; düz metinde ise sessizce yanlış çalışır.
const STATES = {
  IDLE: 'IDLE',             // boşta - henüz arama başlamadı
  ASK_CITY: 'ASK_CITY',     // kullanıcıdan şehir bekleniyor
  ASK_GUESTS: 'ASK_GUESTS', // kullanıcıdan kişi sayısı bekleniyor
  ASK_CHECKIN: 'ASK_CHECKIN', // kullanıcıdan GİRİŞ tarihi bekleniyor
  ASK_NIGHTS: 'ASK_NIGHTS', // kullanıcıdan KAÇ GECE bekleniyor
  RESULTS: 'RESULTS',       // liste gösterildi: numara(detay) / "daha"(sayfa) bekleniyor
  SELECT_ROOM: 'SELECT_ROOM', // otel detayı gösterildi: oda numarası bekleniyor
  CONFIRM_RESERVATION: 'CONFIRM_RESERVATION', // rezervasyon onayı bekleniyor (evet/hayır)
  AWAIT_PAIR_EMAIL: 'AWAIT_PAIR_EMAIL', // "bağlan" sonrası e-posta bekleniyor
  AWAIT_PAIR_CODE: 'AWAIT_PAIR_CODE', // e-postaya giden 6 haneli kod bekleniyor
  DONE: 'DONE',             // arama bitti (sonuç yok/hata) - yeni arama bekleniyor
};

module.exports = { STATES };
