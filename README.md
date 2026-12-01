# 🏁 BAS GAZA — 81 İL TÜRKİYE ŞAMPİYONASI

TikTok LIVE etkileşimli **araba yarışı turnuvası**. İzleyiciler yorumla (`Destek 34`,
`Destek İstanbul`) şehirlerini destekler; 81 il A–H gruplarına dağıtılır, grup yarışlarından
başlayan bir eleme sistemiyle tek bir Türkiye şampiyonu belirlenir.

> Bağımsız bir oyundur: `canli-dugun/`, `sira-gecesi/` ve kök `bas-gaza/` dosyalarına
> dokunmaz. Her şey `oyunlar/bas-gaza/` klasöründe yaşar.

---

## 🚀 Hızlı Başlangıç

1. **`BASLAT.bat`** dosyasına çift tıkla.
   - Node.js yoksa kurulum uyarısı verir.
   - Paketler yoksa otomatik `npm.cmd install` yapar.
   - Sunucuyu 3200 portunda ayrı pencerede başlatır.
   - **Sahne** penceresini (dikey 9:16, `?clean`) ve **kontrol panelini** açar.
2. Kontrol panelinde **🎲 KURAYI BAŞLAT** ile çekilişi başlat, bitince
   **✅ Kura sonuçlarını onayla**.
3. **🏁 Yarışı başlat** ile grup yarışlarını oynat; her yarıştan sonra
   **✅ Sonucu onayla**.
4. Turnuva kendiliğinden ilerler: Gruplar → Son 32 → Son 16 → Çeyrek Final →
   Yarı Final → (Üçüncülük) → Büyük Final → 🏆 Şampiyon.

| | URL |
|---|---|
| Kontrol paneli | `http://localhost:3200/` |
| Yayın sahnesi (TikTok LIVE Studio'ya yakalanacak) | `http://localhost:3200/?clean` |

---

## 📖 Oyun Akışı

1. **Kura (açılış ekranı)** — 81 il, Fisher-Yates (tohumlu, yeniden üretilebilir)
   karıştırmasıyla A→H sırasıyla doldurulur (A–G: 10, H: 11 şehir).
   Animasyon atlanabilir ama sonuç değişmez. Yeniden çekiliş onay ister.
2. **Grup yarışları** — 8 yarış, her birinde o grubun 10 (veya 11) aracı.
   İlk 4 tura yükselir (toplam 32 takım).
3. **Eleme turları** — Son 32 (16 maç) → Son 16 (8) → Çeyrek Final (4) →
   Yarı Final (2) → Üçüncülük yarışı → Büyük Final (1).
   Aynı gruptan takımlar mümkün olduğunca erken turlarda eşleşmez.
4. **Şampiyon** — Finali kazanan il 🏆 ŞAMPİYON olur; 2. ve 3. de belirlenir.

## 🎮 İzleyici Etkileşimi

| Yorum | Etki |
|---|---|
| `Destek 34`, `destek istanbul`, `DESTEK 06`, `34`, `ankara` | Şehre kısa hız desteği (+ puan) |
| 🎁 Hediye (Küçük) | Destek boost'u |
| 🎁 Hediye (Orta) | Süreli turbo |
| 🎁 Hediye (Büyük) | Super turbo |
| 🎁 Hediye (Özel/roket) | Raket efekti |

- Büyük harf/küçük harf, fazla boşluk ve Türkçe karakter farkları tolere edilir.
- Geçersiz plaka (00, 99…) ve yarışta olmayan şehir **reddedilir** (SSE bildirimi).
- Kullanıcı başına **cooldown** varsayılan 2 sn (panelden değiştirilebilir).
- Hediye, gönderenin **son desteklediği şehre** gider; hiç şehir seçmediyse
  rastgele bölünmez — "şehir seç" bildirimi gösterilir.
- Para/bahis mekaniği **yoktur**. TikTok bağlantısı kopsa yarış durmaz.

## 🎛️ Kontrol Paneli

- **Turnuva**: kura başlat/duraklat/devam/atlama/onayla/sıfırla, tur ilerletme,
  eşleşme tablosu, liderlik tablosu, şampiyon ekranı.
- **Yarış**: başlat/duraklat/devam/yeniden başlat/sonucu onayla.
- **TikTok**: kullanıcı adı bağlan/ayır; otomatik yeniden deneme.
- **Demo**: İstanbul/Ankara/İzmir/rastgele destek, +10 destek, turbo, super turbo,
  hediye simülasyonu, özel yorum, yarış başlat/durdur, yeni yarış.
- **Ayarlar**: süre, hazırlık, geri sayım, cooldown, hız, mesafe, turbo aç/kapa,
  ses, çekiliş hızı, üçüncülük yarışı, otomatik ilerleme… (aralık dışı değer reddedilir)

## 🗂️ Dosyalar

| Dosya | Görev |
|---|---|
| `BASLAT.bat` | Tek tıklaştırmalı başlatıcı |
| `server.js` | HTTP + SSE + TikTok + oyun döngüsü (port 3200, 127.0.0.1) |
| `lib/` | Test edilebilir çekirdek: `store` `cities` `draw` `race` `support` `gifts` `tournament` |
| `iller.json` | 81 il: plaka (01–81), ad, benzersiz renk |
| `gruplar.json` | Varsayılan grup kapasiteleri |
| `hediyeler.json` | Hediye eşleştirme tablosu (id → ad → elmas eşiği) |
| `ayarlar.json` | Ayarlar (TikTok anahtarı dahil — **paylaşma**) |
| `turnuva.json` | Turnuva şablonu |
| `data/` | Kalıcı durum: `tournament-state`, `race-history`, `statistics` (atomik yazım) |
| `public/` | Arayüz: `index.html`, `style.css`, `js/*` (18 modül), Canvas sahne |
| `test/` | `smoke.js` (19 hızlı E2E) · `run-tests.js` (189 birim+E2E+güvenlik) |

## 🧪 Testler

```bash
node test/run-tests.js     # tam paket: birim + güvenlik + tam turnuva (port 3299, geçici veri)
node test/smoke.js         # hızlı akış (çalışan sunucu 3200 üzerinde)
```

Sonuç: **189/189** ve **19/19** başarılı.

## 🔒 Güvenlik

- Sunucu yalnızca `127.0.0.1` dinler (dış ağ kapalı).
- Yol traversali kapalı; kullanıcı girdisi HTML olarak enjekte edilmez.
- Ayarlar alan doğrulamalı; geçersiz istek 400/409 döner.
- Atomik yazım (`.tmp` + rename): elektrik kesintisinde veri bozulmaz.

## 🧩 API Özeti

`GET /api/events` (SSE) · `/api/status` · `POST /api/connect|/api/disconnect` ·
`GET /api/game/state` · `/api/cities` · `/api/tournament` ·
`POST /api/tournament/create` · `/api/draw/{start,pause,resume,skip,confirm,reset}` ·
`GET /api/groups` · `POST /api/race/{start,pause,resume,restart,confirm}` ·
`POST /api/tournament/next` · `GET /api/leaderboard` · `/api/history` ·
`POST /api/demo/comment` · `/api/demo/gift` · `GET|POST /api/settings`

---

Hazırlayan: BAS GAZA — bağımsız oyun, `Tiktok-Dugun-Halay-main` altyapısı üzerine.
