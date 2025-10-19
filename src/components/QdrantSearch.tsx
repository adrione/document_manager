'use client';

import React, { useState, useEffect, useCallback, useMemo } from 'react';
import { Search, Filter, X, ChevronDown, ChevronUp, Clock, FileText, ExternalLink, Download, RefreshCw, AlertCircle } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { cn } from '@/lib/utils';
import { DocumentType } from '@/lib/schemas';

// Types based on the API structure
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
  filters?: SearchFilters;
  error?: string;
}

interface SearchFilters {
  documentTypes?: DocumentType[];
  materialTypes?: string[];
  topics?: string[];
  year?: number;
  yearRange?: [number, number];
  isCoreReference?: boolean;
}

interface QdrantSearchProps {
  initialQuery?: string;
  maxResults?: number;
  showFilters?: boolean;
  onResultClick?: (result: SearchResult) => void;
  className?: string;
}

interface SearchState {
  query: string;
  filters: SearchFilters;
  isLoading: boolean;
  results: SearchResult[];
  searchResponse: SearchResponse | null;
  error: string | null;
  showFilters: boolean;
}

const documentTypeOptions: { value: DocumentType; label: string }[] = [
  { value: 'study', label: 'Study' },
  { value: 'overview', label: 'Overview' },
  { value: 'guideline', label: 'Guideline' },
  { value: 'news', label: 'News' },
  { value: 'other', label: 'Other' },
];

const sortOptions = [
  { value: 'relevance', label: 'Relevance' },
  { value: 'year_desc', label: 'Year (newest first)' },
  { value: 'year_asc', label: 'Year (oldest first)' },
  { value: 'title', label: 'Title' },
];

export function QdrantSearch({
  initialQuery = '',
  maxResults = 10,
  showFilters = true,
  onResultClick,
  className,
}: QdrantSearchProps) {
  const [state, setState] = useState<SearchState>({
    query: initialQuery,
    filters: {},
    isLoading: false,
    results: [],
    searchResponse: null,
    error: null,
    showFilters: showFilters,
  });

  const [sortBy, setSortBy] = useState('relevance');
  const [searchHistory, setSearchHistory] = useState<string[]>([]);
  const [availableFilters, setAvailableFilters] = useState<{
    materialTypes: string[];
    topics: string[];
  }>({ materialTypes: [], topics: [] });

  // Debounced search function
  const performSearch = async (query: string, filters: SearchFilters) => {
      if (!query.trim()) {
        setState(prev => ({ ...prev, results: [], searchResponse: null, error: null }));
        return;
      }

      setState(prev => ({ ...prev, isLoading: true, error: null }));

      try {
        const requestBody = {
          query: query.trim(),
          limit: maxResults,
          threshold: 0.0,
          filters: Object.keys(filters).length > 0 ? filters : undefined,
        };

        const response = await fetch('/api/qdrant/search', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(requestBody),
        });

        const data: SearchResponse = await response.json();

        if (!response.ok || !data.success) {
          throw new Error(data.error || 'Search failed');
        }

        setState(prev => ({
          ...prev,
          results: data.results,
          searchResponse: data,
          isLoading: false,
          error: null,
        }));

        // Update search history
        setSearchHistory(prev => {
          const newHistory = [query, ...prev.filter(q => q !== query)].slice(0, 5);
          return newHistory;
        });

        // Extract available filter options from results
        const materialTypes = new Set<string>();
        const topics = new Set<string>();
        
        data.results.forEach(result => {
          result.documentMetadata.materialTypes.forEach(mt => materialTypes.add(mt));
          result.documentMetadata.topics.forEach(topic => topics.add(topic));
        });

        setAvailableFilters({
          materialTypes: Array.from(materialTypes).sort(),
          topics: Array.from(topics).sort(),
        });

      } catch (error) {
        console.error('Search error:', error);
        setState(prev => ({
          ...prev,
          isLoading: false,
          error: error instanceof Error ? error.message : 'Search failed',
          results: [],
          searchResponse: null,
        }));
      }
    };

  const debouncedSearch = useCallback(
    debounce(performSearch as (...args: unknown[]) => unknown, 300) as typeof performSearch,
    [maxResults]
  );

  // Search effect
  useEffect(() => {
    debouncedSearch(state.query, state.filters);
  }, [state.query, state.filters, debouncedSearch]);

  // Sorted results
  const sortedResults = useMemo(() => {
    if (!state.results) return [];

    const sorted = [...state.results];
    
    switch (sortBy) {
      case 'year_desc':
        return sorted.sort((a, b) => (b.documentMetadata.year || 0) - (a.documentMetadata.year || 0));
      case 'year_asc':
        return sorted.sort((a, b) => (a.documentMetadata.year || 0) - (b.documentMetadata.year || 0));
      case 'title':
        return sorted.sort((a, b) => a.documentMetadata.title.localeCompare(b.documentMetadata.title));
      case 'relevance':
      default:
        return sorted.sort((a, b) => b.score - a.score);
    }
  }, [state.results, sortBy]);

  // Filter handlers
  const updateFilters = (newFilters: Partial<SearchFilters>) => {
    setState(prev => ({
      ...prev,
      filters: { ...prev.filters, ...newFilters },
    }));
  };

  const clearFilters = () => {
    setState(prev => ({ ...prev, filters: {} }));
  };

  const hasActiveFilters = Object.keys(state.filters).length > 0;

  // Highlight search terms in content
  const highlightText = (text: string, query: string) => {
    if (!query) return text;
    
    const terms = query.split(' ').filter(term => term.length > 1);
    let highlightedText = text;
    
    terms.forEach(term => {
      const regex = new RegExp(`(${term})`, 'gi');
      highlightedText = highlightedText.replace(
        regex,
        '<mark class="bg-yellow-200 dark:bg-yellow-800 px-1 rounded">$1</mark>'
      );
    });
    
    return highlightedText;
  };

  const exportResults = () => {
    if (!state.results.length) return;
    
    const exportData = {
      query: state.query,
      searchTime: state.searchResponse?.searchTime,
      totalFound: state.searchResponse?.totalFound,
      searchType: state.searchResponse?.searchType,
      results: state.results.map(result => ({
        title: result.documentMetadata.title,
        documentType: result.documentMetadata.documentType,
        year: result.documentMetadata.year,
        score: result.score,
        section: result.chunkMetadata.section_title,
        content: result.content,
        materialTypes: result.documentMetadata.materialTypes,
        topics: result.documentMetadata.topics,
      })),
    };

    const blob = new Blob([JSON.stringify(exportData, null, 2)], {
      type: 'application/json',
    });
    
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `search-results-${Date.now()}.json`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  };

  return (
    <div className={cn('max-w-4xl mx-auto space-y-6', className)}>
      {/* Search Bar */}
      <Card>
        <CardContent className="p-6">
          <div className="relative">
            <Search className="absolute left-3 top-1/2 transform -translate-y-1/2 text-muted-foreground h-4 w-4" />
            <Input
              type="text"
              placeholder="Search documents..."
              value={state.query}
              onChange={(e) => setState(prev => ({ ...prev, query: e.target.value }))}
              className="pl-10 pr-4 h-12 text-lg"
            />
            {state.query && (
              <Button
                variant="ghost"
                size="sm"
                onClick={() => setState(prev => ({ ...prev, query: '' }))}
                className="absolute right-2 top-1/2 transform -translate-y-1/2 h-8 w-8 p-0"
              >
                <X className="h-4 w-4" />
              </Button>
            )}
          </div>

          {/* Search History */}
          {searchHistory.length > 0 && !state.query && (
            <div className="mt-4">
              <p className="text-sm text-muted-foreground mb-2">Recent searches:</p>
              <div className="flex flex-wrap gap-2">
                {searchHistory.map((historyQuery, index) => (
                  <Button
                    key={index}
                    variant="outline"
                    size="sm"
                    onClick={() => setState(prev => ({ ...prev, query: historyQuery }))}
                    className="text-xs"
                  >
                    <Clock className="h-3 w-3 mr-1" />
                    {historyQuery}
                  </Button>
                ))}
              </div>
            </div>
          )}
        </CardContent>
      </Card>

      {/* Filters Panel */}
      <Card>
        <CardHeader className="pb-3">
          <Button
            variant="ghost"
            onClick={() => setState(prev => ({ ...prev, showFilters: !prev.showFilters }))}
            className="flex items-center justify-between w-full p-0 hover:bg-transparent"
          >
            <div className="flex items-center space-x-2">
              <Filter className="h-4 w-4" />
              <span className="font-medium">Filters</span>
              {hasActiveFilters && (
                <Badge variant="secondary" className="ml-2">
                  {Object.keys(state.filters).length}
                </Badge>
              )}
            </div>
            {state.showFilters ? (
              <ChevronUp className="h-4 w-4" />
            ) : (
              <ChevronDown className="h-4 w-4" />
            )}
          </Button>
        </CardHeader>

        {state.showFilters && (
          <CardContent className="space-y-4">
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
              {/* Document Types */}
              <div>
                <label className="text-sm font-medium mb-2 block">Document Types</label>
                <div className="space-y-2">
                  {documentTypeOptions.map(option => (
                    <label key={option.value} className="flex items-center space-x-2 text-sm">
                      <input
                        type="checkbox"
                        checked={state.filters.documentTypes?.includes(option.value) || false}
                        onChange={(e) => {
                          const current = state.filters.documentTypes || [];
                          const updated = e.target.checked
                            ? [...current, option.value]
                            : current.filter(type => type !== option.value);
                          updateFilters({
                            documentTypes: updated.length > 0 ? updated : undefined
                          });
                        }}
                        className="rounded border-gray-300"
                      />
                      <span>{option.label}</span>
                    </label>
                  ))}
                </div>
              </div>

              {/* Material Types */}
              {availableFilters.materialTypes.length > 0 && (
                <div>
                  <label className="text-sm font-medium mb-2 block">Material Types</label>
                  <div className="space-y-2 max-h-32 overflow-y-auto">
                    {availableFilters.materialTypes.map(materialType => (
                      <label key={materialType} className="flex items-center space-x-2 text-sm">
                        <input
                          type="checkbox"
                          checked={state.filters.materialTypes?.includes(materialType) || false}
                          onChange={(e) => {
                            const current = state.filters.materialTypes || [];
                            const updated = e.target.checked
                              ? [...current, materialType]
                              : current.filter(type => type !== materialType);
                            updateFilters({
                              materialTypes: updated.length > 0 ? updated : undefined
                            });
                          }}
                          className="rounded border-gray-300"
                        />
                        <span>{materialType}</span>
                      </label>
                    ))}
                  </div>
                </div>
              )}

              {/* Topics */}
              {availableFilters.topics.length > 0 && (
                <div>
                  <label className="text-sm font-medium mb-2 block">Topics</label>
                  <div className="space-y-2 max-h-32 overflow-y-auto">
                    {availableFilters.topics.map(topic => (
                      <label key={topic} className="flex items-center space-x-2 text-sm">
                        <input
                          type="checkbox"
                          checked={state.filters.topics?.includes(topic) || false}
                          onChange={(e) => {
                            const current = state.filters.topics || [];
                            const updated = e.target.checked
                              ? [...current, topic]
                              : current.filter(t => t !== topic);
                            updateFilters({
                              topics: updated.length > 0 ? updated : undefined
                            });
                          }}
                          className="rounded border-gray-300"
                        />
                        <span>{topic}</span>
                      </label>
                    ))}
                  </div>
                </div>
              )}
            </div>

            {/* Year Range */}
            <div>
              <label className="text-sm font-medium mb-2 block">Year Range</label>
              <div className="flex items-center space-x-2">
                <Input
                  type="number"
                  placeholder="From"
                  value={state.filters.yearRange?.[0] || ''}
                  onChange={(e) => {
                    const value = e.target.value ? parseInt(e.target.value) : undefined;
                    const current = state.filters.yearRange || [1900, new Date().getFullYear()];
                    updateFilters({
                      yearRange: value ? [value, current[1]] : undefined
                    });
                  }}
                  className="w-24"
                />
                <span className="text-muted-foreground">to</span>
                <Input
                  type="number"
                  placeholder="To"
                  value={state.filters.yearRange?.[1] || ''}
                  onChange={(e) => {
                    const value = e.target.value ? parseInt(e.target.value) : undefined;
                    const current = state.filters.yearRange || [1900, new Date().getFullYear()];
                    updateFilters({
                      yearRange: value ? [current[0], value] : undefined
                    });
                  }}
                  className="w-24"
                />
              </div>
            </div>

            {/* Core Reference Toggle */}
            <div>
              <label className="flex items-center space-x-2 text-sm">
                <input
                  type="checkbox"
                  checked={state.filters.isCoreReference || false}
                  onChange={(e) => updateFilters({
                    isCoreReference: e.target.checked ? true : undefined
                  })}
                  className="rounded border-gray-300"
                />
                <span>Core references only</span>
              </label>
            </div>

            {/* Clear Filters */}
            {hasActiveFilters && (
              <Button
                variant="outline"
                size="sm"
                onClick={clearFilters}
                className="w-full"
              >
                <X className="h-4 w-4 mr-1" />
                Clear all filters
              </Button>
            )}
          </CardContent>
        )}
      </Card>

      {/* Results Header */}
      {(state.results.length > 0 || state.searchResponse) && (
        <Card>
          <CardContent className="p-4">
            <div className="flex items-center justify-between">
              <div className="flex items-center space-x-4 text-sm text-muted-foreground">
                {state.searchResponse && (
                  <>
                    <span>
                      {state.searchResponse.totalFound} results found in {state.searchResponse.searchTime}ms
                    </span>
                    <Badge variant="outline" className="text-xs">
                      {state.searchResponse.searchType.replace('_', ' ')}
                    </Badge>
                  </>
                )}
              </div>
              
              <div className="flex items-center space-x-2">
                <select
                  value={sortBy}
                  onChange={(e) => setSortBy(e.target.value)}
                  className="text-sm border rounded px-2 py-1"
                >
                  {sortOptions.map(option => (
                    <option key={option.value} value={option.value}>
                      {option.label}
                    </option>
                  ))}
                </select>
                
                {state.results.length > 0 && (
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={exportResults}
                    className="text-xs"
                  >
                    <Download className="h-3 w-3 mr-1" />
                    Export
                  </Button>
                )}
              </div>
            </div>
          </CardContent>
        </Card>
      )}

      {/* Loading State */}
      {state.isLoading && (
        <Card>
          <CardContent className="p-8 text-center">
            <RefreshCw className="h-8 w-8 animate-spin mx-auto mb-4 text-muted-foreground" />
            <p className="text-muted-foreground">Searching documents...</p>
          </CardContent>
        </Card>
      )}

      {/* Error State */}
      {state.error && (
        <Card>
          <CardContent className="p-6">
            <div className="flex items-center space-x-2 text-red-600">
              <AlertCircle className="h-5 w-5" />
              <span className="font-medium">Search Error</span>
            </div>
            <p className="mt-2 text-sm text-muted-foreground">{state.error}</p>
            <Button
              variant="outline"
              size="sm"
              onClick={() => debouncedSearch(state.query, state.filters)}
              className="mt-3"
            >
              <RefreshCw className="h-4 w-4 mr-1" />
              Retry Search
            </Button>
          </CardContent>
        </Card>
      )}

      {/* No Results */}
      {!state.isLoading && !state.error && state.query && state.results.length === 0 && (
        <Card>
          <CardContent className="p-8 text-center">
            <FileText className="h-12 w-12 mx-auto mb-4 text-muted-foreground" />
            <h3 className="font-medium mb-2">No results found</h3>
            <p className="text-sm text-muted-foreground mb-4">
              Try adjusting your search terms or filters
            </p>
            {hasActiveFilters && (
              <Button variant="outline" size="sm" onClick={clearFilters}>
                Clear filters
              </Button>
            )}
          </CardContent>
        </Card>
      )}

      {/* Search Results */}
      {sortedResults.length > 0 && (
        <div className="space-y-4">
          {sortedResults.map((result) => (
            <Card 
              key={result.id}
              className="hover:shadow-md transition-shadow cursor-pointer"
              onClick={() => onResultClick?.(result)}
            >
              <CardHeader className="pb-3">
                <div className="flex items-start justify-between">
                  <div className="flex-1">
                    <CardTitle className="text-lg mb-2 hover:text-primary transition-colors">
                      {result.documentMetadata.title}
                    </CardTitle>
                    <div className="flex items-center space-x-2 text-sm text-muted-foreground">
                      <Badge variant="outline" className="text-xs">
                        {result.documentMetadata.documentType}
                      </Badge>
                      {result.documentMetadata.year && (
                        <span>{result.documentMetadata.year}</span>
                      )}
                      <span>•</span>
                      <span>Score: {result.score.toFixed(2)}</span>
                      {result.documentMetadata.isCoreReference && (
                        <>
                          <span>•</span>
                          <Badge variant="secondary" className="text-xs">
                            Core Reference
                          </Badge>
                        </>
                      )}
                    </div>
                  </div>
                  <Button variant="ghost" size="sm" className="ml-4">
                    <ExternalLink className="h-4 w-4" />
                  </Button>
                </div>
              </CardHeader>
              
              <CardContent className="pt-0">
                {result.chunkMetadata.section_title && (
                  <p className="text-sm font-medium text-muted-foreground mb-2">
                    Section: &quot;{result.chunkMetadata.section_title}&quot;
                  </p>
                )}
                
                <div
                  className="text-sm leading-relaxed mb-4"
                  dangerouslySetInnerHTML={{
                    __html: highlightText(result.content, state.query)
                  }}
                />
                
                <div className="flex items-center justify-between">
                  <div className="flex flex-wrap gap-1">
                    {result.documentMetadata.materialTypes.slice(0, 3).map(type => (
                      <Badge key={type} variant="outline" className="text-xs">
                        {type}
                      </Badge>
                    ))}
                    {result.documentMetadata.materialTypes.length > 3 && (
                      <Badge variant="outline" className="text-xs">
                        +{result.documentMetadata.materialTypes.length - 3} more
                      </Badge>
                    )}
                  </div>
                  
                  <div className="text-xs text-muted-foreground">
                    Chunk {result.chunkMetadata.chunk_index + 1} of {result.chunkMetadata.total_chunks}
                  </div>
                </div>
                
                {result.documentMetadata.topics.length > 0 && (
                  <div className="mt-2 flex flex-wrap gap-1">
                    {result.documentMetadata.topics.slice(0, 5).map(topic => (
                      <Badge key={topic} variant="secondary" className="text-xs">
                        {topic}
                      </Badge>
                    ))}
                    {result.documentMetadata.topics.length > 5 && (
                      <Badge variant="secondary" className="text-xs">
                        +{result.documentMetadata.topics.length - 5} topics
                      </Badge>
                    )}
                  </div>
                )}
              </CardContent>
            </Card>
          ))}
        </div>
      )}
    </div>
  );
}

// Utility function for debouncing
function debounce<T extends (...args: unknown[]) => unknown>(
  func: T,
  wait: number
): (...args: Parameters<T>) => void {
  let timeout: NodeJS.Timeout;
  return (...args: Parameters<T>) => {
    clearTimeout(timeout);
    timeout = setTimeout(() => func(...args), wait);
  };
}

export default QdrantSearch;