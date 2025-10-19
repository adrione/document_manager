import { NextResponse } from 'next/server';
import { auth } from '@/lib/auth';
import { hybridSearch } from '@/lib/qdrant/manager';
import { SearchOptions, SearchResult as QdrantSearchResult } from '@/lib/qdrant/types';
import { logSearchQuery, logSystemEvent } from '@/lib/qdrant/logger';
import { z } from 'zod';

// Request validation schema
const SearchRequestSchema = z.object({
  query: z.string()
    .min(1, 'Query cannot be empty')
    .max(500, 'Query too long (max 500 characters)'),
  limit: z.number()
    .int('Limit must be an integer')
    .min(1, 'Limit must be at least 1')
    .max(100, 'Limit cannot exceed 100')
    .optional()
    .default(10),
  threshold: z.number()
    .min(0.0, 'Threshold must be at least 0.0')
    .max(1.0, 'Threshold cannot exceed 1.0')
    .optional()
    .default(0.0),
  filters: z.object({
    documentTypes: z.array(z.enum(['study', 'overview', 'guideline', 'news', 'other']))
      .optional(),
    materialTypes: z.array(z.string().min(1))
      .min(1, 'Material types array cannot be empty when provided')
      .optional(),
    topics: z.array(z.string().min(1))
      .min(1, 'Topics array cannot be empty when provided')
      .optional(),
    year: z.number()
      .int('Year must be an integer')
      .min(1900, 'Year must be after 1900')
      .max(2100, 'Year must be before 2100')
      .optional(),
    yearRange: z.tuple([
      z.number().int().min(1900),
      z.number().int().max(2100)
    ])
      .refine(([min, max]) => min <= max, {
        message: 'Year range minimum must be less than or equal to maximum'
      })
      .optional(),
    isCoreReference: z.boolean().optional()
  }).optional()
});

// Response interfaces
interface SearchResult {
  id: string;
  score: number;
  content: string;
  documentMetadata: {
    id: string;
    title: string;
    filename: string;
    documentType: string;
    year?: number;
    materialTypes: string[];
    topics: string[];
    isCoreReference: boolean;
  };
  chunkMetadata: {
    section_title: string;
    chunk_index: number;
    total_chunks: number;
    token_count: number;
    char_count: number;
  };
}

interface SearchResponse {
  success: boolean;
  query: string;
  results: SearchResult[];
  totalFound: number;
  searchTime: number;
  searchType: 'hybrid' | 'dense_only' | 'sparse_only';
  filters?: Record<string, unknown>;
  error?: string;
}

/**
 * Convert Qdrant search results to API response format
 */
function formatQdrantResults(qdrantResults: QdrantSearchResult[]): SearchResult[] {
  return qdrantResults.map(result => ({
    id: result.id,
    score: result.score,
    content: result.content,
    documentMetadata: {
      id: result.document_metadata.id,
      title: result.document_metadata.title,
      filename: result.document_metadata.filename,
      documentType: result.document_metadata.documentType,
      year: result.document_metadata.year ?? undefined,
      materialTypes: result.document_metadata.materialTypes || [],
      topics: result.document_metadata.topics || [],
      isCoreReference: result.document_metadata.isCoreReference || false,
    },
    chunkMetadata: {
      section_title: result.chunk_metadata.section_title || '',
      chunk_index: result.chunk_metadata.chunk_index,
      total_chunks: result.chunk_metadata.total_chunks,
      token_count: result.chunk_metadata.token_count,
      char_count: result.chunk_metadata.char_count,
    }
  }));
}

/**
 * Convert API filters to Qdrant search filters
 */
function buildQdrantFilters(apiFilters: Record<string, unknown> | undefined) {
  if (!apiFilters) return undefined;

  const qdrantFilters: Record<string, unknown> = {};

  if (Array.isArray(apiFilters.documentTypes) && apiFilters.documentTypes.length > 0) {
    qdrantFilters.documentTypes = apiFilters.documentTypes;
  }

  if (Array.isArray(apiFilters.materialTypes) && apiFilters.materialTypes.length > 0) {
    qdrantFilters.materialTypes = apiFilters.materialTypes;
  }

  if (Array.isArray(apiFilters.topics) && apiFilters.topics.length > 0) {
    qdrantFilters.topics = apiFilters.topics;
  }

  if (apiFilters.year !== undefined) {
    qdrantFilters.yearRange = {
      min: apiFilters.year,
      max: apiFilters.year
    };
  }

  if (Array.isArray(apiFilters.yearRange) && apiFilters.yearRange.length === 2) {
    qdrantFilters.yearRange = {
      min: apiFilters.yearRange[0],
      max: apiFilters.yearRange[1]
    };
  }

  if (apiFilters.isCoreReference !== undefined) {
    qdrantFilters.isCoreReference = apiFilters.isCoreReference;
  }

  return Object.keys(qdrantFilters).length > 0 ? qdrantFilters : undefined;
}

// Note: performSearchWithFallback was removed as it's unused in current implementation

export async function POST(request: Request) {
  const startTime = Date.now();
  let searchQuery = '';

  try {
    // Authentication check
    const session = await auth();
    if (!session || !session.user) {
      return NextResponse.json(
        { 
          success: false, 
          error: 'Authentication required',
          query: '',
          results: [],
          totalFound: 0,
          searchTime: Date.now() - startTime,
          searchType: 'hybrid' as const
        },
        { status: 401 }
      );
    }

    // Parse and validate request body
    let requestData;
    try {
      const body = await request.json();
      requestData = SearchRequestSchema.parse(body);
      searchQuery = requestData.query;
    } catch (error) {
      const validationError = error instanceof z.ZodError 
        ? error.errors.map(e => `${e.path.join('.')}: ${e.message}`).join('; ')
        : 'Invalid request format';

      await logSystemEvent('search_validation_error', {
        error: validationError,
        userId: session.user.id
      });

      return NextResponse.json(
        {
          success: false,
          error: `Validation error: ${validationError}`,
          query: searchQuery,
          results: [],
          totalFound: 0,
          searchTime: Date.now() - startTime,
          searchType: 'hybrid' as const
        },
        { status: 400 }
      );
    }

    await logSystemEvent('search_request_started', {
      query: requestData.query.substring(0, 100),
      userId: session.user.id,
      filters: requestData.filters,
      limit: requestData.limit
    });

    // Check Qdrant health - we'll just skip this for now since we're using hybridSearch directly
    // const qdrantManager = getQdrantManager();
    // const isHealthy = await qdrantManager.healthCheck();
    const isHealthy = true;

    if (!isHealthy) {
      await logSystemEvent('search_qdrant_unavailable', {
        query: requestData.query.substring(0, 100),
        userId: session.user.id
      });

      return NextResponse.json(
        {
          success: false,
          error: 'Vector database is currently unavailable. Please try again later.',
          query: requestData.query,
          results: [],
          totalFound: 0,
          searchTime: Date.now() - startTime,
          searchType: 'hybrid' as const
        },
        { status: 503 }
      );
    }

    // Build search options
    const searchOptions: SearchOptions = {
      limit: requestData.limit,
      threshold: requestData.threshold,
      filters: buildQdrantFilters(requestData.filters),
      includeVectorScores: true,
      includeHighlights: false
    };

    // Perform search using new implementation
    let searchResults;
    const searchType = 'hybrid';
    
    try {
      searchResults = await hybridSearch(requestData.query, searchOptions);
    } catch (error) {
      const errorMessage = error instanceof Error ? error.message : 'Search failed';
      
      await logSystemEvent('search_all_methods_failed', {
        query: requestData.query.substring(0, 100),
        error: errorMessage,
        userId: session.user.id
      });

      return NextResponse.json(
        {
          success: false,
          error: `Search failed: ${errorMessage}`,
          query: requestData.query,
          results: [],
          totalFound: 0,
          searchTime: Date.now() - startTime,
          searchType: 'hybrid' as const
        },
        { status: 500 }
      );
    }

    // Convert QdrantSearchResult[] to local SearchResult[] format
    const formattedResults = formatQdrantResults(searchResults);
    
    // Apply threshold filtering if results don't have it applied
    const filteredResults = formattedResults.filter(result => 
      result.score >= requestData.threshold
    );

    const searchTime = Date.now() - startTime;

    // Log successful search
    await logSearchQuery(requestData.query, filteredResults.length, searchTime);

    await logSystemEvent('search_completed_successfully', {
      query: requestData.query.substring(0, 100),
      resultCount: filteredResults.length,
      searchTime,
      searchType,
      userId: session.user.id,
      hasFilters: !!requestData.filters
    });

    // Build response
    const response: SearchResponse = {
      success: true,
      query: requestData.query,
      results: filteredResults,
      totalFound: filteredResults.length,
      searchTime,
      searchType: searchType as 'hybrid' | 'dense_only' | 'sparse_only',
      filters: requestData.filters
    };

    // Set cache headers for appropriate responses
    const headers = new Headers({
      'Content-Type': 'application/json',
    });

    // Cache successful searches for 5 minutes if no user-specific filters
    if (filteredResults.length > 0 && !requestData.filters) {
      headers.set('Cache-Control', 'public, max-age=300');
    }

    return NextResponse.json(response, { headers });

  } catch (error) {
    const errorMessage = error instanceof Error ? error.message : 'Unknown error';
    const searchTime = Date.now() - startTime;

    await logSystemEvent('search_critical_error', {
      query: searchQuery.substring(0, 100),
      error: errorMessage,
      searchTime
    });

    console.error('[Search API] Critical error:', errorMessage);

    return NextResponse.json(
      {
        success: false,
        error: 'An unexpected error occurred during search',
        query: searchQuery,
        results: [],
        totalFound: 0,
        searchTime,
        searchType: 'hybrid' as const
      },
      { status: 500 }
    );
  }
}

// Handle unsupported methods
export async function GET() {
  return NextResponse.json(
    { error: 'Method not allowed. Use POST to search.' },
    { status: 405 }
  );
}

export async function PUT() {
  return NextResponse.json(
    { error: 'Method not allowed. Use POST to search.' },
    { status: 405 }
  );
}

export async function DELETE() {
  return NextResponse.json(
    { error: 'Method not allowed. Use POST to search.' },
    { status: 405 }
  );
}