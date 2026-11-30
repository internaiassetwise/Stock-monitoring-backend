// =============================================================================
// One-off: hide the off-topic TITLE tourism rows the broad RSS queries let in.
//
// "นักท่องเที่ยว ภูเก็ต" / "เที่ยวบิน ภูเก็ต รัสเซีย" / "วีซ่า นักท่องเที่ยว ไทย"
// accepted every hit until tourismHeadlineIsRelevant() was put on them, so the
// TITLE tourism tab holds drownings, festivals, police operations and other
// provinces' news. This applies the same test to the rows already stored.
//
// Scope: stock TITLE, category TOURISM, pipeline title-macro (the RSS queries;
// Gemini's title-drivers rows were already chosen for relevance), not already
// hidden, and never a row the user marked on the chart.
// Hidden, not deleted: the feed skips hidden rows, the row can be restored,
// and its title_hash keeps the same headline from being fetched again.
//
// Run:
//   node scripts/hide-offtopic-tourism.mjs            # dry run: every row listed
//   node scripts/hide-offtopic-tourism.mjs --apply    # backup ids → hide (one transaction)
// Undo: UPDATE news_feed SET hidden = FALSE, hidden_at = NULL WHERE id = ANY(<ids in backup>)
// =============================================================================

import dotenv from 'dotenv';
import { writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = dirname(fileURLToPath(import.meta.url));
dotenv.config({ path: join(__dirname, '..', 'backend', '.env'), quiet: true });
const { default: db } = await import('../backend/db.js');
const { tourismHeadlineIsRelevant } = await import('../backend/lib/news-taxonomy.mjs');

const APPLY = process.argv.includes('--apply');
const pool = db.openDb();
try {
  const { rows } = await pool.query(
    `SELECT id, date, title FROM news_feed
      WHERE stock = 'TITLE' AND category = 'TOURISM' AND pipeline = 'title-macro'
        AND hidden = FALSE AND chart_marked = FALSE
      ORDER BY date DESC, id`);
  const off = rows.filter(r => !tourismHeadlineIsRelevant(r.title));
  console.log(`${rows.length} TITLE tourism RSS rows; keep ${rows.length - off.length}, hide ${off.length}`);
  for (const r of off) console.log(`   ${r.date} ${r.title.slice(0, 90)}`);

  if (!APPLY) { console.log('\ndry run — pass --apply to hide'); process.exit(0); }
  if (!off.length) { console.log('\nnothing to hide'); process.exit(0); }

  const stamp = new Date().toISOString().replace(/[:.]/g, '-').slice(0, 19);
  const backup = join(__dirname, `backup-hidden-tourism-${stamp}.json`);
  writeFileSync(backup, JSON.stringify(off, null, 2));
  console.log(`\nbackup of ${off.length} rows → ${backup}`);

  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const res = await client.query(
      `UPDATE news_feed SET hidden = TRUE, hidden_at = now()
        WHERE id = ANY($1::int[]) AND stock = 'TITLE' AND category = 'TOURISM'
          AND pipeline = 'title-macro' AND hidden = FALSE AND chart_marked = FALSE`,
      [off.map(r => r.id)]);
    await client.query('COMMIT');
    console.log(`hidden ${res.rowCount}`);
  } catch (e) {
    await client.query('ROLLBACK').catch(() => {});
    throw e;
  } finally {
    client.release();
  }
} catch (e) {
  console.error('FAILED:', e.message);
  process.exitCode = 1;
} finally {
  await db.closeDb();
}
