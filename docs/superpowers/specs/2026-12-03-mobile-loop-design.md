# Neurelium: mobil odaklı döngü tasarımı

Tarih: 2026-12-03 · Durum: onay bekliyor

## Amaç ve neden

Neurelium bir prototip. Amacı, planlayıcı fikrinin işe yarayıp yaramadığını görmek. Fikrin özü şu döngü:

1. Haftanın havuzu belli. Konular ve task'lar günlere önceden atanmıyor.
2. Uygulama "bugün bunu çalış" diyor ve nedenini açıklıyor.
3. Kullanıcı task'ı yapıp tikliyor, isterse not bırakıyor.
4. Kategori dengesi güncelleniyor ve sonraki öneri buna göre değişiyor.

Şu anki arayüz bu döngünün etrafında kurulmamış. Öneri, dashboard'daki kartlardan biri. Week sayfası ise günlere atama ve sürükle-bırak üzerine kurulu, bu da fikirle çelişiyor. Gezinme telefonda hamburger menüden yapılıyor. Bu tasarım, uygulamayı telefonda döngüyü öne çıkaracak şekilde yeniden düzenliyor.

Takım kullanımı da fikrin bir parçası. Örnek: Emir bir workspace açar ve kardeşini davet eder. 7. sınıf matematik konularını ve milestone'ları kurar, haftalık havuzu doldurur. Kardeşi görevleri hazır alır ve çalışır.

## Hedefler

- Telefonda üç ana ekran ve alt tab bar: **Bugün / Hafta / Plan**.
- Bugün ekranında öneri, gerekçesi ve tek dokunuşla tik ekranın merkezinde.
- Gün ataması koddan tamamen kaldırılıyor.
- Yeni rol: **learner**. Tikleyebilir ve not bırakabilir, planı değiştiremez. Sunucu tarafında da uygulanır.
- Tamamlarken isteğe bağlı not girilebilir. Bu herkes için geçerli.
- Haftalık hedefe göre birikimli bir "iyi gidiyor / geride" durumu.

## Hedef dışı

- Offline veri ve senkronizasyon.
- Tauri Android/iOS build. PWA yeterli.
- Takım, rol, davet ve plan (free/pro/team) sistemini kaldırmak. Bunlar kalıyor.
- Domain modelinde ayrı bir "atama" kavramı. Workspace'in kendisi atama işlevi görüyor.
- Öneri algoritmasında değişiklik.

## Başarısızlık sayılacaklar (anti-goals)

- Telefonda bir task'ı tiklemek için ikiden fazla dokunuş gerekmesi.
- Learner'ın arayüz kilitli olsa bile API üzerinden hierarchy, milestone veya task başlıklarını değiştirebilmesi.
- Mevcut verinin (kategori, task, log, milestone) kaybolması veya bozulması.

## Yaklaşımlar

| Yaklaşım | Ne kazandırır | Bedeli |
|---|---|---|
| A) Sadece arayüzü yeniden dizmek | En hızlısı, geri alınabilir | Kullanılmayan kod kalır |
| **B) Arayüz + gün atamasının temizliği (seçilen)** | Kod fikirle tutarlı olur | Şema, mapper, use-case ve testler de değişir |
| C) B + Tauri mobil build | Native uygulama | Fikri test etmeye katkısı yok |

Emir B'yi seçti. Temizliğin kapsamı tartışmanın sonunda daraltıldı: takımlar ve plan sistemi bilerek kurulmuş ve takım senaryosu için gerekli, o yüzden kalıyor. Sadece gün ataması siliniyor.

## Kararlaştırılanlar

### Gün atamasının kaldırılması
- `WeeklyPoolEntry.plannedDate`, `scheduleEntry` (use-case ve `app.scheduleEntry`), `addTaskToCurrentWeek`'in `plannedDate` parametresi, `Workspace.defaultView` / `WorkspaceDefaultView` ve Settings'teki gün/hafta görünüm ayarı kaldırılıyor.
- Week sayfasındaki gün grid'i ve sürükle-bırak (`touch-dnd.ts`) kaldırılıyor. Başka kullanan yoksa action dosyası da siliniyor.
- `schema.ts` ve setup script'inden ilgili kolonlar çıkarılıyor. Appwrite'taki mevcut kolonlar setup script'i tarafından silinmiyor (script sadece ekleme yapıyor), veri olduğu gibi kalıyor. Kolon silme, ayrı ve elle yapılacak bir adım olarak README'ye not ediliyor.
- İlgili testler güncelleniyor.

### Ekranlar (telefon)
Telefonda alt tab bar, `md` ve üstü ekranlarda mevcut sidebar kullanılıyor. Sidebar'da da aynı üç bölüm ve Settings yer alıyor.

**Bugün** (`/`)
```
┌─────────────────────────────┐
│ Sıradaki: Türev · Test   ●4  │
│ "Matematik bu hafta geride"  │
│        [ ✓ Yaptım ]          │
└─────────────────────────────┘
Alternatifler (2-3 kart, aynı tik butonu)
Havuzun geri kalanı: liste, her satırda tik
Bu haftanın durumu: tek satır ilerleme çubuğu
```
- Tik tek dokunuşla yapılıyor. Tikten sonra kısa bir "Not ekle" imkânı çıkıyor (ör. toast/sheet). Not isteğe bağlı, tik bekletilmiyor.
- Havuz boşsa: owner/admin/member için "Plan'dan haftaya ekle" yönlendirmesi, learner için "Bu hafta için görev atanmadı" mesajı gösteriliyor.

**Hafta** (`/week`)
- Hafta gezinmesi (önceki/sonraki).
- Havuz kategoriye göre gruplu, her task'ın durumu ve tekrar sayısı görünüyor.
- Kategori dengesi ve günlük tamamlama grafiği (şu an dashboard'da) buraya taşınıyor.
- Bu haftanın log'ları notlarıyla birlikte listeleniyor. Tüm geçmiş için `/logs` linki var.

**Plan** (`/plan`)
- Hierarchy ve Milestones, iki sekme olarak tek bölümde. Mevcut `/hierarchy` ve `/milestones` içerikleri buraya taşınıyor.
- Learner için salt okunur: ağaç ve milestone'lar görünüyor, düzenleme kontrolleri gizleniyor.

**Settings ve Account**: mevcut haliyle kalıyor. Workspace seçimi, takım yönetimi ve tema burada. Telefonda header'daki bir ikonla açılıyor.

### Learner rolü
- `WORKSPACE_ROLES` listesine `learner` ekleniyor. Davet ekranında seçilebiliyor.
- **Yapabildikleri:** okuma (tüm workspace), task tamamlama, tamamlamayı geri alma, tekrar ekleme/çıkarma, havuz kaydının durumunu değiştirme, log'a not ekleme.
- **Yapamadıkları:** kategori, konu, task veya milestone oluşturma/düzenleme/silme, havuza ekleme/çıkarma, import, workspace ayarları, üye yönetimi.
- **Sunucu tarafı zorunlu:** içerik satırlarının (kategori, konu, task, milestone) update izni learner'a verilmiyor. Tamamlama şu an task satırını da güncellediği için learner'ın tamamlama yazımları ya izinlerle ya da yetkiyi kontrol eden trusted function üzerinden yapılmalı. Hangi mekanizmanın seçileceği builder'a bırakılıyor (bkz. aşağısı), ama sonuç şu olmalı: learner token'ı ile doğrudan API çağrısı yapıldığında task başlığı veya ağırlığı değiştirilemiyor.
- Mevcut workspace'lerin satır izinleri için `migratePermissions` güncelleniyor.

### Viewer
Değişmiyor: tamamen salt okunur.

### Günlük hedef (birikimli)
Emir'in kuralı: gün içinde haftalık task'ların belli bir yüzdesi tamamlanmışsa "iyi gidiyor" sayılır. Kontrol birikimli yapılır.

- **Ayar:** workspace başına `dailyTargetPercent` (tam sayı, 1–100, varsayılan 15). Owner/admin Settings'ten değiştirir, member/learner/viewer sadece görür. Şemaya yeni kolon olarak eklenir. Değeri olmayan mevcut workspace'ler 15 kabul edilir.
- **Ölçüm:** ağırlıklı ilerleme. Bu haftanın havuzunda tamamlanan task ağırlığı / havuzdaki toplam ağırlık. Bu tanım şu an dashboard'daki "weighted progress" ile aynıdır, aynı hesap yeniden kullanılır.
- **Hedef:** haftanın N. günü (hafta başlangıcı `weekStartsOn`'a göre, bugün dahil, 1–7) için hedef = `min(100, N × dailyTargetPercent)`.
- **Durum:**
  - ilerleme ≥ hedef ise **İyi gidiyor**,
  - değilse **Geride**, hedefe kalan yüzde ile birlikte gösterilir.
  - Havuz boşsa durum gösterilmez.
- **Örnek (%15):** Pazartesi %30 yapıldıysa Salı hedefi %30'dur, Salı hiçbir şey yapılmasa da durum İyi gidiyor kalır.
- **Gösterim:** Bugün ekranındaki ilerleme satırında, örneğin `Hafta %22 · hedef %30 · Geride (%8)`. Aynı bilgi Hafta ekranının başlığında da yer alır. Sadece içinde bulunulan hafta için hesaplanır. Geçmiş ve gelecek haftalarda gösterilmez.
- **Kod:** saf bir domain fonksiyonu (`domain/algorithms/` altında) ve unit testleri. Öneri algoritması bu durumu kullanmaz.

## Builder'a bırakılanlar

- Learner yetkisinin mekanizması: tablo bazlı izin ayrımı (pool/log satırlarına learner update/create, içerik satırlarına vermemek) veya tamamlama için function'a yeni bir action eklemek. Seçim, mevcut `trusted-writer` ve `requireWriterRole` yapısına en az müdahale edecek şekilde yapılmalı.
- Not girişinin bileşen biçimi (toast, bottom sheet ya da satır içi).
- `app.svelte.ts` ve büyük sayfaların bölünmesi: sadece yeni ekranlar için gerekli olduğu kadar.
- Eski URL'lerin (`/hierarchy`, `/milestones`) `/plan`'a yönlendirilmesi.

## Kısıtlar

- Stack değişmiyor: SvelteKit 3, Svelte 5, Tailwind 4, Appwrite, Bun, static adapter.
- Domain algoritmaları (öneri, milestone ilerlemesi, kategori durumu) değişmiyor.
- `bun test` ve `bun run check` geçmeli.
- Bu dokümandakiler dışında yeni özellik eklenmez.
