# 🏨 Hotel Reservation WhatsApp Bot

WhatsApp üzerinden **otel arama + rezervasyon** botu. Kullanıcıdan adım adım kriter toplar,
mevcut **Java REST API**'yi (BFF deseni) tüketir; kullanıcı otel/oda seçip **kendi hesabıyla**
(pairing) rezervasyon yapar. Node.js veritabanına DEĞİL, Java backend'e HTTP ile bağlanır.

---

## 🏗️ Mimari (katmanlı)

```
[Kullanıcı - WhatsApp]
        ⇅
index.js                          PRESENTATION → WhatsApp (al/gönder, döngü koruması)
        ⇅ handleMessage(userId, text)
src/handlers/messageHandler.js    HANDLER      → FSM sürücüsü + mesaj biçimleme
        ⇅
src/state/                        STATE        → sessionStore (Map) + states (FSM durakları)
src/validators/                   VALIDATION   → saf doğrulayıcılar (city/guests/date/nights)
src/services/hotelSearchService   SERVICE      → arama iş mantığı (fuzzy, filtre, öneri)
src/services/authService          SERVICE      → pairing oturumları (userId → JWT)
src/services/reservationService   SERVICE      → rezervasyon iş mantığı (withUserAuth)
        ⇅
src/clients/*                     API CLIENT   → axios + retry (hotel / auth / reservation)
        ⇅ HTTP (+ Bearer JWT)
[Java REST API]  →  H2 + Apache Solr
```

- **Config:** `src/config/apiConfig.js` — backend adresi `.env`'den.
- **Utils:** `src/utils/turkish.js` — `asciiFold`, `birlesikTemizle` (Türkçe eşleşme).

Her katman yalnızca komşusuyla konuşur. Handler HTTP bilmez; Client iş mantığı bilmez.

---

## 💬 Akış (FSM)

```
IDLE → ASK_CITY → ASK_GUESTS → ASK_CHECKIN → ASK_NIGHTS → RESULTS
     → SELECT_ROOM → CONFIRM_RESERVATION → (rezervasyon) → DONE
                       ↘ bağlı değilse → AWAIT_PAIR_CODE → (geri döner)
```

**Komutlar:**
- Arama: `merhaba` → şehir → kişi → giriş tarihi → gece
- Liste: `numara` (detay) · `daha` · `liste` · `5 yıldız`/`1000 altı`/`500 üstü`/`temizle`
- Oda/Onay: `oda numarası` → `evet` / `hayır`
- Hesap: `bağlan` (pairing) · `rezervasyonlarım` · `iptal <No>`
- Her an: `menü` · `iptal`/`baştan`/`sıfırla` (aramayı sıfırla)

---

## 🔐 Kimlik: Pairing (kullanıcı-başına)

Rezervasyon **giriş yapmış kullanıcı** ister. Parola sohbette **toplanmaz**. Bunun yerine:

1. Kullanıcı web sitesinde giriş yapar, **6 haneli pairing kodu** üretir
   (backend: `POST /api/pairing/start`, Bearer JWT gerekli).
2. Botta `bağlan` yazıp kodu gönderir.
3. Bot kodu JWT'ye çevirir (`POST /api/pairing/redeem`, public) ve WhatsApp id'sine özel saklar.
4. Rezervasyonlar bu token'la (`Authorization: Bearer`) yapılır.

> Kod üretimi için web'de bir "WhatsApp Bağla" butonu eklenebilir; test için Swagger UI'dan
> (login → `/api/pairing/start`, Bearer token ile) kod üretilebilir.

---

## 🔧 Kurulum

```bash
npm install
cp .env.example .env   # değerleri doldur
npm start              # QR çıkar → WhatsApp > Bağlı Cihazlar ile okut
```

`.env`:
```
HOTEL_API_BASE_URL=http://localhost:8080   # ya da deployed URL
```
Tek telefonla test: **kendine mesaj** at (bot yalnızca `fromMe` mesajlarını işler).

---

## 🚀 Deploy (pm2 — always-on)

```bash
npm i -g pm2
pm2 start ecosystem.config.js     # botu başlat
pm2 logs hotel-wa-bot             # canlı log (ilk açılışta QR burada)
pm2 save && pm2 startup           # makine yeniden açılınca otomatik başlat
```

- `instances: 1` — whatsapp-web.js tek oturum kullanır, çoklu instance OLMAZ.
- Oturum `.wwebjs_auth/` içinde kalıcı → yeniden başlatınca QR tekrar İSTEMEZ.
- `.wwebjs_auth/`, `.env`, `logs/` git dışıdır.

---

## 🔐 Güvenlik

- Sırlar koda gömülü değil: URL + kimlikler `.env`'de (git dışı). JWT yalnızca bellekte, maskeli.
- Tüm kullanıcı girdisi doğrulanır/normalize edilir; injection kapalı (axios params + `encodeURIComponent`).
- Bot yalnızca hesap sahibine (`fromMe`) yanıt verir. Hata detayı kullanıcıya sızmaz.
- Rezervasyon (WRITE) yalnızca **kesin onaydan** (`evet`) sonra atılır.

**Üretim notları:** oturumlar için TTL/eviction (şu an in-memory Map), pairing kodları için Redis/DB,
rate-limit, PII log maskeleme, çoklu kullanıcı için `message` olayı.

---

## 🧰 Araçlar (%100 ücretsiz)
Node.js · whatsapp-web.js · axios · dotenv · qrcode-terminal · pm2 · Java/Spring backend
