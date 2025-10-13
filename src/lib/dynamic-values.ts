import { PrismaClient } from '@prisma/client';

// Use the global prisma instance or create one
declare global {
  var __prisma: PrismaClient | undefined;
}

if (!globalThis.__prisma) {
  globalThis.__prisma = new PrismaClient();
}

const prisma = globalThis.__prisma;

export interface ExistingCustomValues {
  materials: string[];
  topics: string[];
  segments: string[];
}

/**
 * Extract unique custom values from database
 * Returns top-N most frequent values to prevent prompt bloat
 */
export async function getExistingCustomValues(
  options: {
    topN?: number;           // Limit to most frequent values
    minOccurrences?: number; // Filter out rare values
  } = {}
): Promise<ExistingCustomValues> {
  const { topN = 30, minOccurrences = 2 } = options;

  const documents = await prisma.document.findMany({
    select: {
      materialTypeCustom: true,
      topicsCustom: true,
      relevantSegmentsCustom: true
    }
  });

  // Helper to count occurrences and get top-N
  function getTopValues(values: string[]): string[] {
    const counts = new Map<string, number>();
    
    values.forEach(val => {
      if (val) counts.set(val, (counts.get(val) || 0) + 1);
    });

    return Array.from(counts.entries())
      .filter(([_, count]) => count >= minOccurrences)
      .sort((a, b) => b[1] - a[1])  // Sort by frequency
      .slice(0, topN)
      .map(([value]) => value)
      .sort();  // Alphabetical for consistency
  }

  // Parse JSON strings for array fields
  function parseJsonArray(jsonString: string | null): string[] {
    if (!jsonString) return [];
    try {
      const parsed = JSON.parse(jsonString);
      return Array.isArray(parsed) ? parsed : [];
    } catch {
      return [];
    }
  }

  return {
    materials: getTopValues(
      documents
        .map(d => d.materialTypeCustom)
        .filter(Boolean) as string[]
    ),
    
    topics: getTopValues(
      documents
        .flatMap(d => parseJsonArray(d.topicsCustom))
    ),
    
    segments: getTopValues(
      documents
        .flatMap(d => parseJsonArray(d.relevantSegmentsCustom))
    )
  };
}

/**
 * Get statistics about custom values
 */
export async function getCustomValueStats() {
  const values = await getExistingCustomValues({ topN: 1000 });
  
  return {
    totalMaterials: values.materials.length,
    totalTopics: values.topics.length,
    totalSegments: values.segments.length,
    mostCommonMaterial: values.materials[0] || null,
    mostCommonTopic: values.topics[0] || null
  };
}