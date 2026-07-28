// ============================================================
//  PROJE 3 - PRESENTATION LAYER (Sunum Katmanı)
//  Görevi TEK: WhatsApp ile konuşmak.
//  Mesajı alır -> Handler katmanına verir -> dönen cevabı gönderir.
//  İŞ MANTIĞI / STATE BURADA YOK. (Onlar alt katmanlarda.)
// ============================================================

// .env dosyasını EN BAŞTA yükle: alttaki modüller (config) env'i okuyabilsin.
require('dotenv').config();

const { Client, LocalAuth } = require('whatsapp-web.js');
const qrcode = require('qrcode-terminal');

// Handler katmanı: konuşma mantığını buraya devrediyoruz
const { handleMessage } = require('./src/handlers/messageHandler');

// Botun kendi gönderdiği mesajları tanımak için görünmez işaret (U+200B).
// Kullanıcı bunu GÖREMEZ; kod, botun kendi çıktısını ayırt etmek için kullanır.
const BOT_MARK = '​';

const client = new Client({
  authStrategy: new LocalAuth(),
  puppeteer: {
    headless: true,
    args: ['--no-sandbox', '--disable-setuid-sandbox'],
  },
});

console.log('⏳ İstemci başlatılıyor... (ilk açılışta Chromium 30-60 sn sürebilir)');

// --- Yaşam döngüsü olayları ---
client.on('qr', (qr) => {
  console.log('📱 WhatsApp > Ayarlar > Bağlı Cihazlar > Cihaz Bağla');
  console.log('   Aşağıdaki QR kodu okut:\n');
  qrcode.generate(qr, { small: true });
});

client.on('loading_screen', (percent, message) => {
  console.log(`🔄 Yükleniyor... %${percent} - ${message}`);
});

client.on('authenticated', () => {
  console.log('🔐 Kimlik doğrulandı, oturum kaydedildi.');
});

client.on('auth_failure', (msg) => {
  console.error('❌ Kimlik doğrulama hatası:', msg);
});

client.on('disconnected', (reason) => {
  console.error('🔌 Bağlantı koptu:', reason);
});

client.on('ready', () => {
  console.log('\n✅ Bot hazır! Kendine "merhaba" yazarak dene.');
});

// --- Ana mesaj akışı ---
client.on('message_create', async (message) => {
  // 1) Tek telefon testi: sadece kendi yazdığın mesajlar
  if (!message.fromMe) return;

  // 2) DÖNGÜ KORUMASI: botun kendi cevabı da fromMe'dir ve bu olayı yeniden
  //    tetikler. Görünmez işaretle başlıyorsa bu botun KENDİ mesajıdır -> çık.
  //    (Yoksa bot, kendi sorduğu soruyu kullanıcının cevabı sanıp bozulur.)
  if (message.body.startsWith(BOT_MARK)) return;

  const userId = message.from; // oturum anahtarımız (kullanıcı kimliği)
  console.log(`⬅️  ${userId}: "${message.body}"`);

  try {
    // 3) Konuşma mantığını handler'a devret (Presentation iş mantığı bilmez)
    const reply = await handleMessage(userId, message.body);

    // 4) Dönen cevabı, görünmez işaretle başlatarak gönder
    if (reply) {
      await client.sendMessage(userId, BOT_MARK + reply);
      console.log('➡️  Bot cevabı gönderildi.');
    }
  } catch (err) {
    console.error('💥 Mesaj işlenirken hata:', err);
    await client.sendMessage(userId, BOT_MARK + 'Bir hata oluştu, lütfen tekrar dene.');
  }
});

// İstemciyi başlat
client.initialize().catch((err) => {
  console.error('💥 İstemci başlatılamadı:', err);
});
