import { commitImport, validateImport } from './price-import.ts';
import { ocrCatalog, processCatalog } from './process-catalog.ts';
import type { JobHandlers } from './queue.ts';

export const handlers: JobHandlers = {
  'catalog.process': processCatalog,
  'catalog.ocr': ocrCatalog,
  'import.validate': validateImport,
  'import.commit': commitImport,
};
