# 🏨 WhatsApp Otel Arama Botu (Proje 3)

State Management + katmanlı mimari ile kullanıcıdan adım adım arama kriterlerini toplayıp,
mevcut **Java REST API**'yi (BFF deseni) tüketen bir WhatsApp botu.
Node.js veritabanına DEĞİL, Java backend'e HTTP ile bağlanır.

---

## 🏗️ Mimari (katmanlı)

```
[Kullanıcı - WhatsApp]
        ⇅
index.js                         PRESENTATION  → sadece WhatsApp (al/gönder, döngü koruması)
        ⇅ handleMessage(userId, text)
src/handlers/messageHandler.js   HANDLER       → FSM sürücüsü + mesaj biçimleme
        ⇅
src/state/                       STATE         → sessionStore (Map) + states (FSM durakları)
src/validators/                  VALIDATION    → saf doğrulayıcılar (city/guests/date/nights)
        ⇅ searchByCriteria / getHotelDetail
src/services/hotelSearchService  SERVICE       → iş mantığı (ara, yorumla, fuzzy, filtre)
        ⇅
src/clients/hotelApiClient.js    API CLIENT    → axios + retry (transport)
        ⇅ HTTP
[Java REST API]  →  H2 + Apache Solr
```

- **Config:** `src/config/apiConfig.js` — backend adresini `.env`'den okur.
- **Utils:** `src/utils/turkish.js` — `asciiFold`, `birlesikTemizle` (Türkçe eşleşme).

Her katman yalnızca komşusuyla konuşur. Handler HTTP bilmez; Client iş mantığı bilmez.
Backend adresi değişse → sadece `.env`; endpoint değişse → sadece Client.

---

## 💬 Konuşma akışı (FSM)

```
IDLE → ASK_CITY → ASK_GUESTS → ASK_CHECKIN → ASK_NIGHTS → RESULTS ⇄ (detay/filtre/sayfa)
                                                              ↘ (sonuç yok/hata) → DONE
```

**Kullanıcı komutları (RESULTS):**
- `numara` (1-5) → otel detayı + odalar
- `daha` → sonraki sayfa · `liste` → listeye dön
- `5 yıldız` / `1000 altı` / `500 üstü` → filtre · `temizle` → filtreyi kaldır
- `merhaba` → yeni arama
- Her an: `iptal` / `baştan` / `sıfırla` / `yeniden` → sıfırla

---

## 🔧 Kurulum & Çalıştırma

```bash
npm install
# .env içindeki HOTEL_API_BASE_URL'i ayarla (deployed varsayılan, local için yorumu aç)
npm start
```

Terminalde QR çıkar → telefonda **WhatsApp > Bağlı Cihazlar** ile okut.
Tek telefonla test: **kendine mesaj** at (bot yalnızca `fromMe` mesajlarını işler).

---

## 🔐 Güvenlik notları

- **Sırlar koda gömülü değil:** URL `.env`'den. `.env` ve `.wwebjs_auth/` `.gitignore`'da
  (oturum anahtarı = WhatsApp erişimi; asla paylaşma).
- **Girdi doğrulama:** Tüm kullanıcı girdisi normalize + doğrulanır; kirli veri içeri girmez.
- **Injection'a kapalı:** Query parametreleri axios ile, path ise `encodeURIComponent` ile
  kodlanır. `hotelCode` backend'in kendi ürettiği koddur (ham kullanıcı girdisi değil).
- **Yetki sınırı:** Bot yalnızca hesap sahibinin (`fromMe`) mesajlarına yanıt verir — dışarıdan
  kimse tetikleyemez.
- **Hata sızıntısı yok:** Kullanıcıya genel mesaj; ayrıntı yalnızca sunucu log'una.
- **Salt-okunur:** Sadece public arama endpoint'i tüketilir; ödeme/kimlik/yazma işlemi yok.

**Üretim için notlar (bu kapsam dışı):** çoklu kullanıcı için `message` olayı, oturumlar için
TTL/eviction (şu an bellek içi Map), istek başına rate-limit, PII log maskeleme.

---

## ✅ Test senaryoları (kendine mesaj at)

| Adım | Yaz | Beklenen |
|---|---|---|
| Geçersiz girdi | `merhaba` → `x` | "en az 2 harf" reddi |
| Mutlu yol | `Dalaman` → `2` → `2026-08-15` → `3` | numaralı liste |
| Detay | `1` | otel detayı + odalar (✅ = kişi sayısına uygun) |
| Sayfalama | `daha` / `liste` | sonraki sayfa / listeye dön |
| Filtre | `4 yıldız` / `1000 altı` / `temizle` | daralt / kaldır |
| Türkçe şehir | `izmir` / `İzmir` / `şile` | tutarlı sonuç (fuzzy/exact) |
| Reset | `bastan` / `iptal` | sıfırla |

---

## 🧰 Araçlar (%100 ücretsiz)
Node.js · whatsapp-web.js · axios · dotenv · qrcode-terminal · in-memory Map
