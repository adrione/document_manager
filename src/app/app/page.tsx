'use client';

import React, { useState, useEffect, useCallback } from 'react';
import { useRouter } from 'next/navigation';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Input } from '@/components/ui/input';
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { 
  FileText, 
  Database, 
  Search,
  Filter,
  Calendar,
  CheckCircle,
  Clock,
  AlertCircle,
  Bot,
  RefreshCw,
  Plus,
  Upload,
  RefreshCcw
} from 'lucide-react';
import { useToast } from '@/hooks/use-toast';

interface DocumentListItem {
  id: string;
  filename: string;
  originalFilename: string;
  status: string;
  materialTypes?: string;        // JSON array of materials
  relevantSegments?: string;     // JSON array of segments
  topics?: string;               // JSON array of topics
  documentType?: string;
  title?: string;
  year?: number;
  isCoreReference: boolean;
  parseTokens?: number;
  parseCostEstimate?: number;
  errorMessage?: string;
  createdAt: string;
  updatedAt: string;
}

interface DocumentsResponse {
  documents: DocumentListItem[];
  pagination: {
    page: number;
    limit: number;
    total: number;
    pages: number;
  };
}

interface Filters {
  search: string;
  status: string;
  materialTypes: string;  // Changed to match new schema
}

export default function DocumentsPage() {
  const router = useRouter();
  const { toast } = useToast();
  
  const [documents, setDocuments] = useState<DocumentListItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [showUploadDialog, setShowUploadDialog] = useState(false);
  const [isUploading, setIsUploading] = useState(false);
  const [uploadProgress, setUploadProgress] = useState<Array<{
    id: string;
    filename: string;
    status: 'uploaded' | 'parsing' | 'parsed' | 'metadata_extracted' | 'error';
    error?: string;
  }>>([]);
  const [isProcessing, setIsProcessing] = useState(false);
  const [pollingInterval, setPollingInterval] = useState<NodeJS.Timeout | null>(null);
  const [filters, setFilters] = useState<Filters>({
    search: '',
    status: 'all',
    materialTypes: 'all'
  });
  const [pagination, setPagination] = useState({
    page: 1,
    limit: 12,
    total: 0,
    pages: 0
  });

  // Fetch documents
  const fetchDocuments = useCallback(async (refresh = false) => {
    try {
      if (refresh) setRefreshing(true);
      
      const params = new URLSearchParams({
        page: pagination.page.toString(),
        limit: pagination.limit.toString(),
      });

      if (filters.search) params.set('search', filters.search);
      if (filters.status !== 'all') params.set('status', filters.status);
      if (filters.materialTypes !== 'all') params.set('materialTypes', filters.materialTypes);

      const response = await fetch(`/api/documents?${params}`);
      if (!response.ok) throw new Error('Failed to fetch documents');

      const data: DocumentsResponse = await response.json();
      setDocuments(data.documents);
      setPagination(data.pagination);

    } catch (error) {
      console.error('Error fetching documents:', error);
      toast({
        title: "Error loading documents",
        description: "Failed to load documents. Please try again.",
        variant: "destructive"
      });
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, [filters.search, filters.status, filters.materialTypes, pagination.page, pagination.limit, toast]);

  // Handle filter changes
  const handleFilterChange = (newFilters: Partial<Filters>) => {
    setFilters(prev => ({ ...prev, ...newFilters }));
    setPagination(prev => ({ ...prev, page: 1 })); // Reset to first page
  };

  // Get status icon
  const getStatusIcon = (status: string) => {
    switch (status) {
      case 'UPLOADED':
        return <Clock className="h-4 w-4 text-blue-500" />;
      case 'PARSING':
        return <Clock className="h-4 w-4 text-yellow-500 animate-pulse" />;
      case 'PARSED':
        return <Bot className="h-4 w-4 text-orange-500 animate-pulse" />;
      case 'METADATA_EXTRACTED':
        return <Database className="h-4 w-4 text-blue-600" />;
      case 'SAVED_TO_DRIVE':
        return <CheckCircle className="h-4 w-4 text-green-600" />;
      case 'ERROR':
        return <AlertCircle className="h-4 w-4 text-red-500" />;
      default:
        return <FileText className="h-4 w-4" />;
    }
  };

  // Get status text
  const getStatusText = (status: string) => {
    switch (status) {
      case 'UPLOADED': return 'Uploaded';
      case 'PARSING': return 'Processing...';
      case 'PARSED': return 'AI Processing...';
      case 'METADATA_EXTRACTED': return 'Analyzed';
      case 'SAVED_TO_DRIVE': return 'Saved';
      case 'ERROR': return 'Error';
      default: return 'Unknown';
    }
  };

  // Get status variant
  const getStatusVariant = (status: string): "default" | "secondary" | "destructive" | "outline" => {
    switch (status) {
      case 'SAVED_TO_DRIVE': return 'default';
      case 'METADATA_EXTRACTED': return 'secondary';
      case 'PARSED': return 'secondary';
      case 'PARSING': return 'outline';
      case 'ERROR': return 'destructive';
      default: return 'outline';
    }
  };

  // Navigate to document
  const handleDocumentClick = (documentId: string) => {
    router.push(`/app/document/${documentId}`);
  };

  // Navigate to sync page
  const handleSyncClick = () => {
    router.push('/app/sync');
  };

  // Handle upload click
  const handleUploadClick = () => {
    // Create file input for multiple selection
    const input = document.createElement('input');
    input.type = 'file';
    input.accept = 'application/pdf';
    input.multiple = true;
    input.onchange = async (e) => {
      const files = Array.from((e.target as HTMLInputElement).files || []);
      if (files.length === 0) return;

      // Show dialog with progress
      setShowUploadDialog(true);
      await handleBatchUpload(files);
    };
    input.click();
  };

  // Handle batch file upload
  const handleBatchUpload = async (files: File[]) => {
    setIsUploading(true);
    setUploadProgress([]);

    try {
      // Upload all files
      const formData = new FormData();
      files.forEach(file => formData.append('files', file));

      const response = await fetch('/api/upload-batch', {
        method: 'POST',
        body: formData,
      });

      if (!response.ok) {
        throw new Error('Upload failed');
      }

      const result = await response.json();
      
      // Initialize progress tracking
      const progress = result.documents.map((doc: Record<string, unknown>) => ({
        id: doc.id,
        filename: doc.originalFilename,
        status: 'uploaded' as const
      }));
      
      setUploadProgress(progress);
      setIsUploading(false);

      toast({
        title: "✅ Files uploaded",
        description: `${result.uploaded} file(s) uploaded successfully`,
      });

      // Submit all to processing
      await submitToProcessing();
      
      // Start polling for status updates
      startStatusPolling(progress.map((p: { id: string }) => p.id));

    } catch (error) {
      toast({
        title: "❌ Upload failed",
        description: error instanceof Error ? error.message : "Failed to upload files",
        variant: "destructive",
      });
      setIsUploading(false);
    }
  };

  // Submit all documents to processing (parallel)
  const submitToProcessing = async () => {
    setIsProcessing(true);

    try {
      const response = await fetch('/api/process-queue', {
        method: 'POST',
      });

      const result = await response.json();

      if (result.success) {
        console.log(`Submitted ${result.processed} documents for processing`);
      }
    } catch (error) {
      console.error('Failed to submit documents:', error);
      toast({
        title: "❌ Processing failed",
        description: "Failed to start document processing",
        variant: "destructive",
      });
      setIsProcessing(false);
    }
  };

  // Poll for status updates
  const startStatusPolling = (documentIds: string[]) => {
    // Clear any existing interval
    if (pollingInterval) {
      clearInterval(pollingInterval);
    }

    const pollStatus = async () => {
      try {
        // First, check if any LlamaParse jobs are complete
        await fetch('/api/check-jobs', {
          method: 'POST',
        }).catch(err => console.error('Job check failed:', err));

        // Then check document statuses
        const response = await fetch('/api/document-status', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ documentIds }),
        });

        if (!response.ok) return;

        const result = await response.json();
        
        if (result.success && result.documents) {
          // Update progress with latest statuses
          setUploadProgress(prev => 
            prev.map(doc => {
              const updated = result.documents.find((d: Record<string, unknown>) => d.id === doc.id);
              if (!updated) return doc;

              // Map database status to UI status
              let uiStatus: typeof doc.status = doc.status;
              if (updated.status === 'PARSING') uiStatus = 'parsing';
              else if (updated.status === 'PARSED') uiStatus = 'parsed';
              else if (updated.status === 'METADATA_EXTRACTED') uiStatus = 'metadata_extracted';
              else if (updated.status === 'ERROR') uiStatus = 'error';

              return {
                ...doc,
                status: uiStatus,
                error: updated.errorMessage || doc.error
              };
            })
          );

          // Check if all done
          const allDone = result.documents.every((d: Record<string, unknown>) => 
            d.status === 'METADATA_EXTRACTED' || d.status === 'ERROR'
          );

          if (allDone) {
            stopStatusPolling();
            setIsProcessing(false);
            toast({
              title: "✅ All documents processed",
              description: "Your documents are ready to view",
            });
            fetchDocuments(true);
          }
        }
      } catch (error) {
        console.error('Status polling error:', error);
      }
    };

    // Poll every 2 seconds
    const interval = setInterval(pollStatus, 2000);
    setPollingInterval(interval);

    // Also poll immediately
    pollStatus();
  };

  // Stop polling
  const stopStatusPolling = () => {
    if (pollingInterval) {
      clearInterval(pollingInterval);
      setPollingInterval(null);
    }
  };

  // Cleanup on unmount
  useEffect(() => {
    return () => {
      stopStatusPolling();
    };
  }, [pollingInterval]);

  // Handle file selection from UploadBox
  const handleFileUpload = async (file: File, base64: string) => {
    await handleBatchUpload([file]);
  };

  useEffect(() => {
    fetchDocuments();
  }, [fetchDocuments]);

  return (
    <div className="min-h-screen bg-background">
      <div className="container max-w-7xl mx-auto p-6">
        {/* Header */}
        <div className="flex items-center justify-between mb-6">
          <div>
            <h1 className="text-3xl font-bold tracking-tight">Document Manager</h1>
            <p className="text-muted-foreground">
              Upload, analyze, and manage your documents with AI-powered insights.
            </p>
          </div>
          
          <div className="flex items-center gap-3">
            <Button 
              variant="outline" 
              size="sm"
              onClick={() => fetchDocuments(true)}
              disabled={refreshing}
              className="flex items-center gap-2"
            >
              <RefreshCw className={`h-4 w-4 ${refreshing ? 'animate-spin' : ''}`} />
              Refresh
            </Button>
            <Button 
              size="sm"
              onClick={handleUploadClick}
              className="flex items-center gap-2"
            >
              <Upload className="h-4 w-4" />
              Upload
            </Button>
            <Button 
              variant="outline"
              onClick={handleSyncClick}
              className="flex items-center gap-2"
            >
              <RefreshCcw className="h-4 w-4" />
              Sync Document
            </Button>
          </div>
        </div>

        {/* Filters */}
        <Card className="mb-6">
          <CardHeader className="pb-4">
            <CardTitle className="text-lg flex items-center gap-2">
              <Filter className="h-5 w-5" />
              Filters
            </CardTitle>
          </CardHeader>
          <CardContent>
            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
              {/* Search */}
              <div className="relative">
                <Search className="absolute left-3 top-1/2 transform -translate-y-1/2 h-4 w-4 text-muted-foreground" />
                <Input
                  placeholder="Search documents..."
                  value={filters.search}
                  onChange={(e) => handleFilterChange({ search: e.target.value })}
                  className="pl-10"
                />
              </div>

              {/* Status Filter */}
              <select
                value={filters.status}
                onChange={(e) => handleFilterChange({ status: e.target.value })}
                className="flex h-10 w-full rounded-md border border-input bg-background px-3 py-2 text-sm ring-offset-background file:border-0 file:bg-transparent file:text-sm file:font-medium placeholder:text-muted-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 disabled:cursor-not-allowed disabled:opacity-50"
              >
                <option value="all">All Statuses</option>
                <option value="UPLOADED">Uploaded</option>
                <option value="PARSING">Processing</option>
                <option value="PARSED">Parsed</option>
                <option value="METADATA_EXTRACTED">Analyzed</option>
                <option value="SAVED_TO_DRIVE">Saved</option>
                <option value="ERROR">Error</option>
              </select>

              {/* Material Type Filter */}
              <select
                value={filters.materialTypes}
                onChange={(e) => handleFilterChange({ materialTypes: e.target.value })}
                className="flex h-10 w-full rounded-md border border-input bg-background px-3 py-2 text-sm ring-offset-background file:border-0 file:bg-transparent file:text-sm file:font-medium placeholder:text-muted-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 disabled:cursor-not-allowed disabled:opacity-50"
              >
                <option value="all">All Materials</option>
                <option value="Creatine">Creatine</option>
                <option value="HMB">HMB</option>
                <option value="Beta-Alanine">Beta-Alanine</option>
                <option value="custom">Custom Materials</option>
              </select>
            </div>
          </CardContent>
        </Card>

        {/* Stats */}
        {documents.length > 0 && (
          <div className="grid grid-cols-2 md:grid-cols-4 gap-4 mb-6">
            <Card>
              <CardContent className="p-4">
                <div className="text-2xl font-bold">{pagination.total}</div>
                <p className="text-xs text-muted-foreground">Total Documents</p>
              </CardContent>
            </Card>
            <Card>
              <CardContent className="p-4">
                <div className="text-2xl font-bold text-green-600">
                  {documents.filter(d => d.status === 'SAVED_TO_DRIVE').length}
                </div>
                <p className="text-xs text-muted-foreground">Completed</p>
              </CardContent>
            </Card>
            <Card>
              <CardContent className="p-4">
                <div className="text-2xl font-bold text-yellow-600">
                  {documents.filter(d => ['PARSING', 'UPLOADED'].includes(d.status)).length}
                </div>
                <p className="text-xs text-muted-foreground">Processing</p>
              </CardContent>
            </Card>
            <Card>
              <CardContent className="p-4">
                <div className="text-2xl font-bold text-red-600">
                  {documents.filter(d => d.status === 'ERROR').length}
                </div>
                <p className="text-xs text-muted-foreground">Errors</p>
              </CardContent>
            </Card>
          </div>
        )}

        {/* Documents Grid */}
        {loading ? (
          <div className="flex items-center justify-center py-12">
            <div className="text-center">
              <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-primary mx-auto mb-4" />
              <p className="text-muted-foreground">Loading documents...</p>
            </div>
          </div>
        ) : documents.length === 0 ? (
          <Card>
            <CardContent className="flex flex-col items-center justify-center py-12">
              <FileText className="h-12 w-12 text-muted-foreground mb-4" />
              <h3 className="text-lg font-medium mb-2">No documents found</h3>
              <p className="text-muted-foreground text-center max-w-md mb-4">
                {filters.search || filters.status !== 'all' || filters.materialTypes !== 'all' 
                  ? "No documents match your current filters. Try adjusting your search criteria."
                  : "Get started by uploading your first document to analyze and manage it with AI."
                }
              </p>
              <Button onClick={handleUploadClick} className="flex items-center gap-2">
                <Upload className="h-4 w-4" />
                Upload
              </Button>
            </CardContent>
          </Card>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
            {documents.map((doc) => (
              <Card 
                key={doc.id}
                className="cursor-pointer hover:shadow-md transition-shadow"
                onClick={() => handleDocumentClick(doc.id)}
              >
                <CardHeader className="pb-3">
                  <div className="flex items-start justify-between gap-2">
                    <div className="flex-1 min-w-0">
                      <CardTitle className="text-base truncate">
                        {doc.title || doc.originalFilename}
                      </CardTitle>
                      {doc.title && (
                        <p className="text-xs text-muted-foreground truncate mt-1">
                          {doc.originalFilename}
                        </p>
                      )}
                    </div>
                    <Badge variant={getStatusVariant(doc.status)} className="text-xs shrink-0">
                      {getStatusText(doc.status)}
                    </Badge>
                  </div>
                </CardHeader>
                
                <CardContent className="space-y-3">
                  {/* Status and Tokens */}
                  <div className="flex items-center justify-between">
                    <div className="flex items-center gap-2">
                      {getStatusIcon(doc.status)}
                      <span className="text-sm text-muted-foreground">
                        {getStatusText(doc.status)}
                      </span>
                    </div>
                    {doc.parseTokens && (
                      <Badge variant="outline" className="text-xs">
                        {doc.parseTokens.toLocaleString()}
                      </Badge>
                    )}
                  </div>

                  {/* Metadata */}
                  {(doc.materialTypes || doc.documentType) && (
                    <div className="flex flex-wrap gap-1">
                      {/* Materials */}
                      {doc.materialTypes && JSON.parse(doc.materialTypes).map((material: string) => (
                        <Badge key={material} variant="secondary" className="text-xs">
                          {material}
                        </Badge>
                      ))}
                      {doc.documentType && (
                        <Badge variant="secondary" className="text-xs">
                          {doc.documentType}
                        </Badge>
                      )}
                      {doc.year && (
                        <Badge variant="secondary" className="text-xs">
                          {doc.year}
                        </Badge>
                      )}
                      {doc.isCoreReference && (
                        <Badge variant="default" className="text-xs">
                          Core Reference
                        </Badge>
                      )}
                    </div>
                  )}

                  {/* Error Message */}
                  {doc.status === 'ERROR' && doc.errorMessage && (
                    <div className="p-2 bg-red-50 border border-red-200 rounded text-xs text-red-700">
                      <div className="flex items-start gap-1">
                        <AlertCircle className="h-3 w-3 mt-0.5 shrink-0" />
                        <span className="truncate">{doc.errorMessage}</span>
                      </div>
                    </div>
                  )}

                  {/* Date */}
                  <div className="flex items-center justify-between pt-2 border-t text-xs text-muted-foreground">
                    <div className="flex items-center gap-1">
                      <Calendar className="h-3 w-3" />
                      {new Date(doc.createdAt).toLocaleDateString()}
                    </div>
                  </div>
                </CardContent>
              </Card>
            ))}
          </div>
        )}

        {/* Pagination */}
        {pagination.pages > 1 && (
          <div className="flex items-center justify-between mt-6">
            <p className="text-sm text-muted-foreground">
              Showing {((pagination.page - 1) * pagination.limit) + 1} to{' '}
              {Math.min(pagination.page * pagination.limit, pagination.total)} of{' '}
              {pagination.total} documents
            </p>
            <div className="flex items-center gap-2">
              <Button
                variant="outline"
                size="sm"
                disabled={pagination.page <= 1}
                onClick={() => setPagination(prev => ({ ...prev, page: prev.page - 1 }))}
              >
                Previous
              </Button>
              <span className="text-sm text-muted-foreground">
                Page {pagination.page} of {pagination.pages}
              </span>
              <Button
                variant="outline"
                size="sm"
                disabled={pagination.page >= pagination.pages}
                onClick={() => setPagination(prev => ({ ...prev, page: prev.page + 1 }))}
              >
                Next
              </Button>
            </div>
          </div>
        )}

        {/* Upload Progress Dialog */}
        <Dialog open={showUploadDialog} onOpenChange={(open: boolean) => {
          // Only allow closing if not currently processing
          if (!isUploading && !isProcessing) {
            setShowUploadDialog(open);
          }
        }}>
          <DialogContent className="sm:max-w-[600px]">
            <DialogHeader>
              <DialogTitle>
                {isUploading ? 'Uploading Files...' : isProcessing ? 'Processing Documents...' : 'Upload Complete'}
              </DialogTitle>
            </DialogHeader>
            
            <div className="space-y-3 max-h-[400px] overflow-y-auto">
              {uploadProgress.length === 0 && isUploading && (
                <div className="text-center py-8">
                  <RefreshCw className="h-8 w-8 animate-spin mx-auto mb-4 text-primary" />
                  <p className="text-muted-foreground">Uploading files...</p>
                </div>
              )}
              
              {uploadProgress.map((doc) => (
                <div 
                  key={doc.id} 
                  className="flex items-center gap-3 p-3 border rounded-lg"
                >
                  {doc.status === 'uploaded' && (
                    <Clock className="h-5 w-5 text-yellow-500 flex-shrink-0" />
                  )}
                  {doc.status === 'parsing' && (
                    <RefreshCw className="h-5 w-5 text-blue-500 animate-spin flex-shrink-0" />
                  )}
                  {(doc.status === 'parsed' || doc.status === 'metadata_extracted') && (
                    <CheckCircle className="h-5 w-5 text-green-500 flex-shrink-0" />
                  )}
                  {doc.status === 'error' && (
                    <AlertCircle className="h-5 w-5 text-red-500 flex-shrink-0" />
                  )}
                  
                  <div className="flex-1 min-w-0">
                    <p className="font-medium truncate">{doc.filename}</p>
                    <p className="text-sm text-muted-foreground">
                      {doc.status === 'uploaded' && 'Queued for processing'}
                      {doc.status === 'parsing' && 'AI Processing...'}
                      {doc.status === 'parsed' && 'Analyzing metadata...'}
                      {doc.status === 'metadata_extracted' && 'Completed'}
                      {doc.status === 'error' && (doc.error || 'Failed')}
                    </p>
                  </div>
                  
                  {(doc.status === 'parsed' || doc.status === 'metadata_extracted') && (
                    <Button
                      size="sm"
                      variant="outline"
                      onClick={() => {
                        router.push(`/app/document/${doc.id}`);
                        setShowUploadDialog(false);
                      }}
                    >
                      View
                    </Button>
                  )}
                </div>
              ))}
            </div>
            
            {!isUploading && !isProcessing && uploadProgress.length > 0 && (
              <div className="flex justify-end gap-2 mt-4">
                <Button
                  variant="outline"
                  onClick={() => setShowUploadDialog(false)}
                >
                  Close
                </Button>
              </div>
            )}
          </DialogContent>
        </Dialog>
      </div>
    </div>
  );
}