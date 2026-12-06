import { apiPost } from './client';

/**
 * AI suggestions (AIP-01..03). Every answer is a suggestion for a person to accept or ignore:
 * nothing here saves, orders or decides. `available: false` is a normal answer (the feature is off,
 * the model is down or there is too little to go on), never an error to show as a failure.
 */

export type DishDescriptionSuggestion = {
  available: boolean;
  description: string | null;
  message: string;
  aiLogId: number | null;
};

export type ReferencePrice = { dishCount: number; lowest: number; median: number; highest: number };

export type DishRecognition = {
  available: boolean;
  recognized: boolean;
  dishName: string | null;
  categoryId: number | null;
  categoryName: string | null;
  /** 0-100. */
  confidence: number | null;
  referencePrice: ReferencePrice | null;
  message: string;
  aiLogId: number | null;
};

export type AiSearchSort = 'name' | 'price_asc' | 'price_desc' | 'rating' | 'distance';

export type SearchIntent = {
  available: boolean;
  /** "AI" when the model read the sentence, "RULES" when the built-in keyword rules did. */
  source: 'AI' | 'RULES';
  query: string | null;
  categoryId: number | null;
  categoryName: string | null;
  minPrice: number | null;
  maxPrice: number | null;
  openNow: boolean | null;
  minRating: number | null;
  nearMe: boolean;
  radiusMeters: number | null;
  sort: AiSearchSort | null;
  explanation: string;
};

export const aiApi = {
  /** AIP-01: a draft description from the dish name (and optionally the vendor's own uploaded photo). */
  dishDescription: (name: string, imageUrl?: string | null) =>
    apiPost<DishDescriptionSuggestion>('/ai/dish-description', { name, imageUrl: imageUrl ?? null }),
  /** AIP-01: the vendor used the suggested text, so its log row is marked accepted (BR-41). */
  acceptDishDescription: (aiLogId: number) => apiPost<void>(`/ai/dish-description/${aiLogId}/accept`),
  /** AIP-02: dish name, platform category and a reference price from the vendor's own dish photo. */
  dishRecognition: (imageUrl: string) => apiPost<DishRecognition>('/ai/dish-recognition', { imageUrl }),
  /** AIP-03: a sentence turned into the marketplace's own filters. Open to guests. */
  searchIntent: (text: string) => apiPost<SearchIntent>('/ai/search-intent', { text }),
};
