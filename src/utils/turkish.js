// ============================================================
//  UTILS - Türkçe metin yardımcıları
//  Türkçe'nin özel harflerinden kaynaklı eşleşme sorunlarını çözer.
// ============================================================

// toLowerCase sonrası oluşabilen birleşik (combining) diakritik işaretleri siler.
// NEDEN: JS'te "İ".toLowerCase() -> "i" + U+0307 (görünmez birleşik nokta) üretir.
// Bu işaret exact/fuzzy eşleşmeyi bozar (örn. "İzmir" hiç sonuç vermez).
function birlesikTemizle(s) {
  return String(s || '').replace(/[̀-ͯ]/g, '');
}

// Türkçe karakterleri ASCII karşılıklarına indirger (ş->s, ı->i, ğ->g ...).
// NEDEN: Kullanıcı ya da veri bazen diakritiksiz yazıyor. İkisini eşleştirmek
// için ortak bir "sade" forma indiriyoruz.
function asciiFold(s) {
  const harita = {
    ş: 's', Ş: 'S', ı: 'i', İ: 'I', ğ: 'g', Ğ: 'G',
    ü: 'u', Ü: 'U', ö: 'o', Ö: 'O', ç: 'c', Ç: 'C',
  };
  return birlesikTemizle(String(s || '').replace(/[şŞıİğĞüÜöÖçÇ]/g, (c) => harita[c] || c));
}

module.exports = { asciiFold, birlesikTemizle };
