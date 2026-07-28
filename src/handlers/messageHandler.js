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
const { asciiFold } = require('../utils/turkish');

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

// Tek otelin detayını + odalarını biçimlendirir.
function formatDetail(detail, rooms, guests) {
  const satir = [];
  satir.push(`🏨 *${detail.name}*`);
  satir.push(`${yildiz(detail.rating)} · 📍 ${detail.cityName}, ${detail.countryName}`);
  if (detail.minPrice != null) satir.push(`💰 En ucuz oda: ${detail.minPrice} TL'den`);
  if (detail.address) satir.push(`📌 ${detail.address}`);
  if (detail.phoneNumber) satir.push(`📞 ${detail.phoneNumber}`);
  if (detail.websiteUrl) satir.push(`🌐 ${detail.websiteUrl}`);
  if (detail.description) satir.push(`\n📝 ${kisalt(detail.description, 240)}`);
  if (detail.facilities) satir.push(`✨ ${kisalt(detail.facilities, 160)}`);

  // Odalar (ucuzdan pahalıya, ihtiyaca uyanlar ✅)
  satir.push('');
  if (!rooms || rooms.length === 0) {
    satir.push('🛏️ Oda bilgisi bulunamadı.');
  } else {
    satir.push('🛏️ *Odalar* (ucuzdan pahalıya):');
    [...rooms]
      .sort((a, b) => Number(a.pricePerNight) - Number(b.pricePerNight))
      .slice(0, 6)
      .forEach((o) => {
        const uygun = o.capacity >= guests ? ' ✅' : '';
        satir.push(`• ${o.roomType} (${o.capacity} kişilik) · ${o.pricePerNight} TL/gece${uygun}`);
      });
    satir.push(`_(✅ = ${guests} kişilik ihtiyacına uygun)_`);
  }

  satir.push('');
  satir.push('👉 Başka otel: *numara* · 📋 Listeye dön: *liste* · 🔄 Yeni arama: *merhaba*');
  return satir.join('\n');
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

      // Numara ile DETAY (A şıkkı)
      const secim = Number(input);
      if (Number.isInteger(secim) && secim >= 1 && secim <= session.results.hotels.length) {
        const hotel = session.results.hotels[secim - 1];
        const detaySonuc = await getHotelDetail(hotel.hotelCode);
        if (!detaySonuc.ok) return '⚠️ Otel detayı alınamadı, tekrar dener misin?';
        return formatDetail(detaySonuc.detail, detaySonuc.rooms, session.data.guests);
      }

      // Anlaşılmadı -> yönlendir
      return `Anlamadım 🤔\n👉 Detay için *numara* (1-${session.results.hotels.length}), sonraki sayfa için *daha*, yeni arama için *merhaba* yaz.`;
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
