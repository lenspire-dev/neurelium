# Neurelium v2: Plan / Görevler / Turtle / Dashboard

Tarih: 2026-12-03 · Son güncelleme: 2026-12-21 · Durum: Aşama A `mobile-loop` dalında yayına hazır (TR/EN i18n dahil); B, C, D planlandı · Önceki: `2026-12-03-mobile-loop-design.md` (yayında)

## Amaç

Emir'in wireframe'i ve isteklerine göre telefondaki deneyimi dört sekmeye toplamak, seri (streak) ile hafta kapanışını eklemek, zamanlayıcı, öğrenci takibi ve push bildirimleriyle döngüyü günlük alışkanlığa çevirmek.

Değişmeyen kurallar:
- Görevler günlere önceden atanmaz. Haftalık havuz vardır, yapılan gün işaretlenir.
- İlerleme ağırlıklıdır. Günlük hedef birikimlidir: N. gün sonunda `min(100, N × dailyTargetPercent)`.
- Learner sadece ilerleme kaydeder, planı değiştiremez.

## Tasarım dili

Arayüz projenin mevcut dilini kullanır:
- `src/routes/layout.css` tema tokenları: `primary` (hue 18), `card`, `muted`, `border`, `--radius`. Dark mode aynı tokenlarla çalışır.
- Bileşenler: shadcn `Button`, `Card`, `Badge`, `Progress`, `Modal`, `Input`. İkonlar: lucide.
- Görev satırları: kategori renginde sol kenarlık ve `WeightBadge`, şimdiki gibi.
- Kaplumbağa maskotu: yeşil, düz (flat) bir SVG karakter. Kartının zemini `primary/10`.
- Taslaktaki yeşil palet ve AI taslağının 3D maskotu kullanılmaz.

## Gezinme

- **Mobil (< md):** sidebar yok. Üst bar: workspace seçici (pill), seri rozeti (alev + gün), ayarlar ikonu, profil (baş harfler). Alt bar: Plan · Görevler · **+** (ortada, büyük) · Turtle · Dashboard.
- **Masaüstü (md+):** sol sidebar aynı dört bölüm + Settings/Account. "+" sidebar'da "Yeni görev" butonu olur.
- Eski adresler: `/` Plan, `/tasks` Görevler (Hierarchy + Milestones sekmeleri, eski `/plan` içeriği), `/turtle`, `/dashboard`. `/week` → `/`, `/plan` → `/tasks`, `/hierarchy` ve `/milestones` → `/tasks?tab=…` yönlendirilir. `/logs` Dashboard'dan bağlantılı kalır.

## Aşama A: Ekranlar, seri, hafta kapanışı, milestone uyarısı

### Plan (`/`)
Yukarıdan aşağı:
1. **Kaplumbağa kartı:** balonunda önerinin adı ve gerekçesi (`recommendation.primary.explanation`), altında "Yaptım" butonu. Havuz boşsa balon "Bu hafta için görev yok" der (owner/member için "Görevlerden haftaya ekle" bağlantısıyla).
2. **İlerleme:** halka (haftalık ağırlıklı %), yanında "Hedef %X · On track / %Y geride".
3. **Milestone uyarısı:** pace'i `behind` olan en acil milestone için tek satırlık kart ("Türev hedefi geride · 3 gün kaldı"). Tıklayınca Görevler > Milestones. Birden fazlaysa "+2" sayacı.
4. **Hafta kapanışı kartı** (aşağıda).
5. **Gün şeridi:** haftanın 7 günü. Bir şey yapılan günlerde nokta var, bugün vurgulu, gelecek günler soluk ve tıklanamaz.
   - Bugün seçiliyken: alternatifler ve haftalık havuz (tikle, aç/kapat).
   - Geçmiş bir gün seçiliyken: o gün tamamlananlar, notları ve süreleriyle (salt okunur).
6. Tikten sonra not paneli (mevcut `NotePrompt`).

### Görevler (`/tasks`)
Şimdiki Plan ekranı: Hierarchy ve Milestones sekmeleri, learner için salt okunur. Week ekranındaki havuz yönetimi (durum seçici, tekrar +/−, haftadan çıkar) buraya, "Bu hafta" adlı üçüncü sekmeye taşınır.

### Turtle (`/turtle`)
Kural tabanlı, AI yok. Maskot büyük. Bugünün önerisi ve 2-3 alternatif gerekçeleriyle, haftanın durumu (hedef, seri) ve hafta sonuysa kapanış özeti. Altta "Sohbet yakında" notu. Gerçek AI sonraki bir aşamadır.

### Dashboard (`/dashboard`)
- Seri: güncel, en uzun ve son 8 haftanın takvimi (gün kareleri: hedef tuttu / tutmadı / gelecek).
- Haftalık hedef halkası ve günlük tamamlama grafiği (şimdiki Week grafiği).
- Kategori dengesi (şimdiki).
- Çalışılan süre (Aşama B'den sonra).
- Öğrenci kartları (Aşama C'den sonra).
- "Tüm aktivite" → `/logs`.

### Hızlı görev ekleme (+)
Alttan açılan panel:
- Konu seçici (kategori › konu, arama).
- Başlık, ağırlık 1–5.
- "Bu haftaya ekle" (varsayılan açık).
- Sadece `canEditPlan` için görünür. Learner'da "+" zamanlayıcıyı açar (Aşama B), B gelene kadar gizlenir.

### Seri (streak)
- Bir gün **tutmuş** sayılır: o günün sonunda haftanın birikimli ilerlemesi ≥ o günün hedefi.
- O günün ilerlemesi = o haftanın havuzunda, ilk tamamlanma tarihi (log `completedDate`) ≤ o gün olan girişlerin ağırlığı / havuzun toplam ağırlığı.
- Havuzu boş bir hafta seriyi bozmaz ve uzatmaz (atlanır).
- Güncel seri: dünden geriye ardışık tutan günler. Bugün zaten tuttuysa +1.
- En uzun seri: yüklenen geçmiş içindeki en uzun ardışık dizi.
- Saf domain fonksiyonu: `computeStreak(input: { days: DayResult[] }): { current: number; longest: number }`, `dayResults(...)` havuz ve log'lardan gün sonuçlarını üretir. Unit testli.
- Veri: tüm havuz girişleri (`weeklyPool.listByWorkspace`) ve tüm log'lar (zaten yükleniyor). Prototip için istemci tarafında hesaplanır.

### Hafta kapanışı
- **Görünür olduğu durumlar:** bugün haftanın son günü (Pazar) ise içinde bulunulan hafta için, ya da önceki haftanın havuzunda bitmemiş giriş varken (Pazartesi ve sonrası).
- **İçerik:** haftanın %'si, hedef tuttu mu, en çok çalışılan kategori, not sayısı, bitmeyen görev listesi.
- **Eylem:** "Bitmeyenleri yeni haftaya taşı" (mevcut `rolloverWeek`) ya da "Bırak" (kart o hafta için gizlenir; tercih `localStorage`'da).
- Taşıma `canEditPlan` ister. Learner kartı görür, ama taşıma butonu yerine "Taşıma owner'da" yazar.

## Aşama B: Odak zamanlayıcı

- Görev satırında ve öneri kartında saat ikonu. Seçenekler: 25 dk, 50 dk, özel süre.
- Tam ekran sayaç: görev adı, kalan süre, duraklat/devam, bitir.
- Sayaç, başlangıç zamanı ve süresini `localStorage`'da tutar. Uygulama kapanıp açılsa da devam eder.
- Süre bitince ses/titreşim (destekleniyorsa) ve "Yaptım / 5 dk daha / Vazgeç" seçenekleri.
- "Yaptım" denince görev tamamlanır ve log'a `durationMinutes` yazılır (gerçekten geçen süre, en fazla planlanan + 60 dk).
- Şema: `activity_logs.durationMinutes` (integer, opsiyonel). Learner bu alanı yazabilir (log satırı zaten learner'a açık).
- Dashboard: bu hafta kategori başına süre, günlük toplam süre.
- Bildirim izni varsa süre bitince yerel bildirim (Aşama D'nin service worker'ı ile).

## Aşama C: Öğrenci takibi

- Bir workspace'te learner varsa, o workspace'in ilerlemesi öğrencinin ilerlemesidir (bir workspace = bir öğrencinin planı).
- **Dashboard > "Öğrencilerim":** owner/admin olduğun ve içinde learner bulunan her workspace için bir kart: öğrenci adı, bu haftanın %'si ve hedef durumu, seri, son aktivite zamanı, son 3 not. Karta basınca o workspace'e geçilir.
- Veri: her workspace için bu haftanın havuzu ve log'ları (hafif yükleme). Seri için o workspace'in tüm havuzu ve log'ları gerekir; ilk sürümde sadece kart açıldığında yüklenir.
- **Sınır:** aynı workspace'te birden fazla learner varsa havuz ortaktır, ilerleme kişi bazında ayrılmaz. Kartta tüm learner adları listelenir.

## Aşama D: Push bildirimleri

### Altyapı
- **Web Push (VAPID):** iPhone'da uygulama ana ekrana eklenmiş olmalı (iOS 16.4+). Bu durum Settings'te açıklanır.
- **Yeni tablo `push_subscriptions`:** `userId`, `endpoint`, `p256dh`, `auth`, `timezone` (IANA), `eveningTime` ("20:00"), `types` (string dizisi), `lastSent` (JSON: tür → tarih), `createdAt`/`updatedAt`. Satır izni sadece kullanıcıya.
- **Service worker:** `push` ve `notificationclick` olayları. Tıklayınca ilgili sayfa açılır.
- **Yeni function `notifier`:**
  - Bun runtime. Repo kökünden deploy edilir ve `src/lib/domain` algoritmalarını (pace, seri) doğrudan import eder, mantık tekrarlanmaz.
  - VAPID anahtarları function değişkenlerinde (secret).
  - **Zamanlanmış çalışma (15 dk'da bir):** yerel saati `eveningTime`'a gelen kullanıcılar için türleri kontrol eder, aynı türü aynı gün ikinci kez göndermez (`lastSent`).
  - **Olay tetiklemeli çalışma (activity_logs satırı oluşturulunca):** learner ise owner'a bildirim. Aynı öğrenci için en fazla saatte bir (throttle).

### Bildirim türleri (hepsi Settings'ten ayrı ayrı açılıp kapanır)
| Tür | Ne zaman | Metin örneği |
|---|---|---|
| `behind` | Akşam saatinde, bugünün hedefi tutmadıysa | "Bugün %8 eksik. Bir Limit · Video yeter." |
| `streak` | Akşam saatinde, seri ≥ 2 ve bugün henüz tutmadıysa (`behind` ile birleşir, tek bildirim) | "5 günlük serin bozulmak üzere." |
| `week_close` | Pazar, akşam saatinde | "Haftayı kapatma zamanı: %82 tamamlandı." |
| `learner_activity` | Learner tikleyince owner'a | "Ali Türev · Test'i bitirdi." |
| `learner_behind` | Akşam saatinde, owner'a, öğrenci hedefin gerisindeyse | "Ali bugün hedefin %10 gerisinde." |

### Ayarlar
- **Settings > Bildirimler:** izin iste, akşam saati (varsayılan 20:00), türlerin açık/kapalı anahtarları, "Deneme bildirimi gönder".
- Her cihaz ayrı bir abonelik. Ayarlar aboneliğe yazılır.

## Sıra ve teslim

A → B → C → D. Her aşama kendi uygulama planı, testleri ve deploy'u ile ayrı yayınlanır. D'de VAPID anahtarlarının oluşturulması ve function değişkenleri Appwrite MCP ile yapılır.

**Aşama A teslim durumu (`mobile-loop`):**
- Plan (`/`), Görevler (`/tasks`), Turtle (`/turtle`), Dashboard (`/dashboard`), seri, hafta kapanışı, milestone uyarısı ve yönlendirmeler (`/week` → `/`, `/plan` → `/tasks`, `/hierarchy` → `/tasks?tab=hierarchy`, `/milestones` → `/tasks?tab=milestones`) uygulandı.
- TR/EN i18n desteği eklendi; `learner` ve `admin` rol sınırları `import-tree` function ve takım bazlı satır izinleriyle sertleştirildi.
- PWA (`manifest.webmanifest`, service worker), statik host güvenlik başlıkları (`static/_headers`, `static/_redirects`), Tauri CSP sertleştirmesi ve `v*` tag draft GitHub Release akışı (`desktop.yml`) hazırlandı.
- Sunucu kurulumu: `bun run db:setup` + `appwrite push functions` + `APP_ALLOWED_ORIGINS` function değişkeni.

## Hedef dışı

- Gerçek AI sohbet (Turtle'da "yakında").
- Çevrimdışı tikleme.
- Görevlerin günlere atanması, "yarına ertele", "günün yükü".
- Native mobil uygulama (masaüstü için Tauri 2 kullanılır).

## Kararlar

- Seri, birikimli hedef kuralına göre sayılır. Boş havuzlu haftalar atlanır.
- "Bu hafta" havuz yönetimi Görevler sekmesine taşınır, Plan sadece günlük kullanım içindir.
- Hafta kapanışında "Bırak" tercihi cihazda (`localStorage`, `userId:workspaceId` kapsamlı) saklanır (sunucuda değil).
- Zamanlayıcıda kaydedilen süre, planlanan sürenin en fazla 60 dk fazlası olabilir (unutulan sayaçlar için).
- Öğrenci takibinde workspace = öğrenci kabul edilir.
- Uygulama arayüzü TR/EN i18n olarak uygulanmıştır; tarayıcı dili Türkçe ise varsayılan `tr`, aksi halde `en` açılır ve kullanıcı tercihleri `localStorage`'da saklanır.

## Çözülen açık soru

- **Arayüz dili:** TR/EN çift dil desteği (`src/lib/i18n/{tr,en}.ts`) Aşama A kapsamında tamamlandı.
