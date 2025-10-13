import Fuse from 'fuse.js';

/**
 * Structural normalization - clean string hygiene
 */
export function cleanLabel(s: string): string {
  return s
    .trim()
    .replace(/\s+/g, ' ')              // collapse whitespace
    .replace(/[.,;:!?]+$/, '')         // strip trailing punctuation
    .replace(/[-_]/g, ' ')             // normalize separators
    .toLowerCase();
}

/**
 * Convert to consistent Title Case
 */
export function toTitleCase(s: string): string {
  return s
    .split(' ')
    .map(word => word.charAt(0).toUpperCase() + word.slice(1).toLowerCase())
    .join(' ');
}

/**
 * Semantic normalization - find similar existing values
 * Returns the original existing value if a match is found
 */
export function findSimilarValue(
  newValue: string,
  existingValues: string[],
  options: {
    threshold?: number;      // 0-1, lower = stricter
    minMatchLength?: number;
    logMatches?: boolean;
  } = {}
): string | null {
  if (!newValue || existingValues.length === 0) return null;

  const {
    threshold = 0.35,        // Balanced: catches typos, not too loose
    minMatchLength = 3,
    logMatches = false
  } = options;

  const cleaned = cleanLabel(newValue);
  const cleanedExisting = existingValues.map(cleanLabel);

  const fuse = new Fuse(cleanedExisting, {
    includeScore: true,
    threshold,
    distance: 50,
    minMatchCharLength: minMatchLength,
    ignoreLocation: true
  });

  const results = fuse.search(cleaned);

  if (results.length > 0 && results[0].score! < threshold) {
    const matched = existingValues[results[0].refIndex];
    
    if (logMatches) {
      console.info(
        `🔗 Normalized "${newValue}" → "${matched}" (score: ${results[0].score?.toFixed(3)})`
      );
    }
    
    return matched;
  }

  return null;
}

/**
 * Normalize a new value against existing values
 * Returns either the matched existing value or a cleaned new value
 */
export function normalizeValue(
  newValue: string,
  existingValues: string[],
  options?: Parameters<typeof findSimilarValue>[2]
): string {
  const similar = findSimilarValue(newValue, existingValues, options);
  if (similar) return similar;
  
  // New value - apply consistent formatting
  return toTitleCase(cleanLabel(newValue));
}

/**
 * Normalize an array of values
 */
export function normalizeArray(
  newValues: string[],
  existingValues: string[],
  options?: Parameters<typeof findSimilarValue>[2]
): string[] {
  const normalized = newValues
    .map(v => normalizeValue(v, existingValues, options))
    .filter(Boolean);
  
  // De-duplicate
  return [...new Set(normalized)];
}