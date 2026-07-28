// ============================================================
//  VALIDATORS KATMANI - Kriter doğrulayıcıları
//  Her fonksiyon SAF: girdi alır, { ok, value, error } döner.
//  WhatsApp'ı da state'i de BİLMEZ -> kolayca test edilir, her yerde kullanılır.
//
//  Sözleşme (contract):
//    ok:    doğrulama başarılı mı? (true/false)
//    value: başarılıysa TEMİZLENMİŞ/tipli değer (city string, guests number, ...)
//    error: başarısızsa kullanıcıya gösterilecek açıklama
// ============================================================

const { birlesikTemizle } = require('../utils/turkish');

// --- Şehir: boş olmasın, en az 2 harf + Title Case'e normalize ---
function validateCity(input) {
  const raw = (input || '').trim();
  if (raw.length < 2) {
    return { ok: false, error: '❌ Geçerli bir şehir adı yaz (en az 2 harf). Örn: Amsterdam' };
  }

  // Backend'in city filtresi büyük/küçük harfe DUYARLI ve "Title Case" saklıyor.
  // Kullanıcı ne yazarsa yazsın (amsterdam / AMSTERDAM) -> "Amsterdam"a çeviririz.
  // birlesikTemizle: "İzmir".toLowerCase() -> "i̇zmir" (birleşik nokta) sorununu giderir.
  // Çok kelimeli şehirler için her kelimenin ilk harfini büyütürüz (ör. "The Hague").
  const city = birlesikTemizle(raw.toLowerCase())
    .split(/\s+/)
    .filter(Boolean)
    .map((w) => w.charAt(0).toUpperCase() + w.slice(1))
    .join(' ');

  return { ok: true, value: city };
}

// --- Kişi sayısı: 1-20 arası TAM SAYI ---
function validateGuests(input) {
  const raw = (input || '').trim();
  const n = Number(raw); // "4" -> 4 ; "dört" -> NaN

  if (!Number.isInteger(n) || n <= 0 || n > 20) {
    return { ok: false, error: '❌ Kişi sayısı 1-20 arası bir tam sayı olmalı. Örn: 2' };
  }
  return { ok: true, value: n }; // DİKKAT: string değil, gerçek sayı döndük
}

// --- Tarih: YYYY-AA-GG formatı + gerçek/geçerli bir tarih olmalı ---
function validateDate(input) {
  const s = (input || '').trim();

  // 1) Format kontrolü (regex): tam olarak 4-2-2 rakam ve tireler
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(s);
  if (!m) {
    return { ok: false, error: '❌ Tarih formatı YYYY-AA-GG olmalı. Örn: 2026-08-15' };
  }

  // 2) Gerçekten var olan bir tarih mi? (örn 2026-13-40 formatı geçse de tarih değil)
  const d = new Date(`${s}T00:00:00`);
  if (Number.isNaN(d.getTime())) {
    return { ok: false, error: '❌ Böyle bir tarih yok. Örn: 2026-08-15' };
  }

  return { ok: true, value: s }; // normalize edilmiş ISO tarih (YYYY-AA-GG)
}

// --- Gece sayısı: 1-30 arası TAM SAYI ---
function validateNights(input) {
  const raw = (input || '').trim();
  const n = Number(raw);

  if (!Number.isInteger(n) || n <= 0 || n > 30) {
    return { ok: false, error: '❌ Gece sayısı 1-30 arası bir tam sayı olmalı. Örn: 5' };
  }
  return { ok: true, value: n };
}

module.exports = { validateCity, validateGuests, validateDate, validateNights };
