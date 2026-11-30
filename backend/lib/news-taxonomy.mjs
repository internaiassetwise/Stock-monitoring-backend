// =============================================================================
// Shared news taxonomy + classifier (migrate-v10).
//
// Single source of truth for the 7-way category vocabulary so all three
// fetchers (rss-property, rss-extended, gemini-search) emit the same keys the
// frontend filters on. Migrated out of rss-extended.mjs (which previously
// owned the only copy of classifyCategory) and extended with a COMPETITOR
// bucket that splits rival-developer news out of INDUSTRY.
//
// Priority mirrors migrate-v9.js + the new COMPETITOR pass:
//   1. ASW mention             → COMPANY        (ASW always wins)
//   2. BoT rate keywords       → RATES
//   3. Housing-policy keywords → GOV_POLICY
//   4. Competitor mention      → COMPETITOR     (rival devs, not ASW)
//   5. legacy hint fallbacks   → GOV_POLICY / RATES / POLITICS / INDUSTRY
//   6. RE-market regex         → INDUSTRY
//   7. catch-all               → MACRO
// =============================================================================

// migrate-v13: 4 driver categories for the TITLE (Phuket / foreign-buyer)
// panel join the original 7. Which stock uses which subset lives in
// stocks.js (STOCKS[stock].categories) — this list is the superset the DB
// may contain.
export const TAXONOMY_CATEGORIES = [
  'COMPANY', 'COMPETITOR', 'RATES', 'GOV_POLICY', 'POLITICS', 'INDUSTRY', 'MACRO',
  'TOURISM', 'GEOPOLITICS', 'OIL', 'FX',
];
export const ALLOWED_CATEGORIES = new Set(TAXONOMY_CATEGORIES);

// stocks.js is CommonJS (db.js/server.js need it synchronously) — pull it in
// the same way yahoo.mjs pulls prop-basket.js.
import { createRequire } from 'module';
const require = createRequire(import.meta.url);
const { STOCKS, DEFAULT_STOCK } = require('./stocks.js');

// Categories a given stock's pipeline may emit. Unknown stock falls back to
// the ASW set — reads must never throw here (writes validate via assertStock
// long before classification happens).
export function categoriesForStock(stock) {
  return (STOCKS[stock] || STOCKS[DEFAULT_STOCK]).categories;
}

// ASW / Assetwise tokens — the monitored stock.
export const ASW_TOKENS = ['ASW', 'Assetwise', 'Asset Wise', 'แอสเซทไวส์', 'แอสเสทไวส์'];

// ── TITLE (Rhom Bho Property) tokens ─────────────────────────────────────────
// Thai names are unambiguous and need no guard. The Latin ticker "TITLE" is a
// common English WORD, so it gets the same treatment this file already gives
// bare AP/LH/QH: never trusted alone. Three defenses, in order:
//   1. scrub "title deed(s)" first — the single most common English collocation
//      in Thai property news ("PHUKET TITLE DEED PROBE" is about โฉนด, not the
//      stock). โฉนด-adjacent TITLE is scrubbed for the same reason.
//   2. bounded UPPERCASE match only (headlines write tickers uppercase;
//      lowercase "title" never means the stock).
//   3. context cue required — a stock/property/Phuket word must appear
//      elsewhere in the headline. Bare `SET`/`mai` are deliberately NOT cues
//      ("SET TITLE SPONSOR" must not match); genuine ticker headlines carry
//      หุ้น/เทรด/งบ/ภูเก็ต alongside.
// Brand form "The Title <Project>" (e.g. "The Title Heritage Bang-Tao") is
// matched case-sensitively with a following capitalized word.
export const TITLE_STOCK_TOKENS_TH = ['ร่มโพธิ์', 'เดอะ ไทเทิล', 'เดอะไทเทิล'];
const TITLE_DEED_SCRUB_RE = /title[\s.-]?deeds?|โฉนด\s*TITLE|TITLE\s*โฉนด/gi;
const TITLE_TICKER_RE = /(?<![A-Za-z])TITLE(?![A-Za-z])/;      // case-sensitive
const TITLE_BRAND_RE = /(?<![A-Za-z])The Title\s+[A-Z฀-๿]/; // "The Title Serenity", "The Title ภูเก็ต"
// ASW / บริษัทย่อย are cues too: the parent named beside "TITLE" means the
// stock ("ASW ส่ง TITLE ตั้ง 4 บริษัทย่อยใหม่").
const TITLE_CONTEXT_CUE_RE = /หุ้น|ภูเก็ต|Phuket|อสังหา|คอนโด|วิลล่า|villa|condo|ผลประกอบการ|งบ|กำไร|รายได้|ปันผล|เทรด|ตลาดหลักทรัพย์|ร่มโพธิ์|(?<![A-Za-z])ASW(?![A-Za-z])|แอสเซทไวส์|บริษัทย่อย/i;

export function headlineMentionsTitleStock(title) {
  if (!title) return false;
  const t = String(title);
  if (TITLE_STOCK_TOKENS_TH.some(kw => t.includes(kw))) return true;
  if (/rhom\s*bho/i.test(t)) return true;
  const scrubbed = t.replace(TITLE_DEED_SCRUB_RE, ' ');
  if (TITLE_BRAND_RE.test(scrubbed)) return true;
  return TITLE_TICKER_RE.test(scrubbed) && TITLE_CONTEXT_CUE_RE.test(scrubbed);
}

// Rival Thai property developers — the COMPETITOR bucket. Thai full names are
// the reliable signal (low false-positive) and are the workhorse for both the
// RSS classifier and the migrate-v10 SQL backfill. Longer English SET tickers
// are also matched case-sensitively on letter-boundaries so an English-only
// headline still tags; bare 2-letter tickers (AP/LH/QH) are intentionally NOT
// matched as tickers (their Thai names below cover them, and "LH"/"AP" as bare
// tokens collide with e.g. LH Securities the broker or unrelated words).
export const COMPETITOR_TOKENS = [
  'แลนด์แอนด์เฮ้าส์', 'แลนด์ แอนด์ เฮ้าส์',   // LH
  'เอพี',                                   // AP (Asian Property)
  'ศุภาลัย',                                // SPALI
  'สิริ เวนเชอร์', 'สิริวงศ์พร็อพเพอร์ตี้',  // SIRI
  'โนเบิล',                                 // NOBLE
  'ออริจิ้น',                               // ORI
  'อนันดา',                                 // ANAN
  'แอล.พี.เอ็น', 'แอลพีเอ็น',                // LPN
  'ควอลิตี้เฮาส์',                           // QH
  'ดับบลิวเอชเอ',                            // WHA
];
// ≥3-char English tickers safe to match as bounded uppercase tokens. Lookaround
// boundaries (`(?<![A-Za-z])…(?![A-Za-z])`) stop a match inside another word.
const COMPETITOR_TICKER_RE = /(?<![A-Za-z])(SPALI|SIRI|NOBLE|ORI|ANAN|LPN|WHA|QH)(?![A-Za-z])/;

export function headlineMentionsAsw(title) {
  if (!title) return false;
  const t = title.toLowerCase();
  return ASW_TOKENS.some(kw => t.includes(kw.toLowerCase()));
}

export function headlineMentionsCompetitor(title) {
  if (!title) return false;
  const t = title.toLowerCase();
  if (COMPETITOR_TOKENS.some(kw => t.includes(kw.toLowerCase()))) return true;
  return COMPETITOR_TICKER_RE.test(title); // case-sensitive — uppercase tickers only
}

// Natural disasters and building collapses — MACRO on both panels. The user
// reads these as macro shocks (the 28 Mar 2025 earthquake hit Bangkok condo
// demand directly), and without this rule an "แผ่นดินไหวกระทบคอนโด" headline
// filed under INDUSTRY and a flood headline fell through to whatever else it
// mentioned. `flood` is word-bounded and not followed by "of", so "a flood of
// new supply" doesn't match.
const DISASTER_RE = /แผ่นดินไหว|อาฟเตอร์ช็อก|อุทกภัย|น้ำท่วม|น้ำป่า|ดินถล่ม|สึนามิ|ภัยพิบัติ|ตึกถล่ม|อาคารถล่ม|พายุ(?!ทางเศรษฐกิจ)|earthquake|tsunami|\bflood(s|ing|ed)?\b(?!\s+of\b)/i;

export function headlineIsDisaster(title) {
  return !!title && DISASTER_RE.test(String(title));
}

// Per-stock dispatch (migrate-v13). Default 'ASW' keeps every existing call
// site behaving exactly as before.
export function classifyCategory(title, hint, stock = 'ASW') {
  if (stock === 'TITLE') return classifyCategoryTitleStock(title, hint);
  return classifyCategoryAsw(title, hint);
}

// ── TITLE branch ─────────────────────────────────────────────────────────────
// Priority mirrors the panel's reason to exist: the stock itself, then rates,
// then policy that gates foreign buying, then the four demand drivers, then
// the Phuket property market. Thai politics folds into MACRO (it reaches
// TITLE through tourism/FX — no POLITICS bucket on this panel).
function classifyCategoryTitleStock(title, hint) {
  if (!title) return 'MACRO';

  // (a) TITLE-name wins over everything (same rule as ASW-name for ASW).
  if (headlineMentionsTitleStock(title)) return 'COMPANY';

  // (b) BoT rate keywords — shared with the ASW branch.
  if (/กนง\.|ดอกเบี้ยนโยบาย|อัตราดอกเบี้ย/.test(title)) return 'RATES';

  // (c) Policy that gates foreign ownership/buying — quota, nominee
  //     crackdown, leasehold, transfer/mortgage fees, LTV.
  if (/LTV|ค่าโอน|ค่าจดจำนอง|โควตาต่างชาติ|ต่างชาติถือครอง|นอมินี|nominee|ลีสโฮลด์|leasehold|เช่าระยะยาว|มาตรการอสังหาฯ|ลดค่าธรรมเนียม.*(โอน|จดจำนอง)/i.test(title)) return 'GOV_POLICY';

  // (c') Disasters → MACRO, ahead of tourism: "แผ่นดินไหว นักท่องเที่ยวยกเลิก"
  //      is a disaster story first.
  if (headlineIsDisaster(title)) return 'MACRO';

  // (d) Travel access — visas, arrivals, flights, airport capacity. Checked
  //     BEFORE geopolitics so "นักท่องเที่ยวรัสเซีย..." lands here, not in war news.
  if (/วีซ่า|visa|นักท่องเที่ยว|นทท\.|เที่ยวบิน|สายการบิน|สนามบิน|ท่องเที่ยว|tourist|flight|airport|arrival/i.test(title)) return 'TOURISM';

  // (e) Oil — the Russian-buyer wealth proxy. Before GEOPOLITICS so
  //     "คว่ำบาตรน้ำมันรัสเซีย" files under the finer bucket.
  if (/น้ำมันดิบ|ราคาน้ำมัน|Urals|Brent|WTI|OPEC|โอเปก/i.test(title)) return 'OIL';

  // (f) Currencies & moving money — baht strength, RUB/CNY, transfer rules.
  //     ค่าเงิน (any currency), แข็งค่า/อ่อนค่า and the fund-flow wording were
  //     missing, so "รูเบิลอ่อนค่าหนัก" matched only by luck and "ค่าเงินดอลลาร์…"
  //     not at all. Latin words are case-insensitive; the RUB/CNY tickers stay
  //     case-sensitive so "rub"/"cny" inside English words can't match.
  if (/ค่าเงิน|เงินบาท|บาทแข็ง|บาทอ่อน|แข็งค่า|อ่อนค่า|รูเบิล|เงินหยวน|อัตราแลกเปลี่ยน|ทุนสำรอง|เงินทุน(ต่างชาติ|ต่างประเทศ)?ไหล|โอนเงิน(ระหว่าง|ต่าง)ประเทศ|USD\/THB|SWIFT|fund\s?flows?|exchange rate|forex/i.test(title)
      || /(?<![A-Za-z])(RUB|CNY)(?![A-Za-z])/.test(title)) return 'FX';

  // (f') Foreign buyers buying property ("รัสเซียแซงเมียนมา…ผู้ซื้อคอนโด",
  //      "ยอดโอนคอนโดต่างชาติ Q3 รัสเซีย-อินเดียยังแรง") is demand data, not war
  //      news — unless the headline is about the war or sanctions themselves.
  if (/คอนโด|ยอดโอน|อสังหา|วิลล่า|ที่อยู่อาศัย|condo|villa|property/i.test(title)
      && !/สงคราม|คว่ำบาตร|หยุดยิง|เจรจาสันติภาพ|ceasefire|sanction|(?<![A-Za-z])war(?![A-Za-z])/i.test(title)) return 'INDUSTRY';

  // (g) Wars, sanctions, ceasefire talks — the buyers' home-front news.
  if (/สงคราม|ยูเครน|รัสเซีย|เครมลิน|คว่ำบาตร|หยุดยิง|เจรจาสันติภาพ|ceasefire|sanction|(?<![A-Za-z])war(?![A-Za-z])|Ukraine|Russia|Kremlin|NATO|ตะวันออกกลาง|อิสราเอล|Israel/i.test(title)) return 'GEOPOLITICS';

  // (h) TITLE-specific RSS hints (rss queries tag these).
  if (hint === 'tourism') return 'TOURISM';
  if (hint === 'foreign_demand' || hint === 'phuket_sector') return 'INDUSTRY';
  // Shared legacy hints keep their meaning, except 'political' → MACRO here.
  if (hint === 'sector_policy') return 'GOV_POLICY';
  if (hint === 'interest_rate') return 'RATES';
  // No 'macro_fx' → FX fallback: a real currency headline already matched (f),
  // so all the hint added was the off-topic hits of the "ค่าเงินบาท USD" query —
  // gold prices, a Phuket condo buyer's guide — filed as FX.
  if (hint === 'sector_data' || hint === 'peer_news') return 'INDUSTRY';

  // (i) Phuket / property-market trends, incl. foreign-buyer demand data.
  if (/อสังหา|ที่อยู่อาศัย|คอนโด|วิลล่า|บ้านจัดสรร|ภูเก็ต|Phuket|ต่างชาติ.*(ซื้อ|โอน|ถือครอง)/i.test(title)) return 'INDUSTRY';

  // (j) Everything else — including Thai politics — is MACRO on this panel.
  return 'MACRO';
}

// ── ASW branch (pre-v13 behaviour, unchanged except the subsidiary rule) ────
function classifyCategoryAsw(title, hint) {
  if (!title) return 'MACRO';

  // (a) ASW-name wins over everything per the disambiguation rules.
  if (headlineMentionsAsw(title)) return 'COMPANY';

  // (a') TITLE (ร่มโพธิ์) is ASW's 68.9% subsidiary — its results consolidate
  //      into ASW, and the market reads its news as ASW news ("ASW โตแรง
  //      TITLE หนุน"). A TITLE-only headline is COMPANY on the ASW panel too.
  if (headlineMentionsTitleStock(title)) return 'COMPANY';

  // (b) BoT rate-decision keywords — main subject IS the rate decision.
  if (/กนง\.|ดอกเบี้ยนโยบาย|อัตราดอกเบี้ย/.test(title)) return 'RATES';

  // (c) Housing-policy keywords — government measures specific to real estate.
  if (/LTV|ค่าโอน|ค่าจดจำนอง|สมาคมบ้านจัดสรร|มาตรการอสังหาฯ/.test(title)) return 'GOV_POLICY';

  // (c') Post-pass GOV_POLICY variants — "ลดค่าธรรมเนียมโอน", etc.
  if (/ลดค่าธรรมเนียม.*(โอน|จดจำนอง|จดทะเบียน|อสังหาฯ|ที่อยู่อาศัย)/.test(title)) return 'GOV_POLICY';
  if (/ค่าธรรมเนียม.*(โอน|จดจำนอง|จดทะเบียน).*(อสังหาฯ|ที่อยู่อาศัย)/.test(title)) return 'GOV_POLICY';
  if (/มาตรการกระตุ้นอสังหาฯ/.test(title)) return 'GOV_POLICY';

  // (c'') Disasters → MACRO, before competitor/industry: "แผ่นดินไหวฉุดยอด
  //       presale อสังหาฯ" is a disaster story, not an industry trend.
  if (headlineIsDisaster(title)) return 'MACRO';

  // (d) Competitor mention (a rival developer named, not ASW) → COMPETITOR.
  //     Placed after rate/policy so a rate/policy article that happens to name
  //     a rival still classifies by its main subject.
  if (headlineMentionsCompetitor(title)) return 'COMPETITOR';

  // (e) Legacy hint fallbacks.
  if (hint === 'sector_policy') return 'GOV_POLICY';
  if (hint === 'interest_rate') return 'RATES';
  if (hint === 'political') return 'POLITICS';
  if (hint === 'sector_data' || hint === 'peer_news') return 'INDUSTRY';

  // (f) RE-market trends without a specific policy.
  if (/อสังหา|ที่อยู่อาศัย|คอนโด|บ้านจัดสรร/.test(title)) return 'INDUSTRY';

  // (g) Catch-all — FX/baht/employment + everything not covered above.
  return 'MACRO';
}

// ── settleCategory: hard rules over a category someone else chose ───────────
// Gemini picks a category per story and was trusted as-is. Read back over
// Sep–Nov 2026 it filed the SET's new trading rules, the Thai–US trade deal
// and IMF warnings under POLITICS, "หุ้น DELTA ร่วง" and an A5 story as ASW
// COMPANY news, and gold prices / a Phuket condo guide as TITLE FX. These are
// the cases a rule can decide without judgement; everything else keeps the
// model's pick. Used for Gemini output, the gap backfill, and the one-off
// re-check of stored rows (scripts/recheck-news-categories.mjs).
const MARKET_ECON_RE = /ตลท\.|ตลาดหลักทรัพย์|ก\.ล\.ต\.|ตลาดทุน|ตลาดหุ้น|หุ้นไทย|หุ้นเทค|หุ้นโลก|ดีลการค้า|(ข้อ|ความ)ตกลงการค้า|การค้าต่างตอบแทน|(?<![A-Za-z])(FTA|DEFA|IMF|GDP)(?![A-Za-z])|World Bank|ธนาคารโลก|จีดีพี|เงินเฟ้อ|ภาษีนำเข้า|ภาษีศุลกากร|ภาษีส่งออก|tariff|ส่งออก|นำเข้า|fund\s?flow|ค่าเงิน|เงินบาท|บาทแข็ง|บาทอ่อน|เศรษฐกิจ|ลงทุน/i;
// Politics proper — parliament, parties, elections bodies, courts, protests.
// A headline with one of these stays POLITICS even when it names the economy.
const POLITICAL_ACT_RE = /ม็อบ|ชุมนุม|ประท้วง|สภา|ส\.ส\.|ส\.ว\.|(?<![ก-๙])สว\.|พรรค|ฝ่ายค้าน|อภิปราย|ซักฟอก|ไม่ไว้วางใจ|กกต|ศาลรัฐธรรมนูญ|ศาล\s?รธน|ยุบสภา|ปรับ\s?ครม|ป\.ป\.ช/;
// What TITLE's FX bucket is for (mirrors rule (f) of the TITLE branch).
// Plus the money-movement words a currency story about the buyers uses
// ("ระบบเงินใต้ดิน", "เขี่ยทิ้งดอลลาร์", grey-money checks on transfers).
const FX_RE = /สกุลเงิน|ดอลลาร์|ดอลล่าร์|เคลื่อนเงิน|เงินใต้ดิน|เงินเทา|grey money|ฟอกเงิน|คริปโต|crypto|เงินโอน|พันธบัตร|ค่าเงิน|เงินบาท|บาทแข็ง|บาทอ่อน|แข็งค่า|อ่อนค่า|รูเบิล|เงินหยวน|อัตราแลกเปลี่ยน|ทุนสำรอง|เงินทุน(ต่างชาติ|ต่างประเทศ)?ไหล|โอนเงิน|USD\/THB|SWIFT|fund\s?flows?|exchange rate|forex/i;
const FX_TICKER_RE = /(?<![A-Za-z])(RUB|CNY)(?![A-Za-z])/;
const GOLD_RE = /ราคาทอง|ทองคำ|ทองแท่ง|ทองรูปพรรณ|\bgold\b/i;

// A link that is the company's own page — its SET news feed (symbol=ASW) or
// its investor-relations site — names the company even when the headline is
// a bare filing title ("งบการเงิน ไตรมาสที่ 1/2569 (สอบทานแล้ว)").
const OWN_PAGE_RE = {
  ASW: /[?&]symbol=ASW(?![A-Za-z])|assetwise\.co\.th/i,
  TITLE: /[?&]symbol=TITLE(?![A-Za-z])|rhombho/i,
};

const FILING_TITLE_RE = /งบการเงิน|ผู้ถือหุ้น|บริษัทย่อย|คำอธิบายและวิเคราะห์ของฝ่ายจัดการ|เพิ่มทุน|จ่ายเงินปันผล|แบบ\s?59|\(F45\)|Financial Statements|Notification on/i;
// ASW's own project brands — enough to KEEP a COMPANY pick, never to grant one.
const ASW_BRAND_RE = /(?<![A-Za-z])(Modiz|Kave|Atmoz|Brown Condo|Kaave)(?![A-Za-z])/i;

export function settleCategory(stock, claimed, title, summary = '', url = '') {
  if (!title) return categoriesForStock(stock).includes(claimed) ? claimed : 'MACRO';
  const names = stock === 'TITLE'
    ? (t) => headlineMentionsTitleStock(t)
    : (t) => headlineMentionsAsw(t) || headlineMentionsTitleStock(t);
  // 1. The stock is named in the headline → its own news, whatever was claimed.
  if (names(title)) return 'COMPANY';
  // 2. Disasters are MACRO (prompt rule, enforced) — but only over buckets a
  //    disaster has no business in. A property story about floods
  //    ("น้ำท่วมจุดเปลี่ยนอสังหาฯ") stays INDUSTRY, a rival's flood-hit presales
  //    stay COMPETITOR, and flood relief by the cabinet stays GOV_POLICY.
  if (headlineIsDisaster(title) && !['INDUSTRY', 'COMPETITOR', 'GOV_POLICY', 'COMPANY', 'OIL'].includes(claimed)) return 'MACRO';
  // 3. COMPANY needs the stock named in the headline or the summary; a story
  //    that names neither ("หุ้น DELTA ร่วง") gets the keyword rules instead.
  //    Keeping a COMPANY pick is looser than granting one: on TITLE the bare
  //    uppercase ticker or "The Title …" brand is enough ("TITLE เตรียมโอน 2
  //    โครงการ" has no context word), and so is the parent ASW.
  if (claimed === 'COMPANY') {
    if (names(summary || '') || (OWN_PAGE_RE[stock] || OWN_PAGE_RE.ASW).test(url || '')) return 'COMPANY';
    // A bare filing title ("งบการเงินไตรมาสที่ 3/2564", "มติที่ประชุมผู้ถือหุ้น")
    // names no one because the filer is implied; it was fetched for this stock.
    if (FILING_TITLE_RE.test(title) && !headlineMentionsCompetitor(title)) return 'COMPANY';
    if (stock === 'ASW' && ASW_BRAND_RE.test(title)) return 'COMPANY';
    if (stock === 'TITLE') {
      const scrubbed = title.replace(TITLE_DEED_SCRUB_RE, ' ');
      if (TITLE_TICKER_RE.test(scrubbed) || /the title\s/i.test(scrubbed) || headlineMentionsAsw(title)) return 'COMPANY';
    }
    return classifyCategory(title, null, stock);
  }
  if (!categoriesForStock(stock).includes(claimed)) return classifyCategory(title, null, stock);
  // 4. ASW POLITICS that is really markets / trade / the economy → MACRO.
  if (stock === 'ASW' && claimed === 'POLITICS' && MARKET_ECON_RE.test(title) && !POLITICAL_ACT_RE.test(title)) return 'MACRO';
  // 5. TITLE FX must be about a currency or moving money; gold is not FX.
  if (stock === 'TITLE' && claimed === 'FX') {
    if (GOLD_RE.test(title) && !FX_RE.test(title)) return 'MACRO';
    if (!FX_RE.test(title) && !FX_TICKER_RE.test(title)) return classifyCategory(title, null, stock);
  }
  return claimed;
}

// ── TITLE tourism relevance ──────────────────────────────────────────────────
// The three tourism RSS queries ("นักท่องเที่ยว ภูเก็ต", "เที่ยวบิน ภูเก็ต
// รัสเซีย", "วีซ่า นักท่องเที่ยว ไทย") used to accept every hit, so the TITLE
// tourism tab filled with drownings, festivals, a lion-café bite, a Chiang Mai
// governor's profile and Patong traffic. TITLE cares about tourism as foreign
// demand for Phuket property: arrivals, flights, visas, source markets, big
// Phuket money. Decided in tiers (scripts/hide-offtopic-tourism.mjs applies
// the same test to rows stored before it existed):
//   1. NOISE   — incidents, crime, police ops, festivals, promos, domestic or
//                outbound travel, Pattaya/EEC → drop, whatever else it says
//   2. STRONG  — flights, airports, arrivals, visa policy, entry fees → keep
//   3. SOFT    — party politics, another province with no Phuket/Andaman
//                mention → drop
//   4. SIGNAL  — any other foreign-demand word → keep; nothing at all → drop
const TOURISM_NOISE_RE = /จมน้ำ|จมสระ|เสียชีวิต|ศพ|ร่าง(นักท่องเที่ยว|ชาย|หญิง)|พบร่าง|สลด|ระทึก|สาหัส|ช็อก|รวบ|จับกุม|ทลาย|ตบหน้า|ชนรถ|พลิกตะแคง|แขนหัก|ลอยคว่ำ|ลอยเคว้ง|ติดหล่ม|ข่มขู่|กร่าง|แสบ|ถอนวีซ่า|ถอน.{0,3}วีซา|เนรเทศ|ผลักดันพ้น|คาราโอเกะ|ไกด์เถื่อน|สวมรอย|ตำรวจ|ตร\.|สภ\.|ผบช\.|ยุทธการ|ปูพรม|กวาดล้าง|สถานบันเทิง|ไวรัล|คลิป|สิงโต|แมงกะพรุน|วีรกรรม|พฤติกรรม|ทูต|CIA|เครื่องบินทหาร|ทหารสหรัฐ|กองทัพเรือ|ซิม|SIM|คูปอง|F&B|WiPay|Wi Wallet|Bitazza|แกร็บ|เอเชียทีค|เพย์เมนต์|Visa Destinations|ชวน|เลือกโซน|QSR|มวย|ไตรกีฬา|festival|HERO RUN|กินผัก|กินเจ|แห่พระ|ขบวนแห่|ม้าทรง|ลอยกระทง|ประทัด|ศาลเจ้า|อ๊าม|ดิวาลี|คเณศ|เจี๊ยะฉ่าย|ไทยเที่ยวไทย|เที่ยวในประเทศ|เที่ยวทั่วไทย|คนไทยเที่ยว|เที่ยวนอก|เกาหลีใต้|K-ETA|มาเก๊า|ไต้หวัน|เซนได|พ่อแม่|ปี59|แพลงก์ตอน|คลื่นซัด|Hackathon|ปั้นคนรุ่นใหม่|เกษตร|ขยะ|รถติด|ทางด่วน|กัญชา|ม็อบ|ชุมนุม|สุดทน|ขี่จยย|ปิดถนน|ถ่ายคอนเทนต์|ผู้ว่าราชการ|ต่อเครื่อง|พัทยา|EEC|เกาะเต่า|สมุย|พะงัน/i;
const TOURISM_STRONG_RE = /เที่ยวบิน|บินตรง|เปิดบิน|หยุดบิน|เส้นทางบิน|สายการบิน|แอร์ไลน์|สนามบิน|ทอท\.|(?<![A-Za-z])AOT(?![A-Za-z])|ผู้โดยสาร|ล้านคน|แสนคน|ฟรีวีซ่า|วีซ่า|ค่าเหยียบแผ่นดิน|ค่าธรรมเนียม|Golden Week|โกลเด้นวีค|นักท่องเที่ยว(ชาว)?(รัสเซีย|จีน|อินเดีย|ยุโรป|ต่างชาติ|ระยะไกล)/i;
const TOURISM_SOFT_RE = /ปชป\.|กล้าธรรม|พรรค|ป่วน/;
const OTHER_PLACE_RE = /เชียงใหม่|สงขลา|น่าน|อีสาน|หัวหิน|หาดใหญ่|กรุงเทพ|ประจวบ|สิมิลัน/;
const ANDAMAN_RE = /ภูเก็ต|Phuket|อันดามัน|กระบี่|ป่าตอง|กะตะ|กะรน|บางเทา|ราไวย์/i;
const TOURISM_SIGNAL_RE = /ต่างชาติ|ท่องเที่ยวไทย|รัสเซีย|จีน|อินเดีย|ยุโรป|อิสราเอล|คาซัค|เวียดนาม|ไฮซีซั่น|ไฮซีซัน|high season|โรงแรม|รายได้|เป้า|ททท\.|arrival|booking|บุ๊กกิ้ง|ยอดจอง|ลงทุน|[\d,.]+\s?(พัน|หมื่น|แสน)?ล้าน/i;

export function tourismHeadlineIsRelevant(title) {
  if (!title) return false;
  if (TOURISM_NOISE_RE.test(title)) return false;
  if (TOURISM_STRONG_RE.test(title)) return true;
  if (TOURISM_SOFT_RE.test(title)) return false;
  if (OTHER_PLACE_RE.test(title) && !ANDAMAN_RE.test(title)) return false;
  return TOURISM_SIGNAL_RE.test(title);
}

// Map severity (high/medium/low) to the impact magnitude axis.
export function impactLevelFromSeverity(sev) {
  if (sev === 'high') return 'HIGH';
  if (sev === 'low') return 'LOW';
  return 'MEDIUM';
}
