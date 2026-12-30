import { sequelize } from '../database/connection.ts';
import { execute, select } from '../services/db.ts';
import { findPartNumbers } from '../services/find-part-numbers.ts';

/** Mencatat halaman katalog yang memuat tiap Part Number terdaftar. Tanpa versionId, semua katalog diperiksa ulang. */
export async function matchParts({ versionId }: { versionId: number | null }) {
  const parts = await select<{ id: number; norm: string }>('SELECT id, part_number_norm AS norm FROM spare_parts');
  const known = new Map(parts.map((p) => [p.norm, p.id]));
  const versions = versionId ? [{ id: versionId }] : await select<{ id: number }>('SELECT DISTINCT version_id AS id FROM catalog_pages');
  for (const { id } of versions) {
    const pages = await select<{ id: number; text: string }>(
      `SELECT g.id, g.text_content AS text FROM catalog_pages g JOIN catalog_versions v ON v.id = g.version_id
       WHERE g.version_id = :id AND g.text_content IS NOT NULL AND g.page_number >= v.parts_from_page`,
      { id },
    );
    const refs = pages.flatMap((page) => [...findPartNumbers(page.text, known)].map((partId) => [page.id, partId]));
    await sequelize.transaction(async (transaction) => {
      await execute('DELETE r FROM catalog_part_refs r JOIN catalog_pages g ON g.id = r.page_id WHERE g.version_id = :id', { id }, transaction);
      for (let start = 0; start < refs.length; start += 1000) {
        // IGNORE: part atau halaman bisa saja dihapus admin selagi pencocokan berjalan.
        await execute('INSERT IGNORE INTO catalog_part_refs (page_id, spare_part_id) VALUES :rows', { rows: refs.slice(start, start + 1000) }, transaction);
      }
    });
  }
}
