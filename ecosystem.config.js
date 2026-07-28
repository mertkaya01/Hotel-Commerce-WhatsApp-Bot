// ============================================================
//  pm2 yapılandırması — botu her zaman ayakta tutar.
//  Çalıştır:  pm2 start ecosystem.config.js
//             pm2 logs hotel-wa-bot     (canlı log)
//             pm2 save && pm2 startup    (yeniden başlatmada otomatik açılış)
// ============================================================

module.exports = {
  apps: [
    {
      name: 'hotel-wa-bot',
      script: 'index.js',

      // whatsapp-web.js TEK oturum kullanır -> sadece 1 instance olmalı.
      instances: 1,
      exec_mode: 'fork',

      autorestart: true, // çökerse otomatik yeniden başlat
      watch: false, // kod değişince otomatik restart İSTEMİYORUZ (oturum kopmasın)
      max_memory_restart: '600M', // Chromium şişerse güvenli restart

      // .env'i uygulama kendi yüklüyor (dotenv); burada sadece ortam bayrağı.
      env: {
        NODE_ENV: 'production',
      },

      // Loglar (klasör .gitignore'da)
      out_file: './logs/out.log',
      error_file: './logs/err.log',
      time: true, // log satırlarına zaman damgası
    },
  ],
};
