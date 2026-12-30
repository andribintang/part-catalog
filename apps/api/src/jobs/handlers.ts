import { sendAnnouncement } from './announce.ts';
import { runBackup } from './backup.ts';
import { matchParts } from './match-parts.ts';
import { commitImport, validateImport } from './price-import.ts';
import { ocrCatalog, processCatalog } from './process-catalog.ts';
import type { JobHandlers } from './queue.ts';

export const handlers: JobHandlers = {
  'catalog.process': processCatalog,
  'catalog.ocr': ocrCatalog,
  'catalog.match': matchParts,
  'push.announce': sendAnnouncement,
  'backup.run': runBackup,
  'import.validate': validateImport,
  'import.commit': commitImport,
};
