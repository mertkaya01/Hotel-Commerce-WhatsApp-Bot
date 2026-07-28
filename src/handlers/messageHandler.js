// ============================================================
//  HANDLER KATMANI - Konuşma yönlendiricisi (FSM sürücüsü)
//  Presentation katmanından çağrılır. WhatsApp'ı HİÇ BİLMEZ.
//  Girdi : kullanıcı id + kullanıcının yazdığı ham metin
//  Çıktı : bota gönderilecek cevap metni (düz string)
//
//  Neden WhatsApp'ı bilmiyor? Çünkü bu katman "konuşma mantığı"dır.
//  Yarın Telegram'a geçsek bu dosya AYNEN kalır; sadece Presentation değişir.
// ============================================================

const { STATES } = require('../state/states');
const { getSession, resetSession } = require('../state/sessionStore');
const {
  validateCity,
  validateGuests,
  validateDate,
  validateNights,
} = require('../validators/criteriaValidators');
const { searchByCriteria, getHotelDetail } = require('../services/hotelSearchService');
const {
  reserve,
  getMyReservations,
  cancelReservation,
} = require('../services/reservationService');
const { asciiFold } = require('../utils/turkish');
const { requestCode, verifyCode, isPaired } = require('../services/authService');

// Giriş tarihi + gece sayısından çıkış tarihini türetir (ISO: YYYY-AA-GG).
// Kullanıcı çıkışı hiç yazmadı; biz TEMİZ/tipli veriden hesaplıyoruz.
// DİKKAT: Tüm hesabı UTC'de yapıyoruz ki yerel saat dilimi kaymaları
// (off-by-one bug) olmasın.
function cikisTarihiHesapla(checkInISO, nights) {
  const [y, m, d] = checkInISO.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d)); // ay 0-tabanlı: m-1
  dt.setUTCDate(dt.getUTCDate() + nights);
  return dt.toISOString().slice(0, 10);
}

// Java'nın rating enum'unu (FIVE_STAR...) okunur yıldıza çevirir.
function yildiz(rating) {
  const harita = {
    FIVE_STAR: '★★★★★',
    FOUR_STAR: '★★★★',
    THREE_STAR: '★★★',
    TWO_STAR: '★★',
    ONE_STAR: '★',
    UNRATED: 'puansız',
  };
  return harita[rating] || rating;
}

// Uzun metni temizler + kısaltır: HTML etiketlerini atar, boşlukları sadeleştirir.
// (Backend'in description/facilities alanları ham HTML içerebiliyor.)
function kisalt(s, n) {
  const t = String(s || '')
    .replace(/<[^>]*>/g, ' ') // <p>, <br> gibi etiketleri temizle
    .replace(/&nbsp;/g, ' ')
    .replace(/&amp;/g, '&')
    .replace(/\s+/g, ' ')
    .trim();
  return t.length > n ? `${t.slice(0, n - 1)}…` : t;
}

// Kriterleri tek satırlık kompakt başlık yapar (liste/detay üstünde durur).
function kriterBasligi(data) {
  const checkOut = cikisTarihiHesapla(data.checkIn, data.nights);
  return `📋 ${data.city} · ${data.guests} kişi · ${data.checkIn}→${checkOut} (${data.nights} gece)`;
}

// Aktif filtreleri okunur tek satıra çevirir (boşsa boş string).
function filtreOzeti(filters = {}) {
  const parcalar = [];
  if (filters.rating) parcalar.push(`${yildiz(filters.rating)}`);
  if (filters.minPrice != null) parcalar.push(`≥${filters.minPrice} TL`);
  if (filters.maxPrice != null) parcalar.push(`≤${filters.maxPrice} TL`);
  return parcalar.length ? `\n🔧 Filtre: ${parcalar.join(' · ')} (kaldır: *temizle*)` : '';
}

// Arama sayfasını numaralı liste + menü olarak biçimlendirir.
function formatList(data, res, filters = {}) {
  const totalPages = Math.max(1, Math.ceil(res.totalResults / res.size));
  const pageNo = res.page + 1;

  const liste = res.hotels
    .map(
      (h, i) =>
        `*${i + 1}.* ${h.name}\n` +
        `    ${yildiz(h.rating)} · 💰 ${h.minPrice} TL'den · 📍 ${h.cityName}`,
    )
    .join('\n');

  const dahaVar = pageNo < totalPages;
  const menu =
    `\n\n👉 Detay için *numara* yaz (1-${res.hotels.length})` +
    (dahaVar ? `\n➡️ Sonraki sayfa: *daha*` : '') +
    `\n🎚️ Filtre: *5 yıldız* · *1000 altı* · *500 üstü*` +
    `\n🔄 Yeni arama: *merhaba*`;

  // Tam eşleşme mi, "ilgili sonuçlar" mı?
  const baslik = res.fuzzy
    ? `🔎 *${data.city}* için tam eşleşme yok — ilgili ${res.totalResults} sonuç (sayfa ${pageNo}/${totalPages})`
    : `🏨 *${data.city}* — ${res.totalResults} otel (sayfa ${pageNo}/${totalPages})`;

  return `${kriterBasligi(data)}${filtreOzeti(filters)}\n\n${baslik}\n\n${liste}${menu}`;
}

// Kullanıcı mesajından filtre komutunu ayrıştırır (Türkçe-duyarsız).
// Döner: { rating } | { minPrice } | { maxPrice } | { clear:true } | null
function parseFilter(lower) {
  const s = asciiFold(lower).trim();

  if (s === 'temizle' || s === 'filtreyi kaldir' || s === 'filtre kaldir') {
    return { clear: true };
  }

  // Yıldız: "5 yildiz" / "puan 5"
  let m = s.match(/(\d)\s*yildiz/) || s.match(/puan\s*(\d)/);
  if (m) {
    const enumMap = { 1: 'ONE_STAR', 2: 'TWO_STAR', 3: 'THREE_STAR', 4: 'FOUR_STAR', 5: 'FIVE_STAR' };
    if (enumMap[m[1]]) return { rating: enumMap[m[1]] };
  }
  // Max fiyat: "1000 alti" / "max 1000"
  m = s.match(/(\d+)\s*(?:tl\s*)?alti/) || s.match(/max\s*(\d+)/);
  if (m) return { maxPrice: Number(m[1]) };
  // Min fiyat: "500 ustu" / "min 500"
  m = s.match(/(\d+)\s*(?:tl\s*)?ustu/) || s.match(/min\s*(\d+)/);
  if (m) return { minPrice: Number(m[1]) };

  return null;
}

// Tek otelin detayını + NUMARALI odalarını biçimlendirir (oda seçimi için).
// rooms: gösterilecek (sıralı/kısaltılmış) oda listesi — numaralar bununla eşleşir.
function formatDetail(detail, rooms, guests) {
  const satir = [];
  satir.push(`🏨 *${detail.name}*`);
  satir.push(`${yildiz(detail.rating)} · 📍 ${detail.cityName}, ${detail.countryName}`);
  if (detail.minPrice != null) satir.push(`💰 En ucuz oda: ${detail.minPrice} TL'den`);
  if (detail.address) satir.push(`📌 ${detail.address}`);
  if (detail.phoneNumber) satir.push(`📞 ${detail.phoneNumber}`);
  if (detail.description) satir.push(`\n📝 ${kisalt(detail.description, 200)}`);

  satir.push('');
  if (!rooms || rooms.length === 0) {
    satir.push('🛏️ Bu otelde seçilebilir oda yok.');
    satir.push('\n📋 Listeye dön: *liste* · 🔄 Yeni arama: *merhaba*');
  } else {
    satir.push('🛏️ *Odalar* (ucuzdan pahalıya):');
    rooms.forEach((o, i) => {
      const uygun = o.capacity >= guests ? ' ✅' : '';
      satir.push(`*${i + 1}.* ${o.roomType} (${o.capacity} kişilik) · ${o.pricePerNight} TL/gece${uygun}`);
    });
    satir.push(`_(✅ = ${guests} kişilik ihtiyacına uygun)_`);
    satir.push('\n👉 Rezervasyon için *oda numarası* yaz · 📋 Liste: *liste* · 🔄 *merhaba*');
  }
  return satir.join('\n');
}

// Oluşan rezervasyonu WhatsApp mesajına çevirir.
function formatReservation(r) {
  return (
    `🎉 *Rezervasyon oluşturuldu!*\n\n` +
    `🧾 No: ${r.id}\n` +
    `🏨 ${r.hotelName}\n` +
    `🛏️ ${r.roomType}${r.roomNumber ? ` (Oda ${r.roomNumber})` : ''}\n` +
    `📅 ${r.checkIn} → ${r.checkOut} (${r.nights} gece)\n` +
    `💰 Toplam: ${r.totalPrice} TL\n` +
    `📌 Durum: ${r.status}\n\n` +
    `Yeni arama için *merhaba* yaz.`
  );
}

// Basit e-posta format kontrolü.
function gecerliEmail(s) {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(String(s || '').trim());
}

// --- Pairing / menü metinleri ---
function baglanTalimat() {
  return (
    '🔗 *Hesap bağlama*\n\n' +
    'Rezervasyon kendi hesabınla yapılır. Bağlamak için:\n' +
    '1) Otel sitesine üye olduğun *e-posta adresini* buraya yaz.\n' +
    '2) O adrese 6 haneli bir kod göndereceğim.\n' +
    '3) Gelen kodu bana yaz — tamam!\n\n' +
    'Şimdi *e-posta adresini* yaz (vazgeçmek için *iptal*).'
  );
}
function pairPromptMetni() {
  return '🔒 Bu işlem için hesabını bağlaman gerekiyor.\n\nBaşlamak için *bağlan* yaz.';
}
function tokenExpiredMetni() {
  return '⏰ Bağlantının süresi doldu. Lütfen tekrar *bağlan* yaz.';
}
function menuMetni() {
  return (
    '🤖 *Komutlar*\n\n' +
    '🔎 *merhaba* — otel araması başlat\n' +
    '🔗 *bağlan* — hesabını bağla (rezervasyon için)\n' +
    '📋 *rezervasyonlarım* — rezervasyonlarını gör\n' +
    '❌ *iptal <No>* — bir rezervasyonu iptal et\n' +
    '🔄 *iptal* / *baştan* — mevcut aramayı sıfırla\n' +
    '❓ *menü* — bu listeyi göster'
  );
}

// "Rezervasyonlarım" listesini biçimlendirir (aktifler; iptal edilenler gizli).
function formatReservationList(sonuc) {
  if (!sonuc.ok) {
    if (sonuc.error === 'NOT_PAIRED') return pairPromptMetni();
    if (sonuc.error === 'TOKEN_EXPIRED') return tokenExpiredMetni();
    return '⚠️ Rezervasyonlar alınamadı, biraz sonra tekrar dener misin?';
  }
  const list = sonuc.reservations || [];
  const aktif = list.filter((r) => String(r.status).toUpperCase() !== 'CANCELLED');
  if (aktif.length === 0) {
    const gecmis = list.length - aktif.length;
    return `📭 Aktif rezervasyonun yok.${gecmis ? ` (${gecmis} iptal edilmiş kayıt)` : ''}\nAramak için *merhaba* yaz.`;
  }
  const satir = aktif
    .map(
      (r) =>
        `🧾 *No ${r.id}* · ${r.hotelName}\n` +
        `   ${r.roomType} · ${r.checkIn}→${r.checkOut} (${r.nights} gece) · ${r.totalPrice} TL · ${r.status}`,
    )
    .join('\n');
  return `📋 *Rezervasyonların:*\n\n${satir}\n\nİptal için: *iptal <No>* (ör. iptal ${aktif[0].id})`;
}

// İptal sonucunu biçimlendirir.
function formatCancel(sonuc, id) {
  if (sonuc.ok) return `✅ Rezervasyon *No ${id}* iptal edildi.`;
  if (sonuc.error === 'NOT_PAIRED') return pairPromptMetni();
  if (sonuc.error === 'TOKEN_EXPIRED') return tokenExpiredMetni();
  if (sonuc.error === 'NOT_FOUND') {
    return `😕 *No ${id}* bulunamadı (zaten iptal edilmiş ya da sana ait olmayabilir).`;
  }
  return '⚠️ İptal yapılamadı, biraz sonra tekrar dener misin?';
}

// Seçilen oda + kriterlerle rezervasyon ONAY ekranını hazırlar.
function formatConfirm(session) {
  const d = session.data;
  const oda = session.selectedRoom;
  const checkOut = cikisTarihiHesapla(d.checkIn, d.nights);
  const tahmini = (Number(oda.pricePerNight) * d.nights).toFixed(2);
  return (
    `🧾 *Rezervasyon Onayı*\n\n` +
    `🏨 ${session.detail.name}\n` +
    `🛏️ ${oda.roomType} (${oda.capacity} kişilik)\n` +
    `📅 ${d.checkIn} → ${checkOut} (${d.nights} gece)\n` +
    `👥 ${d.guests} kişi\n` +
    `💰 ~${tahmini} TL (${oda.pricePerNight} × ${d.nights} gece) — kesin fiyatı backend hesaplar\n\n` +
    `Onaylıyor musun? *evet* / *hayır*`
  );
}

async function handleMessage(userId, text) {
  // 1) İlgili kullanıcının oturumunu al (yoksa otomatik oluşur)
  const session = getSession(userId);

  // 2) Girdiyi normalize et (kullanıcı girdisine asla ham güvenme)
  const input = (text || '').trim();
  const lower = input.toLowerCase();

  // 3) GLOBAL KOMUTLAR: state'ten BAĞIMSIZ, her an çalışır.
  //    switch'ten ÖNCE bakarız ki kullanıcı hangi durakta olursa olsun
  //    akışı sıfırlayabilsin ("çıkış kapısı"). Kısa devre yapıp döneriz.
  // Türkçe-duyarsız karşılaştırma: "baştan"/"bastan", "sıfırla"/"sifirla" hepsi eşleşir.
  const RESET_KOMUTLARI = ['iptal', 'bastan', 'sifirla', 'reset', 'vazgec', 'yeniden'];
  if (RESET_KOMUTLARI.includes(asciiFold(lower))) {
    resetSession(userId);
    return '🔄 Arama sıfırlandı. Yeni arama için *merhaba* yaz.';
  }

  // 3.5) GLOBAL KOMUTLAR: her durakta çalışır (state'i bozmaz).
  if (['menu', 'yardim', 'komutlar'].includes(asciiFold(lower))) {
    return menuMetni();
  }
  // Hesap bağlama başlat -> e-posta bekle
  if (['baglan', 'giris', 'hesap'].includes(asciiFold(lower))) {
    const pairingDurakta =
      session.step === STATES.AWAIT_PAIR_EMAIL || session.step === STATES.AWAIT_PAIR_CODE;
    if (!pairingDurakta) session.resumeStep = session.step;
    session.step = STATES.AWAIT_PAIR_EMAIL;
    return baglanTalimat();
  }
  // Rezervasyonları görüntüle (bağlı değilse önce bağlan)
  if (['rezervasyonlarim', 'rezervasyonlar', 'kayitlarim'].includes(asciiFold(lower))) {
    if (!isPaired(userId)) return pairPromptMetni();
    return formatReservationList(await getMyReservations(userId));
  }
  // "iptal <No>" -> rezervasyon iptali (bare "iptal" yukarıda RESET idi)
  const iptalMatch = asciiFold(lower).match(/^iptal\s+(\d+)$/);
  if (iptalMatch) {
    if (!isPaired(userId)) return pairPromptMetni();
    const id = Number(iptalMatch[1]);
    return formatCancel(await cancelReservation(userId, id), id);
  }

  // 4) Kullanıcının BULUNDUĞU duraga göre davran (FSM'in kalbi)
  switch (session.step) {
    // -- Boşta: sadece "merhaba" akışı başlatır --
    case STATES.IDLE:
      if (lower === 'merhaba') {
        session.step = STATES.ASK_CITY; // bir sonraki durağa geç
        return 'Merhaba! 👋 Otel araması başlatalım.\n\nHangi *şehirde* arıyorsun?';
      }
      return 'Aramaya başlamak için *merhaba* yaz. 🙂';

    // -- Şehir bekleniyordu: doğrula -> geçerliyse kaydet, değilse tekrar sor --
    case STATES.ASK_CITY: {
      const r = validateCity(input);
      if (!r.ok) return `${r.error}\n\nHangi *şehirde* arıyorsun?`;
      session.data.city = r.value;        // TEMİZLENMİŞ değeri kaydet
      session.step = STATES.ASK_GUESTS;   // sonraki durak
      return `Şehir: *${r.value}* ✅\n\n*Kaç kişi* kalacaksınız?`;
    }

    // -- Kişi sayısı bekleniyordu --
    case STATES.ASK_GUESTS: {
      const r = validateGuests(input);
      if (!r.ok) return `${r.error}\n\n*Kaç kişi* kalacaksınız?`;
      session.data.guests = r.value;      // gerçek SAYI (string değil)
      session.step = STATES.ASK_CHECKIN;
      return `Kişi sayısı: *${r.value}* ✅\n\n*Giriş tarihi* nedir? (örn: 2026-08-15)`;
    }

    // -- Giriş tarihi bekleniyordu --
    case STATES.ASK_CHECKIN: {
      const r = validateDate(input);
      if (!r.ok) return `${r.error}\n\n*Giriş tarihi* nedir? (örn: 2026-08-15)`;
      session.data.checkIn = r.value;
      session.step = STATES.ASK_NIGHTS;
      return `Giriş: *${r.value}* ✅\n\n*Kaç gece* kalacaksınız?`;
    }

    // -- Gece sayısı bekleniyordu: son kriter -> GERÇEK ARAMAYI yap --
    case STATES.ASK_NIGHTS: {
      const r = validateNights(input);
      if (!r.ok) return `${r.error}\n\n*Kaç gece* kalacaksınız?`;
      session.data.nights = r.value;

      // İş mantığını Service'e devret (Handler HTTP/axios BİLMEZ), 0. sayfa
      const sonuc = await searchByCriteria(session.data, 0, session.filters);

      // Hata -> DONE
      if (!sonuc.ok) {
        session.step = STATES.DONE;
        return `${kriterBasligi(session.data)}\n\n⚠️ Şu an otel servisine ulaşılamadı. Biraz sonra *merhaba* ile tekrar dene.`;
      }
      // Sonuç yok -> öneri + DONE
      if (sonuc.hotels.length === 0) {
        session.step = STATES.DONE;
        const oneri =
          sonuc.suggestions && sonuc.suggestions.length
            ? `\n\n💡 Otel bulunan şehirlerden bazıları:\n${sonuc.suggestions.join(', ')}`
            : '';
        return `${kriterBasligi(session.data)}\n\n😕 *${session.data.city}* için otel bulamadım.${oneri}\n\nYeni arama için *merhaba* yaz.`;
      }

      // Başarılı -> sonucu sakla, RESULTS durağına geç
      session.results = {
        page: sonuc.page,
        size: sonuc.size,
        totalResults: sonuc.totalResults,
        hotels: sonuc.hotels,
        fuzzy: sonuc.fuzzy,
      };
      session.step = STATES.RESULTS;
      return formatList(session.data, session.results, session.filters);
    }

    // -- Liste gösteriliyor: numara(detay)/"daha"/filtre/"liste"/"merhaba" --
    case STATES.RESULTS: {
      // Yeni arama
      if (lower === 'merhaba' || lower === 'yeni') {
        resetSession(userId);
        getSession(userId).step = STATES.ASK_CITY;
        return 'Yeni arama başlatalım! 👋\n\nHangi *şehirde* arıyorsun?';
      }

      // Mevcut listeyi yeniden göster
      if (lower === 'liste') {
        return formatList(session.data, session.results, session.filters);
      }

      // Sonraki sayfa (aktif filtrelerle)
      if (['daha', 'devam', 'sonraki', 'more'].includes(lower)) {
        const sonrakiSayfa = session.results.page + 1;
        const totalPages = Math.ceil(session.results.totalResults / session.results.size);
        if (sonrakiSayfa >= totalPages) {
          return 'Son sayfadasın 🙂\n\nDetay için *numara*, yeni arama için *merhaba* yaz.';
        }
        const sonuc = await searchByCriteria(session.data, sonrakiSayfa, session.filters);
        if (!sonuc.ok) return '⚠️ Servise ulaşılamadı, tekrar dener misin?';
        session.results = {
          page: sonuc.page,
          size: sonuc.size,
          totalResults: sonuc.totalResults,
          hotels: sonuc.hotels,
          fuzzy: sonuc.fuzzy,
        };
        return formatList(session.data, session.results, session.filters);
      }

      // Filtre komutları (B): "5 yıldız", "1000 altı", "500 üstü", "temizle"
      const filtre = parseFilter(lower);
      if (filtre) {
        const adayFiltre = filtre.clear ? {} : { ...session.filters, ...filtre };
        const sonuc = await searchByCriteria(session.data, 0, adayFiltre);
        if (!sonuc.ok) return '⚠️ Servise ulaşılamadı, tekrar dener misin?';
        // Yeni filtre hiç sonuç vermezse UYGULAMA; kullanıcıyı bilgilendir.
        if (!filtre.clear && sonuc.hotels.length === 0) {
          return '😕 Bu filtreyle otel yok. Başka bir değer dene ya da *temizle* yaz.';
        }
        session.filters = adayFiltre; // commit
        session.results = {
          page: sonuc.page,
          size: sonuc.size,
          totalResults: sonuc.totalResults,
          hotels: sonuc.hotels,
          fuzzy: sonuc.fuzzy,
        };
        return formatList(session.data, session.results, session.filters);
      }

      // Numara ile DETAY -> oda seçimine geç
      const secim = Number(input);
      if (Number.isInteger(secim) && secim >= 1 && secim <= session.results.hotels.length) {
        const hotel = session.results.hotels[secim - 1];
        const detaySonuc = await getHotelDetail(hotel.hotelCode);
        if (!detaySonuc.ok) return '⚠️ Otel detayı alınamadı, tekrar dener misin?';

        // Gösterilecek odalar (ucuzdan pahalıya, ilk 6) — numaralar bununla eşleşir
        const gosterilenOdalar = [...(detaySonuc.rooms || [])]
          .sort((a, b) => Number(a.pricePerNight) - Number(b.pricePerNight))
          .slice(0, 6);

        session.detail = {
          name: detaySonuc.detail.name,
          hotelCode: hotel.hotelCode,
          rooms: gosterilenOdalar,
        };
        session.selectedRoom = null;
        session.step = STATES.SELECT_ROOM;
        return formatDetail(detaySonuc.detail, gosterilenOdalar, session.data.guests);
      }

      // Anlaşılmadı -> yönlendir
      return `Anlamadım 🤔\n👉 Detay için *numara* (1-${session.results.hotels.length}), sonraki sayfa için *daha*, yeni arama için *merhaba* yaz.`;
    }

    // -- Otel detayı gösterildi: oda numarası bekleniyor --
    case STATES.SELECT_ROOM: {
      if (lower === 'merhaba' || lower === 'yeni') {
        resetSession(userId);
        getSession(userId).step = STATES.ASK_CITY;
        return 'Yeni arama başlatalım! 👋\n\nHangi *şehirde* arıyorsun?';
      }
      if (lower === 'liste') {
        session.step = STATES.RESULTS;
        return formatList(session.data, session.results, session.filters);
      }

      const odalar = (session.detail && session.detail.rooms) || [];
      const secim = Number(input);
      if (Number.isInteger(secim) && secim >= 1 && secim <= odalar.length) {
        session.selectedRoom = odalar[secim - 1];
        session.step = STATES.CONFIRM_RESERVATION;
        return formatConfirm(session);
      }
      return `Anlamadım 🤔\n👉 Rezervasyon için *oda numarası* (1-${odalar.length}), listeye dön *liste*, yeni arama *merhaba*.`;
    }

    // -- Rezervasyon onayı bekleniyor: evet/hayır --
    case STATES.CONFIRM_RESERVATION: {
      if (lower === 'merhaba' || lower === 'yeni') {
        resetSession(userId);
        getSession(userId).step = STATES.ASK_CITY;
        return 'Yeni arama başlatalım! 👋\n\nHangi *şehirde* arıyorsun?';
      }
      if (['hayir', 'geri'].includes(asciiFold(lower))) {
        session.selectedRoom = null;
        session.step = STATES.SELECT_ROOM;
        return 'İptal ettim. Oda seçimine döndük.\n👉 *oda numarası* yaz ya da *liste*.';
      }
      if (['evet', 'onayla', 'tamam'].includes(asciiFold(lower))) {
        // Rezervasyon için hesap BAĞLI olmalı; değilse pairing'e yönlendir (dönüş: CONFIRM)
        if (!isPaired(userId)) {
          session.resumeStep = STATES.CONFIRM_RESERVATION;
          session.step = STATES.AWAIT_PAIR_EMAIL;
          return `🔒 Rezervasyon için önce hesabını bağlamalısın.\n\n${baglanTalimat()}`;
        }

        // Kesin onay alındı -> GERÇEK rezervasyon (WRITE).
        const checkOut = cikisTarihiHesapla(session.data.checkIn, session.data.nights);
        const sonuc = await reserve(userId, {
          roomId: session.selectedRoom.id,
          checkIn: session.data.checkIn,
          checkOut,
        });

        if (!sonuc.ok) {
          if (sonuc.error === 'NOT_PAIRED' || sonuc.error === 'TOKEN_EXPIRED') {
            session.resumeStep = STATES.CONFIRM_RESERVATION;
            session.step = STATES.AWAIT_PAIR_EMAIL;
            return `🔒 Bağlantın gerekiyor (süresi dolmuş olabilir).\n\n${baglanTalimat()}`;
          }
          if (sonuc.error === 'NOT_AVAILABLE') {
            return `😕 Bu oda bu tarihlerde uygun değil${sonuc.message ? ` (${sonuc.message})` : ''}.\nBaşka oda için *hayır*, yeni arama için *merhaba* yaz.`;
          }
          return '⚠️ Rezervasyon yapılamadı, biraz sonra tekrar dener misin? (*evet* / *hayır*)';
        }

        session.step = STATES.DONE; // rezervasyon tamam
        return formatReservation(sonuc.reservation);
      }
      return 'Onaylamak için *evet*, vazgeçmek için *hayır* yaz.';
    }

    // -- Bağlan sonrası: e-posta bekleniyor --
    case STATES.AWAIT_PAIR_EMAIL: {
      if (!gecerliEmail(input)) {
        return '📧 Geçerli bir *e-posta adresi* yaz (üye olduğun adres). Vazgeçmek için *iptal*.';
      }
      const email = input.trim().toLowerCase();
      session.pairEmail = email;
      try {
        await requestCode(email);
      } catch (err) {
        console.error('🔴 Kod isteği hatası:', err.message);
        return '⚠️ Kod gönderilemedi, biraz sonra tekrar dene (ya da *iptal*).';
      }
      session.step = STATES.AWAIT_PAIR_CODE;
      return `📧 *${email}* adresine 6 haneli bir kod gönderdim (kayıtlıysa).\nGelen kutunu (ve spam'i) kontrol et, kodu buraya yaz. (İptal: *iptal*)`;
    }

    // -- E-postaya giden 6 haneli kod bekleniyor --
    case STATES.AWAIT_PAIR_CODE: {
      const kod = input.replace(/\s+/g, '');
      if (!/^\d{6}$/.test(kod)) {
        return '🔢 E-postana gelen *6 haneli* kodu yaz. Yeni kod için *bağlan*, vazgeçmek için *iptal*.';
      }
      try {
        const { email } = await verifyCode(userId, session.pairEmail, kod);
        const resume = session.resumeStep;
        session.resumeStep = null;
        // Rezervasyon onayına dönüyorsak onay ekranını tekrar göster
        if (resume === STATES.CONFIRM_RESERVATION && session.selectedRoom) {
          session.step = STATES.CONFIRM_RESERVATION;
          return `✅ Bağlandın: *${email}* 🎉\n\n${formatConfirm(session)}`;
        }
        session.step = resume || STATES.IDLE;
        return `✅ Bağlandın: *${email}* 🎉\nArtık rezervasyon yapabilirsin. Aramak için *merhaba* yaz.`;
      } catch (err) {
        const status = err.response && err.response.status;
        if (status === 400 || status === 404) {
          return '❌ Kod geçersiz ya da süresi dolmuş. Yeni kod için *bağlan* yaz (ya da *iptal*).';
        }
        console.error('🔴 Doğrulama hatası:', err.message);
        return '⚠️ Bağlantı sırasında hata oldu, tekrar dener misin? (ya da *iptal*)';
      }
    }

    // -- Arama bitti (sonuç yok/hata): yeni arama isteğini karşıla --
    case STATES.DONE:
      if (lower === 'merhaba') {
        resetSession(userId);                    // eski veriyi temizle
        getSession(userId).step = STATES.ASK_CITY;
        return 'Yeni arama başlatalım! 👋\n\nHangi *şehirde* arıyorsun?';
      }
      return 'Arama tamamlandı ✅. Yeni arama için *merhaba* yaz.';

    // -- Beklenmedik durum: güvenli tarafa geç --
    default:
      resetSession(userId);
      return 'Bir sorun oldu, baştan başlayalım. *merhaba* yaz.';
  }
}

module.exports = { handleMessage };
