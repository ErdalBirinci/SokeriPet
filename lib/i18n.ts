/**
 * The panel's own copy, in the language the browser is set to.
 *
 * Every visible string goes through `t()`, so a Turkish browser gets a Turkish
 * panel while the store listing and this repository stay in English. The English
 * table is the source of truth: a key that is missing from `tr` falls back to it.
 */

export type Locale = 'en' | 'tr'

type Vars = Record<string, string | number>

const EN: Record<string, string> = {
  'app.tagline': 'Sugar Cavern',
  'canvas.label': 'Pixel-art cave where your knight battles a sugar monster',
  'foe.label': 'Foe',
  'foe.fighting': 'fighting',
  'foe.regrouping': 'regrouping',
  'meter.shield': 'Shield',
  'meter.power': 'Strike power',
  'stat.streak': 'streak',
  'stat.best': 'best',
  'stat.slain': 'slain',
  'stat.tir': 'in range',
  'week.title': 'Last 7 days',
  'week.empty': 'no finished days yet',
  'week.recap': '{tir}% in range · best {best}%',
  'week.day': '{day} · {tir}% in range',
  'week.today': 'Today · {state}',
  'week.goalMet': ' · goal met',
  'week.noReading': 'no reading',
  'week.waiting': 'waiting for a reading',
  'goal.title': "Today's goal",
  'goal.progress': '{done} / {goal} min in range',
  'goal.range': 'target range',
  'goal.history': 'Time in range for each of the last 24 hours',
  'goal.days': 'Days played, oldest first, filled when the daily goal was met',
  'log.title': 'Battle log',
  'settings.title': 'Settings',
  'settings.feed': 'Glucose feed',
  'settings.demo': 'Demo feed',
  'settings.bridge': 'SokeriExtension',
  'settings.feedNote':
    'The bridge listens for readings on sokeri.reading and on runtime messages of type sokeripet:reading.',
  'settings.units': 'Units',
  'settings.range': 'Target range',
  'settings.low': 'Low',
  'settings.high': 'High',
  'settings.speed': 'Demo speed',
  'settings.speedLabel': 'Game minutes per real minute',
  'settings.speedReal': '1× (real time)',
  'settings.speedFast': '60× (fast)',
  'settings.speedTurbo': '240× (turbo)',
  'settings.notify': 'Notifications',
  'settings.notifyLabel': 'Desktop notice on goals, badges and Elders',
  'settings.notifyNote':
    'Off by default. One notice per milestone, never a reading or a health alert.',
  'settings.nightscout': 'Nightscout',
  'settings.nightscoutUrl': 'Nightscout URL',
  'settings.nightscoutToken': 'API secret (optional)',
  'settings.nightscoutConnect': 'Connect',
  'settings.nightscoutIdle': 'Not connected.',
  'settings.nightscoutGranted': 'Connected — readings arrive every minute.',
  'settings.nightscoutDenied': 'That site is not allowed, so no reading can arrive.',
  'settings.nightscoutInvalid': 'Enter the full https:// address of your Nightscout site.',
  'settings.nightscoutUnavailable':
    'This browser cannot request site permissions; the bridge contract still works.',
  'settings.nightscoutNote':
    'Reads your own site once a minute. The permission is asked for that origin alone, and nothing is sent anywhere else.',
  'settings.sync': 'Chrome sync',
  'settings.syncLabel': 'Carry progress to other profiles',
  'settings.syncNote':
    'Off by default. Only level, badges and totals are synced through your own Chrome account; readings never leave this device.',
  'settings.save': 'Save settings',
  'settings.reset': 'Reset pet',
  'settings.resetArmed': 'Tap again to reset',
  'settings.error.range': 'Enter both ends of the target range.',
  'settings.error.width': 'The range needs to be at least 20 mg/dL (1.1 mmol/L) wide.',
  'settings.error.bounds': 'Keep the range between 50 and 300 mg/dL.',
  'settings.saved': 'Settings saved.',
  'footnote':
    'Not medical advice. SokeriPet only reads the feed you connect and never writes to it.',
  'conn.demo': 'demo {speed}×',
  'conn.live': 'live cgm',
  'conn.waiting': 'waiting for cgm',
  'hint.stale':
    'No reading for {span} — the knight waits; no progress is lost.',
  'hint.idle':
    'Waiting for a CGM reading. The knight is idle — no progress is lost.',
  'hint.retreat':
    'Shield broken, so the knight stepped back. In-range minutes rebuild it — nothing is lost.',
  'hint.hypo':
    'Hypo Sleep: the knight rests and cannot attack. Wake-ups are rewarded, never punished.',
  'hint.hyper':
    'Hyper Warrior: fast but wild — only 40% of strikes land. Steady wins the fight.',
  'hint.out':
    'Outside the target range: no charge, no penalty. Return to focus for a comeback bonus.',
  'hint.next':
    'Next strike in {minutes} · +1 charge for every in-range minute',
  'hint.staleLive':
    'Waiting for a CGM reading. The knight is idle — no progress is lost.',
  'banner.level': 'Level {level}! Max shield grew to {shield}.',
  'banner.recovery': 'Back in range — comeback bonus +{xp} XP',
  'banner.hyper': 'Hyper Warrior — rapid rise. Powerful, but only 40% accurate.',
  'banner.hypo': 'Hypo Sleep — the knight lies down. Rest is safe.',
  'banner.retreat': 'Shield broke — the knight steps back to regroup.',
  'banner.goal': 'Daily goal met — +{xp} XP',
  'banner.badge': 'Badge unlocked: {badge}',
  'banner.reset': 'Pet reset. Fresh start.',
  'banner.background':
    'The background loop reported a problem; the panel keeps playing.',
  'float.miss': 'MISS',
  'log.startError': 'Something went wrong while starting. Reopen the panel to retry.',
  'log.critical': 'Critical',
  'log.hit': 'Hit',
  'log.damage': '{kind} — {damage} damage to {name}',
  'log.slain': 'Slew {name} · +{xp} XP',
  'log.spawn': '{name} blocks the way',
  'log.level': 'Level up → {level}',
  'log.recovery': 'Back in focus · +{xp} XP comeback bonus',
  'log.modeHyper': 'Hyper Warrior mode',
  'log.modeHypo': 'Hypo Sleep mode',
  'log.modeFocus': 'Back to Focus',
  'log.retreat': 'Shield broke · regrouping (no progress lost)',
  'log.engage': 'Shield restored · re-engaged',
  'log.goal': 'Daily goal · +{xp} XP',
  'log.badge': 'Badge unlocked · {badge}',
  'log.background': 'Background problem: {message}',
  'log.startDemo': 'Demo feed online. Hold the range to charge the knight.',
  'log.startBridge':
    'Waiting for the first reading from the SokeriExtension bridge.',
  'log.startWelcome':
    'Welcome back — level {level}, {defeated} monsters slain.',
  'log.newKnight': 'A new knight awakens in the Sugar Cavern.',
  'scope.waiting': 'SokeriPet — waiting for a glucose reading',
  'scope.title': 'SokeriPet — {value} {unit} · Lv {level}',
  'away.summary': 'While you were away · {parts}',
  'away.inRange': '{span} in range',
  'away.inRangeCavern': '{span} in range (cavern time)',
  'away.skipped': '{span} skipped',
  'away.slainOne': '1 foe slain',
  'away.slainMany': '{count} foes slain',
  'away.levels': 'level {from} → {to}',
  'away.rested': 'the knight rested',
  'mode.focus': 'Focus',
  'mode.hyper': 'Hyper Warrior',
  'mode.hypo': 'Hypo Sleep',
  'unit.mgdl': 'mg/dL',
  'unit.mmol': 'mmol/L',
  'badge.first-slay': 'First foe',
  'badge.ten-slays': 'Ten foes',
  'badge.boss-slayer': 'Boss slayer',
  'badge.hour-streak': 'One hour in range',
  'badge.level-10': 'Level 10',
  'badge.daily-goal': "Today's goal",
  'trait.armored': 'Armored',
  'trait.swift': 'Swift',
  'trait.cursed': 'Cursed',
  'notice.goal.title': 'Daily goal met',
  'notice.goal.body': "+{xp} XP · the knight earned today's goal.",
  'notice.badge.title': 'Badge unlocked',
  'notice.level.title': 'Level {level}',
  'notice.level.body':
    'The knight grew stronger. The shield ceiling went up with it.',
  'notice.elder.title': 'Elder defeated',
  'notice.elder.body': '{name} fell · +{xp} XP',
  'popup.noData': 'No data',
  'popup.new': 'new',
  'popup.paused': 'paused',
  'popup.demo': 'demo',
  'popup.live': 'live cgm',
  'popup.idle': 'Open the panel to wake the knight.',
  'popup.foe': 'Floor {floor} · {monster} · {hp}% HP',
  'popup.target': 'Target {low}–{high} {unit}',
  'popup.stale': 'Nothing is arriving from the feed; the knight waits.',
  'popup.open': 'Open SokeriPet',
  'popup.opening': 'Opening the SokeriPet side panel…',
  'popup.openedTab': 'Opened SokeriPet in a tab.',
  'popup.noPanel': 'Open the browser side panel from the toolbar.',
  'popup.loadError': 'Could not load SokeriPet. Reopen the extension.',
  'popup.footer': 'Your CGM data stays on this device.',
  'label.level': 'level',
  'label.streak': 'streak',
  'label.slain': 'slain',
  'label.tir': 'in range',
}

const TR: Record<string, string> = {
  'app.tagline': 'Şeker Mağarası',
  'canvas.label': 'Şövalyenin bir şeker canavarıyla savaştığı piksel mağara',
  'foe.label': 'Düşman',
  'foe.fighting': 'savaşıyor',
  'foe.regrouping': 'toplanıyor',
  'meter.shield': 'Kalkan',
  'meter.power': 'Vuruş gücü',
  'stat.streak': 'seri',
  'stat.best': 'en iyi',
  'stat.slain': 'devrilen',
  'stat.tir': 'aralıkta',
  'week.title': 'Son 7 gün',
  'week.empty': 'henüz tamamlanmış gün yok',
  'week.recap': '%{tir} aralıkta · en iyi %{best}',
  'week.day': '{day} · %{tir} aralıkta',
  'week.today': 'Bugün · {state}',
  'week.goalMet': ' · hedef tutuldu',
  'week.noReading': 'okuma yok',
  'week.waiting': 'okuma bekleniyor',
  'goal.title': 'Bugünün hedefi',
  'goal.progress': '{done} / {goal} dk aralıkta',
  'goal.range': 'hedef aralık',
  'goal.history': 'Son 24 saatin her biri için aralıkta kalma süresi',
  'goal.days': 'Oynanan günler, en eskiden yeniye; günlük hedef tutulunca dolu',
  'log.title': 'Savaş günlüğü',
  'settings.title': 'Ayarlar',
  'settings.feed': 'Glukoz kaynağı',
  'settings.demo': 'Demo kaynağı',
  'settings.bridge': 'SokeriExtension',
  'settings.feedNote':
    'Köprü, sokeri.reading üzerindeki okumaları ve sokeripet:reading türündeki çalışma zamanı mesajlarını dinler.',
  'settings.units': 'Birimler',
  'settings.range': 'Hedef aralık',
  'settings.low': 'Alt',
  'settings.high': 'Üst',
  'settings.speed': 'Demo hızı',
  'settings.speedLabel': 'Gerçek dakika başına oyun dakikası',
  'settings.speedReal': '1× (gerçek zaman)',
  'settings.speedFast': '60× (hızlı)',
  'settings.speedTurbo': '240× (turbo)',
  'settings.notify': 'Bildirimler',
  'settings.notifyLabel': 'Hedef, rozet ve Yaşlılar için masaüstü bildirimi',
  'settings.notifyNote':
    'Varsayılan olarak kapalı. Her eşik için tek bildirim; asla okuma ya da sağlık uyarısı değil.',
  'settings.nightscout': 'Nightscout',
  'settings.nightscoutUrl': 'Nightscout adresi',
  'settings.nightscoutToken': 'API gizli anahtarı (isteğe bağlı)',
  'settings.nightscoutConnect': 'Bağlan',
  'settings.nightscoutIdle': 'Bağlı değil.',
  'settings.nightscoutGranted': 'Bağlandı — okumalar her dakika geliyor.',
  'settings.nightscoutDenied': 'Bu siteye izin verilmedi, okuma gelemez.',
  'settings.nightscoutInvalid': 'Nightscout sitenizin https:// ile başlayan tam adresini girin.',
  'settings.nightscoutUnavailable':
    'Bu tarayıcı site izni isteyemiyor; köprü sözleşmesi yine çalışır.',
  'settings.nightscoutNote':
    'Kendi sitenizi dakikada bir okur. İzin yalnızca o kaynak için istenir ve başka hiçbir yere veri gönderilmez.',
  'settings.sync': 'Chrome senkronu',
  'settings.syncLabel': 'İlerlemeyi diğer profillere taşı',
  'settings.syncNote':
    'Varsayılan olarak kapalı. Yalnızca seviye, rozetler ve toplamlar kendi Chrome hesabınız üzerinden eşitlenir; okumalar bu cihazdan çıkmaz.',
  'settings.save': 'Ayarları kaydet',
  'settings.reset': 'Evcil hayvanı sıfırla',
  'settings.resetArmed': 'Sıfırlamak için tekrar dokun',
  'settings.error.range': 'Hedef aralığın iki ucunu da girin.',
  'settings.error.width':
    'Aralık en az 20 mg/dL (1,1 mmol/L) genişliğinde olmalı.',
  'settings.error.bounds': 'Aralığı 50 ile 300 mg/dL arasında tutun.',
  'settings.saved': 'Ayarlar kaydedildi.',
  'footnote':
    'Tıbbi tavsiye değildir. SokeriPet yalnızca bağladığınız kaynağı okur, ona asla yazmaz.',
  'conn.demo': 'demo {speed}×',
  'conn.live': 'canlı cgm',
  'conn.waiting': 'cgm bekleniyor',
  'hint.stale':
    '{span} boyunca okuma yok — şövalye bekliyor; hiçbir ilerleme kaybolmaz.',
  'hint.idle':
    'CGM okuması bekleniyor. Şövalye bekliyor — hiçbir ilerleme kaybolmaz.',
  'hint.retreat':
    'Kalkan kırıldı, şövalye geri çekildi. Aralıktaki dakikalar onu yeniden kurar — hiçbir şey kaybolmaz.',
  'hint.hypo':
    'Hipo Uyku: şövalye dinleniyor ve saldıramıyor. Uyanışlar ödüllendirilir, asla cezalandırılmaz.',
  'hint.hyper':
    'Hiper Savaşçı: hızlı ama savruk — vuruşların yalnızca %40’ı isabet eder. İstikrar kazanır.',
  'hint.out':
    'Hedef aralığın dışında: yükleme yok, ceza yok. Dönüşte geri dönüş bonusu sizi bekler.',
  'hint.next':
    'Sonraki vuruş {minutes} sonra · her aralık dakikası +1 yükleme',
  'hint.staleLive':
    'CGM okuması bekleniyor. Şövalye bekliyor — hiçbir ilerleme kaybolmaz.',
  'banner.level': 'Seviye {level}! En yüksek kalkan {shield} oldu.',
  'banner.recovery': 'Aralığa döndün — geri dönüş bonusu +{xp} XP',
  'banner.hyper': 'Hiper Savaşçı — hızlı yükseliş. Güçlü, ama yalnızca %40 isabet.',
  'banner.hypo': 'Hipo Uyku — şövalye uzanıyor. Dinlenmek güvenli.',
  'banner.retreat': 'Kalkan kırıldı — şövalye toparlanmak için geri çekildi.',
  'banner.goal': 'Günlük hedef tutuldu — +{xp} XP',
  'banner.badge': 'Rozet açıldı: {badge}',
  'banner.reset': 'Evcil hayvan sıfırlandı. Yeni bir başlangıç.',
  'banner.background':
    'Arka plan döngüsü bir sorun bildirdi; panel oynamaya devam ediyor.',
  'float.miss': 'ISKA',
  'log.startError': 'Başlatılırken bir şeyler ters gitti. Tekrar denemek için paneli yeniden aç.',
  'log.critical': 'Kritik',
  'log.hit': 'Vuruş',
  'log.damage': '{kind} — {name} canavarına {damage} hasar',
  'log.slain': '{name} devrildi · +{xp} XP',
  'log.spawn': '{name} yolu kapatıyor',
  'log.level': 'Seviye atlandı → {level}',
  'log.recovery': 'Yeniden odakta · +{xp} XP geri dönüş bonusu',
  'log.modeHyper': 'Hiper Savaşçı modu',
  'log.modeHypo': 'Hipo Uyku modu',
  'log.modeFocus': 'Yeniden Odak',
  'log.retreat': 'Kalkan kırıldı · toparlanıyor (ilerleme kaybı yok)',
  'log.engage': 'Kalkan onarıldı · yeniden savaşta',
  'log.goal': 'Günlük hedef · +{xp} XP',
  'log.badge': 'Rozet açıldı · {badge}',
  'log.background': 'Arka plan sorunu: {message}',
  'log.startDemo': 'Demo kaynağı çevrimiçi. Şövalyeyi doldurmak için aralıkta kal.',
  'log.startBridge': 'SokeriExtension köprüsünden ilk okuma bekleniyor.',
  'log.startWelcome': 'Tekrar hoş geldin — seviye {level}, {defeated} canavar devrildi.',
  'log.newKnight': 'Şeker Mağarası’nda yeni bir şövalye uyanıyor.',
  'scope.waiting': 'SokeriPet — glukoz okuması bekleniyor',
  'scope.title': 'SokeriPet — {value} {unit} · Sv {level}',
  'away.summary': 'Sen yokken · {parts}',
  'away.inRange': '{span} aralıkta',
  'away.inRangeCavern': '{span} aralıkta (mağara zamanı)',
  'away.skipped': '{span} atlandı',
  'away.slainOne': '1 düşman devrildi',
  'away.slainMany': '{count} düşman devrildi',
  'away.levels': 'seviye {from} → {to}',
  'away.rested': 'şövalye dinlendi',
  'mode.focus': 'Odak',
  'mode.hyper': 'Hiper Savaşçı',
  'mode.hypo': 'Hipo Uyku',
  'unit.mgdl': 'mg/dL',
  'unit.mmol': 'mmol/L',
  'badge.first-slay': 'İlk düşman',
  'badge.ten-slays': 'On düşman',
  'badge.boss-slayer': 'Yaşlı avcısı',
  'badge.hour-streak': 'Bir saat aralıkta',
  'badge.level-10': 'Seviye 10',
  'badge.daily-goal': 'Bugünün hedefi',
  'trait.armored': 'Zırhlı',
  'trait.swift': 'Çevik',
  'trait.cursed': 'Lanetli',
  'notice.goal.title': 'Günlük hedef tutuldu',
  'notice.goal.body': '+{xp} XP · şövalye bugünün hedefini kazandı.',
  'notice.badge.title': 'Rozet açıldı',
  'notice.level.title': 'Seviye {level}',
  'notice.level.body': 'Şövalye güçlendi. Kalkan tavanı da yükseldi.',
  'notice.elder.title': 'Yaşlı devrildi',
  'notice.elder.body': '{name} devrildi · +{xp} XP',
  'popup.noData': 'Veri yok',
  'popup.new': 'yeni',
  'popup.paused': 'duraklatıldı',
  'popup.demo': 'demo',
  'popup.live': 'canlı cgm',
  'popup.idle': 'Şövalyeyi uyandırmak için paneli aç.',
  'popup.foe': 'Kat {floor} · {monster} · %{hp} can',
  'popup.target': 'Hedef {low}–{high} {unit}',
  'popup.stale': 'Kaynaktan bir şey gelmiyor; şövalye bekliyor.',
  'popup.open': 'SokeriPet’i aç',
  'popup.opening': 'SokeriPet yan paneli açılıyor…',
  'popup.openedTab': 'SokeriPet bir sekmede açıldı.',
  'popup.noPanel': 'Tarayıcının yan panelini araç çubuğundan aç.',
  'popup.loadError': 'SokeriPet yüklenemedi. Eklentiyi yeniden aç.',
  'popup.footer': 'CGM verin bu cihazda kalır.',
  'label.level': 'seviye',
  'label.streak': 'seri',
  'label.slain': 'devrilen',
  'label.tir': 'aralıkta',
}

/** Exported for the parity test: every locale must cover every key. */
export const TABLES: Record<Locale, Record<string, string>> = { en: EN, tr: TR }

let current: Locale | null = null

/** A Turkish browser gets a Turkish panel; anything else stays English. */
export function detectLocale(language?: string): Locale {
  const tag = language ?? globalThis.navigator?.language ?? 'en'
  return tag.toLowerCase().startsWith('tr') ? 'tr' : 'en'
}

/** English until a surface calls `setLocale(detectLocale())` at boot. */
export function getLocale(): Locale {
  return current ?? 'en'
}

export function setLocale(locale: Locale): void {
  current = locale
}

/** One string in the current locale, with `{name}` placeholders filled in. */
export function t(key: string, vars: Vars = {}): string {
  const text = TABLES[getLocale()][key] ?? EN[key] ?? key
  return text.replace(/\{(\w+)\}/g, (match, name: string) =>
    name in vars ? String(vars[name]) : match,
  )
}

/** Translates the static copy the HTML marks, then the document's language. */
export function applyI18n(root: ParentNode = document): void {
  for (const node of root.querySelectorAll<HTMLElement>('[data-i18n]')) {
    node.textContent = t(node.dataset.i18n ?? '')
  }
  for (const node of root.querySelectorAll<HTMLElement>('[data-i18n-title]')) {
    node.setAttribute('title', t(node.dataset.i18nTitle ?? ''))
  }
  for (const node of root.querySelectorAll<HTMLElement>('[data-i18n-aria]')) {
    node.setAttribute('aria-label', t(node.dataset.i18nAria ?? ''))
  }
  if (typeof document !== 'undefined') {
    document.documentElement.lang = getLocale()
  }
}
