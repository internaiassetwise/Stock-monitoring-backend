// =============================================================================
// One-off: hold every stored news row to settleCategory()'s hard rules.
//
// Until this commit Gemini's per-story category was stored as-is, and a few
// RSS rows were filed by stale keyword rules (TITLE's own 9-month results as
// MACRO, gold prices as TITLE FX). settleCategory() only overrides the cases a
// rule can decide — the stock named, disasters, market/trade stories filed as
// POLITICS, COMPANY that names no company, FX that is not about a currency —
// so every change this script makes is one of those.
//
// Run:
//   node scripts/recheck-news-categories.mjs            # dry run: every change listed
//   node scripts/recheck-news-categories.mjs --apply    # backup → UPDATE (one transaction)
// Undo: the backup file has { id, from } for every changed row; set
//       category = from for those ids.
// =============================================================================

import dotenv from 'dotenv';
import { writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = dirname(fileURLToPath(import.meta.url));
dotenv.config({ path: join(__dirname, '..', 'backend', '.env'), quiet: true });
const { default: db } = await import('../backend/db.js');
const { settleCategory } = await import('../backend/lib/news-taxonomy.mjs');

const APPLY = process.argv.includes('--apply');
const pool = db.openDb();
try {
  const { rows } = await pool.query(
    `SELECT id, stock, date, category, pipeline, title, summary, source_url FROM news_feed
      WHERE pipeline <> 'manual'            -- a category the user picked is theirs
      ORDER BY stock, date DESC, id`);
  const changes = [];
  for (const r of rows) {
    const to = settleCategory(r.stock, r.category, r.title, r.summary || '', r.source_url || '');
    if (to !== r.category) changes.push({ ...r, to });
  }
  console.log(`${rows.length} rows checked, ${changes.length} to change`);
  const groups = {};
  for (const c of changes) (groups[`${c.stock} ${c.category} → ${c.to}`] ||= []).push(c);
  for (const [k, v] of Object.entries(groups).sort((a, b) => b[1].length - a[1].length)) {
    console.log(`\n${k} (${v.length})`);
    for (const c of v) console.log(`   ${c.date} ${c.pipeline.padEnd(14)} ${c.title.slice(0, 90)}`);
  }

  if (!APPLY) { console.log('\ndry run — pass --apply to write'); process.exit(0); }
  if (!changes.length) { console.log('\nnothing to change'); process.exit(0); }

  const stamp = new Date().toISOString().replace(/[:.]/g, '-').slice(0, 19);
  const backup = join(__dirname, `backup-news-categories-${stamp}.json`);
  writeFileSync(backup, JSON.stringify(changes.map(c => ({ id: c.id, stock: c.stock, from: c.category, to: c.to, title: c.title })), null, 2));
  console.log(`\nbackup of ${changes.length} rows → ${backup}`);

  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    // Only rows still holding the category we read — a row edited meanwhile is left alone.
    const res = await client.query(
      `UPDATE news_feed n SET category = v.to_cat
         FROM unnest($1::int[], $2::text[], $3::text[]) AS v(id, from_cat, to_cat)
        WHERE n.id = v.id AND n.category = v.from_cat`,
      [changes.map(c => c.id), changes.map(c => c.category), changes.map(c => c.to)]);
    await client.query('COMMIT');
    console.log(`updated ${res.rowCount}`);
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
