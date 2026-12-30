import { accessControl } from './001-access-control.ts';
import { catalog } from './002-catalog.ts';
import { partsAndPrices } from './003-parts-and-prices.ts';
import { system } from './004-system.ts';
import { priceComparison } from './005-price-comparison.ts';
import { partsFromPage } from './006-parts-from-page.ts';
import { discontinuedAndSynonyms } from './007-discontinued-and-synonyms.ts';
import { pageSpots } from './008-page-spots.ts';
import { rereadSpots } from './009-reread-spots.ts';
import { cleanPartNames } from './010-clean-part-names.ts';
import { catalogPhoto } from './011-catalog-photo.ts';

export interface Migration {
  name: string;
  up: string[];
}

/** Jangan mengubah migrasi yang sudah dirilis; tambahkan migrasi baru di akhir. */
export const migrations: Migration[] = [accessControl, catalog, partsAndPrices, system, priceComparison, partsFromPage, discontinuedAndSynonyms, pageSpots, rereadSpots, cleanPartNames, catalogPhoto];
