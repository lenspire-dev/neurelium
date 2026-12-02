# Mobil Döngü Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Neurelium'u telefonda Bugün / Hafta / Plan döngüsü etrafında yeniden düzenlemek. Gün atamasını kaldırmak, birikimli günlük hedef, `learner` rolü ve tamamlama notu eklemek.

**Architecture:** Domain ve algoritmalar korunur. Gün ataması tüm katmanlardan (model, use-case, mapper, schema, Appwrite function, state, UI) silinir. Haftalık hedef saf bir domain fonksiyonudur. `learner`, Appwrite Team rolüdür. Yetki, satır izinleriyle (tablo bazlı) ve `import-tree` function'ındaki rol kontrolüyle sunucu tarafında uygulanır. Arayüz üç route'a indirilir. Telefonda alt tab bar, `md` ve üstünde sidebar kullanılır.

**Tech Stack:** SvelteKit 3, Svelte 5 (runes), Tailwind 4, Appwrite (TablesDB, Teams, Functions), Bun (`bun test`).

**Spec:** `docs/superpowers/specs/2026-12-03-mobile-loop-design.md`

## Global Constraints

- Stack değişmez. Yeni bağımlılık eklenmez.
- Domain algoritmaları (`recommendation.ts`, `milestone-progress.ts`, `category-status.ts`) değişmez.
- Her task sonunda `bun test` ve `bun run check` geçer. Son task'ta `bun run build` da geçer.
- `dailyTargetPercent`: tam sayı, 1–100, varsayılan 15.
- Hedef = `min(100, N × dailyTargetPercent)`, N = `daysBetween(weekStart, today) + 1` (1–7). Hafta Pazartesi başlar (`startOfWeek`).
- İlerleme = bu haftanın havuzunda `status === 'done'` olan girişlerin task ağırlığı toplamı / havuzdaki toplam ağırlık × 100.
- Spec dışında özellik eklenmez.
- Arayüz metni mevcut uygulama gibi İngilizce kalır (Today / Week / Plan, "On track" / "Behind"). Bu bir plan kararıdır, spec Türkçe örnek veriyor.

## Review Focus

1. Havuz boşken veya toplam ağırlık 0 iken pace hesaplanmamalı (`null`), "0 / 15 Behind" gösterilmemeli. Test: Task 2.
2. Geçmiş veya gelecek bir haftaya bakarken pace gösterilmemeli. Test: Task 2 (`today` haftanın dışındaysa `null`).
3. Eski workspace satırlarında `dailyTargetPercent` yok, ya da aralık dışı bir değer var: 15 veya kırpılmış değer kullanılmalı. Test: Task 2 mapper testi.
4. Learner'ın token'ı ile task, kategori veya milestone satırı güncellenememeli. Arayüz kilidi tek başına yetmez. Test: Task 3 permission testleri + manuel doğrulama.
5. Mevcut bir workspace'e learner davet edildiğinde eski satırların izinleri yeni tablo bazlı izinlere taşınmalı, yoksa learner tikleyemez. Test: Task 3 (davet akışı `migratePermissions` çağırıyor, yeni izinleri kullandığı doğrulanır).

---

### Task 1: Gün atamasını kaldır

**Files:**
- Modify: `src/lib/domain/models/planning.ts` (`plannedDate` alanını sil)
- Modify: `src/lib/domain/models/workspace.ts` (`WorkspaceDefaultView`, `defaultView` sil)
- Modify: `src/lib/application/use-cases/planning.ts` (`AddTaskToWeekInput.plannedDate`, `ScheduleWeeklyPoolEntryInput`, `scheduleWeeklyPoolEntry`, `moveWeeklyPoolEntry` ve `rolloverWeek` içindeki `plannedDate` kaydırması)
- Modify: `src/lib/application/use-cases/index.ts` (export'lar)
- Modify: `src/lib/infrastructure/appwrite/mappers.ts:62-81,180,192`
- Modify: `src/lib/infrastructure/appwrite/schema.ts:129,200` (`defaultView`, `plannedDate` kolonları)
- Modify: `functions/import-tree/src/main.js:657,670,819` (`plannedDate`'i izinli anahtarlardan ve sanitize'dan çıkar, `defaultView` yazma)
- Modify: `src/lib/state/app.svelte.ts` (`scheduleEntry` sil, `addTaskToCurrentWeek(taskId)` tek parametreli, `updateWorkspaceSettings`'ten `defaultView` çıkar, satır 238 ve 961)
- Modify: `src/routes/week/+page.svelte` (gün grid'i, `view` state'i, `draggable`/drop zone'lar, tarih atlama input'u)
- Modify: `src/routes/settings/+page.svelte:18-49,137` (default view seçimi)
- Delete: `src/lib/actions/touch-dnd.ts` (başka kullanan yoksa: `grep -rn touch-dnd src`)
- Modify tests: `src/lib/presentation/dashboard.test.ts:25`, `src/lib/infrastructure/appwrite/mappers.test.ts:62,119`, `src/lib/domain/algorithms/recommendation.test.ts:74`, `src/lib/application/use-cases/use-cases.test.ts` (schedule testleri silinir)
- Modify: `README.md` (elle silinecek kolonlar notu)

**Interfaces:**
- Produces: `WeeklyPoolEntry` artık `plannedDate` içermez. `app.addTaskToCurrentWeek(taskId: string): Promise<void>`. `Workspace` artık `defaultView` içermez.

- [ ] **Step 1:** Testlerden `plannedDate` ve `defaultView` referanslarını çıkar. Mapper testine şu assertion'ı ekle: `rowToWeeklyPoolEntry` sonucunda `'plannedDate' in entry === false`, `weeklyPoolEntryToData(entry)` sonucunda `'plannedDate'` anahtarı yok.
- [ ] **Step 2:** `bun test` çalıştır. Beklenen: mapper testi FAIL.
- [ ] **Step 3:** Yukarıdaki dosyalarda alanları, fonksiyonları ve UI'ı kaldır. `rolloverWeek` yeni girişleri `plannedDate` olmadan oluşturur.
- [ ] **Step 4:** `grep -rn "plannedDate\|scheduleEntry\|defaultView\|scheduleWeeklyPoolEntry" src functions scripts` çalıştır. Beklenen: sonuç yok.
- [ ] **Step 5:** `bun test && bun run check` çalıştır. Beklenen: PASS, 0 error.
- [ ] **Step 6:** README'ye ekle: Appwrite konsolunda `weekly_pool_entries.plannedDate` ve `workspaces.defaultView` kolonları elle silinebilir. Setup script kolon silmez.
- [ ] **Step 7:** Commit: `refactor: remove day scheduling from weekly pool`

### Task 2: Birikimli haftalık hedef

**Files:**
- Create: `src/lib/domain/algorithms/weekly-pace.ts`, `src/lib/domain/algorithms/weekly-pace.test.ts`
- Modify: `src/lib/domain/algorithms/index.ts` (export)
- Modify: `src/lib/domain/models/workspace.ts` (`readonly dailyTargetPercent?: number`), `src/lib/domain/models/analytics.ts` (`WeeklyPace` tipi)
- Modify: `src/lib/infrastructure/appwrite/mappers.ts` (`rowToWorkspace`, `workspaceToData`) + `mappers.test.ts`
- Modify: `src/lib/infrastructure/appwrite/schema.ts` (workspaces: `{ key: 'dailyTargetPercent', type: 'integer', required: false, min: 1, max: 100 }`, schema helper'ının integer biçimine uyarla)
- Modify: `functions/import-tree/src/main.js` (`createWorkspace`: `dailyTargetPercent: 15`)
- Modify: `src/lib/state/app.svelte.ts` (`updateWorkspaceSettings` girdisine `dailyTargetPercent?: number`, yeni workspace'te 15, `get weeklyPace(): WeeklyPace | null`)
- Modify: `src/routes/settings/+page.svelte` (owner/admin için 1–100 number input, diğer rollere salt okunur)

**Interfaces:**
- Produces:
  - `type WeeklyPace = { readonly status: 'on-track' | 'behind'; readonly progressPercent: number; readonly targetPercent: number; readonly gapPercent: number }`
  - `export const DEFAULT_DAILY_TARGET_PERCENT = 15`
  - `normalizeDailyTargetPercent(value: unknown): number`: tam sayıya yuvarlar, 1–100'e kırpar, sayı değilse 15
  - `evaluateWeeklyPace(input: { weekStart: WeekStart; today: IsoDate; plannedWeight: number; doneWeight: number; dailyTargetPercent: number }): WeeklyPace | null`
  - `app.weeklyPace` (sadece `app.weekStart` içinde bulunulan haftaysa dolu, yoksa `null`)

- [ ] **Step 1: Failing testleri yaz** (`weekly-pace.test.ts`)

```ts
const base = { weekStart: '2026-11-30', plannedWeight: 100, dailyTargetPercent: 15 };
test('day 1 at 15% is on track', () =>
  expect(evaluateWeeklyPace({ ...base, today: '2026-11-30', doneWeight: 15 }))
    .toEqual({ status: 'on-track', progressPercent: 15, targetPercent: 15, gapPercent: 0 }));
test('cumulative: 30% on Monday keeps Tuesday on track', () =>
  expect(evaluateWeeklyPace({ ...base, today: '2026-12-01', doneWeight: 30 })?.status).toBe('on-track'));
test('behind reports the gap', () =>
  expect(evaluateWeeklyPace({ ...base, today: '2026-12-02', doneWeight: 22 }))
    .toEqual({ status: 'behind', progressPercent: 22, targetPercent: 45, gapPercent: 23 }));
test('target caps at 100', () =>
  expect(evaluateWeeklyPace({ ...base, dailyTargetPercent: 20, today: '2026-12-06', doneWeight: 100 })?.targetPercent).toBe(100));
test('empty pool gives null', () =>
  expect(evaluateWeeklyPace({ ...base, plannedWeight: 0, today: '2026-11-30', doneWeight: 0 })).toBeNull());
test('today outside the week gives null', () =>
  expect(evaluateWeeklyPace({ ...base, today: '2026-12-07', doneWeight: 0 })).toBeNull());
test('normalizeDailyTargetPercent', () => {
  expect(normalizeDailyTargetPercent(undefined)).toBe(15);
  expect(normalizeDailyTargetPercent(0)).toBe(1);
  expect(normalizeDailyTargetPercent(250)).toBe(100);
  expect(normalizeDailyTargetPercent(12.6)).toBe(13);
});
```

Mapper testi: `dailyTargetPercent` alanı olmayan satırda `rowToWorkspace(row).dailyTargetPercent === 15`, satırda 300 varsa 100.

- [ ] **Step 2:** `bun test src/lib/domain/algorithms/weekly-pace.test.ts` çalıştır. Beklenen: FAIL (modül yok).
- [ ] **Step 3:** `weekly-pace.ts` içinde fonksiyonları uygula. `progressPercent` = `Math.round(doneWeight / plannedWeight * 100)`. `gapPercent` = `max(0, target - progress)`. Status, `progress >= target` ise `'on-track'`.
- [ ] **Step 4:** Mapper, schema, function, state ve Settings değişikliklerini yap. `app.weeklyPace`, `+page.svelte:25-33`'teki ağırlık hesabıyla aynı girdileri kullanır. Bu hesabı `src/lib/presentation/dashboard.ts` içine `weekWeights(items: readonly { entry: WeeklyPoolEntry; task: Task }[]): { plannedWeight: number; doneWeight: number }` olarak taşı ve iki yerde de kullan.
- [ ] **Step 5:** `bun test && bun run check` çalıştır. Beklenen: PASS.
- [ ] **Step 6:** Commit: `feat: cumulative weekly pace with per-workspace daily target`

### Task 3: `learner` rolü (sunucu tarafı yetki dahil)

**Files:**
- Modify: `src/lib/domain/models/workspace-member.ts` (`WORKSPACE_ROLES = ['owner','admin','member','learner','viewer']`; `workspaceRoleFromRoles`: `learner`, `viewer`'dan önce kontrol edilir, fallback `member` kalır) + `workspace-member.test.ts`
- Create: `src/lib/domain/models/role-capabilities.ts` + test
- Modify: `src/lib/infrastructure/appwrite/base-repository.ts:122-142` (tablo bazlı izin)
- Modify: `src/lib/infrastructure/appwrite/repositories.ts:412-450` (`migratePermissions` her tablo için kendi izinlerini kullanır)
- Modify: `src/lib/infrastructure/appwrite/workspace-team-adapter.ts:13` (`CUSTOM_ROLES`'a `learner`)
- Modify: `functions/import-tree/src/main.js` (`INVITE_ROLES`, `workspaceRole` döngüsü, `contentPermissions(userId, workspaceId, tableId)`, `createRow` rol kuralı, `userTeams.create` roles listesi)
- Create: `functions/import-tree/src/permissions.js` + `permissions.test.js` (izin ve rol kuralları saf fonksiyon olarak buraya çıkarılır, `main.js` buradan import eder)
- Modify: `src/lib/application/use-cases/execution.ts` (`ExecutionDependencies`'e `readonly updateTaskStatus?: boolean`, varsayılan `true`. `false` ise `deps.tasks.save` çağrılmaz.) + `use-cases.test.ts`
- Modify: `src/lib/state/app.svelte.ts:258-276` (rol getter'ları), completion akışları
- Modify: `src/routes/settings/+page.svelte:28` ve davet rol seçimi (`learner` seçeneği)

**Interfaces:**
- Produces:
  - `roleCapabilities(role: WorkspaceRole): { readonly editPlan: boolean; readonly recordProgress: boolean; readonly manageWorkspace: boolean; readonly manageMembers: boolean }`
    - owner: hepsi true. admin: `manageMembers` hariç true (mevcut davranışa göre: davet owner/admin). member: `editPlan`, `recordProgress`. learner: sadece `recordProgress`. viewer: hepsi false.
    - Mevcut `app.canManage` / `app.isOwner` / `app.canEdit` (satır 266-276) bu fonksiyon üzerinden hesaplanır. Yeni getter'lar: `app.canEditPlan`, `app.canRecordProgress`.
  - `workspacePermissions(userId: string, workspaceId: string, tableId: string): string[]` (TS ve JS'te aynı kural):
    - read: user + team
    - update: user + team `owner`, `admin`, `member`. `weekly_pool_entries` ve `activity_logs` için ek olarak `learner`.
    - delete: user + team `owner`, `admin`. `activity_logs` için ek olarak `learner`.
  - Function `createRow`: rol `owner/admin/member` ise her içerik tablosu. Rol `learner` ise sadece `activity_logs` ve `activity_events`. Diğerleri 403.
  - Learner için completion use-case'leri `updateTaskStatus: false` ile çağrılır (task satırı learner tarafından yazılamaz, spec'teki karar).

- [ ] **Step 1: Failing testler**
  - `workspaceRoleFromRoles(['learner']) === 'learner'`
  - `roleCapabilities('learner')` → `{ editPlan: false, recordProgress: true, manageWorkspace: false, manageMembers: false }`, `roleCapabilities('viewer').recordProgress === false`
  - `permissions.test.js`: `contentPermissions('u','w','tasks')` `update("team:w/learner")` içermez. `'weekly_pool_entries'` ve `'activity_logs'` içerir. Delete'te `learner` sadece `activity_logs` için var. `canCreateRow('learner','tasks') === false`, `canCreateRow('learner','activity_logs') === true`, `canCreateRow('viewer','activity_logs') === false`.
  - `use-cases.test.ts`: `completeTask` ve `setWeeklyEntryStatus` `updateTaskStatus: false` ile çağrıldığında task repository'nin `save`'i çağrılmaz, pool girişi ve log yine yazılır.
- [ ] **Step 2:** `bun test` çalıştır. Beklenen: yeni testler FAIL.
- [ ] **Step 3:** Yukarıdaki dosyalarda uygula. TS tarafında `base-repository.ts` izin fonksiyonu tablo id'sini alır. Satırı oluşturan veya güncelleyen her repository kendi `tableId`'sini geçer. `workspaceRowPermissions` (workspace satırı) değişmez.
- [ ] **Step 4:** `bun test && bun run check` çalıştır. Beklenen: PASS.
- [ ] **Step 5:** README'ye "Learner rolü için function yeniden deploy edilmeli ve mevcut workspace'lerde owner bir kez Settings'ten kaydetmeli (izin migrasyonu)" notunu ekle.
- [ ] **Step 6:** Commit: `feat: learner role enforced by row permissions and function`

### Task 4: Tamamlama notu

**Files:**
- Modify: `src/lib/application/use-cases/execution.ts` (`setActivityLogNote`) + test
- Modify: `src/lib/state/app.svelte.ts` (`completeTask` tamamlanan log id'sini döndürür, `setLogNote`)
- Create: `src/lib/components/note-prompt.svelte`

**Interfaces:**
- Produces:
  - `setActivityLogNote(deps: Pick<ExecutionDependencies, 'activityLogs'>, input: { workspaceId: WorkspaceId; logId: ActivityLogId; note: string }): Promise<ActivityLog>`: boşlukları kırpar, boş metin `null` kaydeder, 500 karakterden uzunsa `ValidationError` fırlatır. Log yoksa `NotFoundError`.
  - `app.completeTask(taskId: string): Promise<ActivityLogId | null>`
  - `app.setLogNote(logId: string, note: string): Promise<void>`
  - `<NotePrompt logId={...} onclose={...} />`: tikten sonra alt kısımda görünen küçük panel. "Add note" ve kapat butonu. Açık kalması tikin kaydını bekletmez.

- [ ] **Step 1:** Testler: not kırpılıyor, `'   '` → `null`, 501 karakter → hata, bilinmeyen log → `NotFoundError`.
- [ ] **Step 2:** `bun test` çalıştır. Beklenen: FAIL.
- [ ] **Step 3:** Uygula. Function `sanitizeRow` zaten `note` alanını kabul ediyorsa dokunma, etmiyorsa izinli anahtarlara ekle.
- [ ] **Step 4:** `bun test && bun run check` çalıştır. Beklenen: PASS.
- [ ] **Step 5:** Commit: `feat: optional note after completing a task`

### Task 5: Uygulama kabuğu ve navigasyon

**Files:**
- Modify: `src/lib/components/app-shell.svelte` (telefonda hamburger yerine header'da workspace adı + Settings ikonu, alt tab bar. `md` ve üstünde sidebar kalır.)
- Modify: `src/lib/components/nav-links.svelte` (links: `/` Today, `/week` Week, `/plan` Plan)
- Create: `src/lib/components/bottom-tabs.svelte`
- Create: `src/routes/hierarchy/+page.ts`, `src/routes/milestones/+page.ts` (`redirect(307, '/plan?tab=…')`)
- Modify: `src/lib/components/app-shell.svelte:287` (`inert` sadece viewer için. Learner'ın düzenleme kontrolleri sayfalarda `app.canEditPlan` ile gizlenir.)

- [ ] **Step 1:** Tab bar: 3 link, her biri en az 44px yükseklik, `pb-[env(safe-area-inset-bottom)]`, aktif sekmede `aria-current="page"`. `main`'e tab bar yüksekliği kadar alt padding.
- [ ] **Step 2:** Workspace seçici ve tema, telefonda Settings sayfasından erişilebilir olmalı (Settings'te yoksa oraya taşı).
- [ ] **Step 3:** `bun run check` çalıştır. Beklenen: 0 error.
- [ ] **Step 4:** Manuel: 375px genişlikte üç sekme arası tek dokunuşla geçiş. `/hierarchy` açınca `/plan?tab=hierarchy`.
- [ ] **Step 5:** Commit: `feat: bottom tab navigation for Today/Week/Plan`

### Task 6: Today ekranı (`/`)

**Files:**
- Modify: `src/routes/+page.svelte` (baştan yazılır)
- Create: `src/lib/components/recommendation-card.svelte`, `src/lib/components/pool-task-row.svelte`, `src/lib/components/pace-line.svelte`

**Interfaces:**
- Consumes: `app.recommendation` (`primary`, `alternatives`), `app.entriesWithTask()`, `app.weeklyPace` (Task 2), `app.completeTask` + `NotePrompt` (Task 4), `app.canRecordProgress` / `app.canEditPlan` (Task 3)

- [ ] **Step 1:** Sıra: öneri kartı (başlık, kategori, ağırlık, `explanation`, "Done" butonu) → alternatifler (en fazla 3) → havuzun geri kalan açık girişleri (her satırda tik) → `PaceLine`.
- [ ] **Step 2:** `PaceLine` metni: `Week {progress}% · target {target}% · On track` veya `… · Behind ({gap}%)`. `weeklyPace === null` ise gösterme.
- [ ] **Step 3:** Boş havuz: `canEditPlan` ise "Plan this week" → `/plan`, değilse "No tasks assigned this week."
- [ ] **Step 4:** Tik iki dokunuşu geçmemeli: satırdaki buton tek dokunuşta tamamlar ve `NotePrompt` açar. `canRecordProgress` false ise buton yok.
- [ ] **Step 5:** `bun run check` çalıştır. Beklenen: 0 error. Manuel: 375px'te öneri kartı ilk ekranda tam görünüyor.
- [ ] **Step 6:** Commit: `feat: Today screen centred on the recommendation loop`

### Task 7: Week ekranı (`/week`)

**Files:**
- Modify: `src/routes/week/+page.svelte` (baştan yazılır. Filtre çubuğu ve gün grid'i yok.)
- Move: `dailyCompletion` ve `categoryBalance` görselleri `+page.svelte`'den buraya (`src/lib/components/daily-completions-chart.svelte`, `category-balance.svelte`)

- [ ] **Step 1:** Başlık: hafta gezinmesi (önceki/sonraki) + `PaceLine` (sadece içinde bulunulan hafta).
- [ ] **Step 2:** Havuz, kategoriye göre gruplu. Her satırda durum, tekrar sayısı, `canRecordProgress` ise durum değiştirme ve tekrar +/-, `canEditPlan` ise havuzdan çıkarma.
- [ ] **Step 3:** Günlük tamamlama grafiği ve kategori dengesi.
- [ ] **Step 4:** Bu haftanın log'ları notlarıyla birlikte, altında `/logs` linki.
- [ ] **Step 5:** `bun run check` çalıştır. Beklenen: 0 error.
- [ ] **Step 6:** Commit: `feat: Week screen with pool, balance and this week's notes`

### Task 8: Plan ekranı (`/plan`) ve son doğrulama

**Files:**
- Create: `src/routes/plan/+page.svelte` (iki sekme: Hierarchy, Milestones. `?tab=` ile seçilir.)
- Move: `src/routes/hierarchy/+page.svelte` içeriği → `src/lib/components/plan/hierarchy-panel.svelte`; `src/routes/milestones/+page.svelte` → `src/lib/components/plan/milestones-panel.svelte` (sayfa dosyaları silinir, Task 5'teki redirect'ler kalır)

- [ ] **Step 1:** Paneller taşınır. Tüm oluşturma, düzenleme, silme, import ve "add to week" kontrolleri `app.canEditPlan` ile sarılır.
- [ ] **Step 2:** `bun test && bun run check && bun run build` çalıştır. Beklenen: hepsi PASS.
- [ ] **Step 3:** Manuel kontrol listesi (gerçek Appwrite projesinde, owner + learner iki hesapla):
  - Owner, learner davet eder. Learner kabul eder, Today'de havuzu görür, tikler, not ekler.
  - Learner hesabında Plan salt okunur.
  - Learner token'ı ile tarayıcı konsolundan bir task satırına `tables.updateRow` denenir. Beklenen: 401/403.
  - Owner'ın Week ekranında learner'ın log'u ve notu görünür.
  - `dailyTargetPercent` 20 yapılır, PaceLine hedefi değişir.
- [ ] **Step 4:** Commit: `feat: Plan screen with hierarchy and milestones tabs`
