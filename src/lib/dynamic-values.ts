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
      .filter(([, count]) => count >= minOccurrences)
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

/**
 * Efficient function to get existing materials from metadata_custom table
 * Now handles both enum materials (from materialTypes) and custom materials (from materialTypesCustom)
 */
export async function getExistingMaterials(options: { topN: number }): Promise<string[]> {
  const { topN } = options;
  
  const results = await prisma.metadataCustom.findMany({
    where: { customType: 'material' },
    orderBy: [
      { count: 'desc' },  // Most frequent first
      { value: 'asc' }    // Alphabetical for ties
    ],
    take: topN,
    select: { value: true }
  });
  
  return results.map(r => r.value);
}

/**
 * Efficient function to get existing topics from metadata_custom table
 */
export async function getExistingTopics(options: { topN: number }): Promise<string[]> {
  const { topN } = options;
  
  const results = await prisma.metadataCustom.findMany({
    where: { customType: 'topic' },
    orderBy: [
      { count: 'desc' },  // Most frequent first
      { value: 'asc' }    // Alphabetical for ties
    ],
    take: topN,
    select: { value: true }
  });
  
  return results.map(r => r.value);
}

/**
 * Efficient function to get existing segments from metadata_custom table  
 */
export async function getExistingSegments(options: { topN: number }): Promise<string[]> {
  const { topN } = options;
  
  const results = await prisma.metadataCustom.findMany({
    where: { customType: 'segment' },
    orderBy: [
      { count: 'desc' },  // Most frequent first
      { value: 'asc' }    // Alphabetical for ties
    ],
    take: topN,
    select: { value: true }
  });
  
  return results.map(r => r.value);
}

/**
 * Helper function to update or insert custom metadata values
 */
export async function upsertCustomMetadata(customType: 'material' | 'topic' | 'segment', value: string): Promise<void> {
  await prisma.metadataCustom.upsert({
    where: { customType_value: { customType, value } },
    update: { count: { increment: 1 }, updatedAt: new Date() },
    create: { customType, value, count: 1 }
  });
}

/**
 * Process material arrays and update metadata_custom table
 * Handles both enum materials (materialTypes) and custom materials (materialTypesCustom)
 */
export async function processMetadataMaterials(
  materialTypes?: string[], 
  materialTypesCustom?: string[]
): Promise<void> {
  // Process enum materials (Creatine, HMB, Beta-Alanine)
  if (materialTypes && materialTypes.length > 0) {
    for (const material of materialTypes) {
      await upsertCustomMetadata('material', material);
    }
  }
  
  // Process custom materials (Whey Protein, Collagen, etc.)
  if (materialTypesCustom && materialTypesCustom.length > 0) {
    for (const material of materialTypesCustom) {
      await upsertCustomMetadata('material', material);
    }
  }
}

/**
 * Get total counts for each custom type (for console logging)
 */
export async function getCustomTypeCounts(): Promise<{ materials: number; topics: number; segments: number }> {
  const [materials, topics, segments] = await Promise.all([
    prisma.metadataCustom.count({ where: { customType: 'material' } }),
    prisma.metadataCustom.count({ where: { customType: 'topic' } }),
    prisma.metadataCustom.count({ where: { customType: 'segment' } })
  ]);
  
  return { materials, topics, segments };
}