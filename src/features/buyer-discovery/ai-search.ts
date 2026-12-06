import type { StorefrontSort } from '@/core/api/commerce-api';
import type { SearchIntent } from '@/core/api/ai-api';
import type { DiscoveryFilters } from './discovery-filters';

/** What reading a sentence changes on the explore list. */
export type IntentApplication = {
  /** The keywords that replace the sentence in the search box. */
  text: string;
  /** Only the filters the sentence spoke about; the buyer's other filters stay as they were. */
  filters: Partial<DiscoveryFilters>;
  sort: StorefrontSort | null;
  /** Parts of the sentence this list cannot apply, in the buyer's words. */
  notes: string[];
};

/**
 * Turns the reading of a sentence (AIP-03) into the explore list's own filters. The list is of
 * stalls, so price and star filters cannot apply: they become notes rather than being dropped, so
 * the buyer is never told a filter is on when it is not. "Near me" needs a position.
 */
export function applyIntent(intent: SearchIntent, hasPosition: boolean): IntentApplication {
  const filters: Partial<DiscoveryFilters> = {};
  const notes: string[] = [];
  let sort: StorefrontSort | null = null;

  if (intent.categoryId !== null) filters.categoryId = intent.categoryId;
  if (intent.openNow === true) filters.openNow = true;
  if (intent.minPrice !== null || intent.maxPrice !== null) {
    notes.push('Danh sách quán chưa lọc theo giá; mở quán để xem giá từng món.');
  }
  if (intent.minRating !== null) {
    notes.push('Chưa lọc được theo số sao; quán được khen nhiều được xếp lên trước.');
    sort = 'rating';
  }
  if (intent.nearMe) {
    if (hasPosition) filters.radiusMeters = intent.radiusMeters ?? 2000;
    else notes.push('Bật vị trí của bạn để lọc theo khoảng cách.');
  }

  if (intent.sort === 'rating') sort = 'rating';
  else if (intent.sort === 'name') sort = 'name';
  else if (intent.sort === 'distance') sort = hasPosition ? 'distance' : sort;
  else if (intent.sort === 'price_asc' || intent.sort === 'price_desc') notes.push('Danh sách quán không xếp theo giá.');

  return { text: intent.query ?? '', filters, sort, notes };
}

/** A sentence is worth sending to the model when it has more than one word or a number in it. */
export const looksLikeASentence = (text: string): boolean => {
  const trimmed = text.trim();
  return trimmed.length >= 6 && (/\s/.test(trimmed) || /\d/.test(trimmed));
};

/** "2 km", "500 m": a radius as the chip says it. */
export const radiusLabel = (meters: number) => (meters >= 1000 ? `${Number((meters / 1000).toFixed(1))} km` : `${meters} m`);
