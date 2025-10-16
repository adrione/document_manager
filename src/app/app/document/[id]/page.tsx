'use client';

import React, { useState, useEffect, use } from 'react';
import { useRouter } from 'next/navigation';
import { MarkdownPreview } from '@/components/MarkdownPreview';
import { MetadataCard } from '@/components/MetadataCard';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { 
  ArrowLeft,
  FileText, 
  Database, 
  Activity,
  Download,
  AlertCircle,
  CheckCircle,
  Clock,
  Bot,
  RefreshCw
} from 'lucide-react';
import { useToast } from '@/hooks/use-toast';
import { formatTokenUsage } from '@/lib/token-utils';
import { parseActivityLog } from '@/lib/activity-logger';

// Activity Timeline Component
function ActivityTimeline({ document }: { document: DocumentData }) {
  const activityLog = parseActivityLog(document.log || null);
  const [showRawJson, setShowRawJson] = React.useState(false);
  const [expandedErrors, setExpandedErrors] = React.useState<Set<number>>(new Set());
  
  // Consolidate steps by grouping started/completed entries
  const consolidatedSteps = activityLog.steps.reduce((acc, step) => {
    const existingStep = acc.find(s => s.step === step.step);
    
    if (existingStep) {
      // Merge completed data into existing step
      if (step.status === 'completed') {
        Object.assign(existingStep, step);
      }
    } else {
      // Add new step
      acc.push({ ...step });
    }
    
    return acc;
  }, [] as typeof activityLog.steps);

  // Calculate total tokens from all steps
  const totalTokens = consolidatedSteps.reduce((total, step) => {
    const stepTokens = (step.cleaning_tokens || 0) + (step.extraction_tokens || 0);
    return total + stepTokens;
  }, 0);
  
  const getStepIcon = (step: string, status: string) => {
    if (status === 'failed') return <AlertCircle className="h-5 w-5 text-red-500" />;
    if (status === 'completed') return <CheckCircle className="h-5 w-5 text-green-500" />;
    return <Clock className="h-5 w-5 text-blue-500" />;
  };

  const getStepTitle = (step: string) => {
    switch (step) {
      case 'cleaning': return 'Document Cleaning';
      case 'metadata_extraction': return 'Metadata Extraction';
      case 'llamaparse': return 'LlamaParse Processing';
      case 'marker_pdf': return 'Marker-PDF Fallback';
      case 'nougat_ocr': return 'Nougat OCR Fallback'; // Keep for backward compatibility
      default: return step.replace('_', ' ').replace(/\b\w/g, l => l.toUpperCase());
    }
  };

  const formatTimestamp = (timestamp: string) => {
    return new Date(timestamp).toLocaleTimeString();
  };

  const toggleErrorExpansion = (index: number) => {
    const newExpanded = new Set(expandedErrors);
    if (newExpanded.has(index)) {
      newExpanded.delete(index);
    } else {
      newExpanded.add(index);
    }
    setExpandedErrors(newExpanded);
  };

  return (
    <Card>
      <CardHeader>
        <div className="flex items-center justify-between">
          <div>
            <CardTitle className="flex items-center gap-2">
              <Activity className="h-5 w-5" />
              Processing Activity
            </CardTitle>
            {consolidatedSteps.length > 0 && (
              <p className="text-sm text-muted-foreground">
                {consolidatedSteps.filter(s => s.status === 'completed').length}/{consolidatedSteps.length} steps completed
                {totalTokens > 0 && `, ${totalTokens.toLocaleString()} tokens used`}
              </p>
            )}
          </div>
          <Button 
            variant="outline" 
            size="sm" 
            onClick={() => setShowRawJson(!showRawJson)}
            className="text-xs"
          >
            {showRawJson ? 'Hide JSON' : 'Show Raw JSON'}
          </Button>
        </div>
      </CardHeader>
      <CardContent>
        {/* Raw JSON Display */}
        {showRawJson && document.log && (
          <div className="mb-6 p-4 bg-gray-50 rounded-lg">
            <h4 className="font-medium mb-2 text-sm">Raw Activity Log JSON</h4>
            <pre className="text-xs overflow-auto max-h-96 bg-white p-3 rounded border">
              {JSON.stringify(activityLog, null, 2)}
            </pre>
          </div>
        )}
        
        {consolidatedSteps.length === 0 ? (
          <div className="text-center py-6 text-muted-foreground">
            No processing activity recorded yet
          </div>
        ) : (
          <div className="space-y-4">
            {consolidatedSteps.map((step, index) => (
              <div key={index} className="flex items-start gap-3 p-3 border rounded-lg">
                {getStepIcon(step.step, step.status)}
                <div className="flex-1 min-w-0">
                  <div className="flex items-center justify-between">
                    <h4 className="font-medium">{getStepTitle(step.step)}</h4>
                    <span className="text-xs text-muted-foreground">
                      {formatTimestamp(step.timestamp)}
                    </span>
                  </div>
                  
                  {step.status === 'completed' && (
                    <div className="mt-2 space-y-1 text-sm text-muted-foreground">
                      {step.chars_before && step.chars_after && (
                        <div>
                          📊 Length: {step.chars_before.toLocaleString()} → {step.chars_after.toLocaleString()} chars
                          {step.reduction_percent && (
                            <span className="text-green-600 ml-2">({step.reduction_percent}% reduction)</span>
                          )}
                        </div>
                      )}
                      {(step.cleaning_tokens || step.extraction_tokens) && (
                        <div>
                          🪙 Tokens: {((step.step === 'cleaning' ? step.cleaning_tokens : step.extraction_tokens) || 0).toLocaleString()}
                        </div>
                      )}
                    </div>
                  )}
                  
                  {step.status === 'failed' && step.error && (
                    <div className="mt-2 space-y-2">
                      <div className="text-sm text-red-600 bg-red-50 p-3 rounded border">
                        <div className="flex items-start justify-between">
                          <div>
                            <span className="font-medium">❌ Error:</span>
                            <p className="mt-1">{step.error}</p>
                          </div>
                          {step.metadata && (
                            <Button
                              variant="ghost"
                              size="sm"
                              onClick={() => toggleErrorExpansion(index)}
                              className="text-red-600 hover:text-red-800 p-1 h-auto"
                            >
                              {expandedErrors.has(index) ? '▼' : '▶'}
                            </Button>
                          )}
                        </div>
                        
                        {expandedErrors.has(index) && step.metadata && (
                          <div className="mt-3 pt-3 border-t border-red-200">
                            <h5 className="font-medium mb-2">Error Details:</h5>
                            <pre className="text-xs bg-white p-2 rounded border overflow-auto max-h-40">
                              {JSON.stringify(step.metadata, null, 2)}
                            </pre>
                          </div>
                        )}
                      </div>
                    </div>
                  )}
                </div>
              </div>
            ))}
            
            {activityLog.errors.length > 0 && (
              <div className="mt-4 p-3 bg-red-50 border border-red-200 rounded-lg">
                <h5 className="font-medium text-red-800 mb-2">Errors:</h5>
                <ul className="text-sm text-red-600 space-y-1">
                  {activityLog.errors.map((error, index) => (
                    <li key={index}>• {error}</li>
                  ))}
                </ul>
              </div>
            )}
          </div>
        )}
      </CardContent>
    </Card>
  );
}

interface DocumentData {
  id: string;
  filename: string;
  originalFilename: string;
  markdown: string;
  markdownCleaned?: string;  // Cleaned version of markdown
  status: string;
  materialTypes?: string;        // JSON array of materials
  documentType?: string;
  title?: string;
  year?: number;
  relevantSegments?: string;     // JSON array of segments
  topics?: string;               // JSON array of topics
  isCoreReference: boolean;
  parseTokens?: number;
  parseCostEstimate?: number;
  isQdrantSynced: boolean;
  errorMessage?: string;
  jobId?: string;
  log?: string;                  // Activity log as JSON string
  createdAt: string;
  updatedAt: string;
}

export default function DocumentPage({ params }: { params: Promise<{ id: string }> }) {
  const router = useRouter();
  const { toast } = useToast();
  const { id } = use(params);
  
  const [document, setDocument] = useState<DocumentData | null>(null);
  const [activeTab, setActiveTab] = useState<'preview' | 'cleaned' | 'metadata' | 'activity'>('preview');
  const [loading, setLoading] = useState(true);
  const [highlightedTab, setHighlightedTab] = useState<string | null>(null);
  const [processing, setProcessing] = useState({
    isParsing: false,
    isExtractingMetadata: false,
    isSaving: false
  });

  // Enhanced tab switching with visual emphasis
  const switchToTabWithFocus = (tab: 'preview' | 'cleaned' | 'metadata' | 'activity', message?: string) => {
    // Set active tab
    setActiveTab(tab);
    
    // Add visual highlight
    setHighlightedTab(tab);
    
    // Scroll to tabs section
    const tabsElement = globalThis.document?.querySelector('[data-tabs-root]');
    if (tabsElement) {
      tabsElement.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }
    
    // Show prominent notification if provided
    if (message) {
      toast({
        title: message,
        duration: 5000,
        className: "border-l-4 border-l-green-500"
      });
    }
    
    // Remove highlight after animation
    setTimeout(() => setHighlightedTab(null), 2000);
  };

  // Fetch document data
  const fetchDocument = async () => {
    try {
      console.log(`📄 Fetching document data for ID: ${id}`);
      const response = await fetch(`/api/documents/${id}`);
      if (!response.ok) {
        if (response.status === 404) {
          console.error(`❌ Document ${id} not found`);
          toast({
            title: "Document not found",
            description: "The requested document could not be found.",
            variant: "destructive"
          });
          router.push('/app');
          return;
        }
        throw new Error('Failed to fetch document');
      }
      
      const data = await response.json();
      console.log(`📊 Document data received:`, {
        id: data.document.id,
        status: data.document.status,
        filename: data.document.originalFilename,
        hasMarkdown: !!data.document.markdown,
        markdownLength: data.document.markdown?.length || 0,
        hasMetadata: !!(data.document.title || data.document.materialTypes),
        jobId: data.document.jobId,
        title: data.document.title || 'No title',
        materialTypes: data.document.materialTypes || 'No material type'
      });
      
      // Log status transitions
      if (document && document.status !== data.document.status) {
        console.log(`🔄 Status transition: ${document.status} → ${data.document.status}`);
        
        if (data.document.status === 'PARSED') {
          console.log('✅ Document parsing completed - automatic metadata extraction should start shortly...');
        }
        
        if (data.document.status === 'METADATA_EXTRACTED') {
          console.log('🎉 Automatic metadata extraction completed successfully!');
          console.log('📋 Extracted metadata:', {
            title: data.document.title,
            materialTypes: data.document.materialTypes,
            documentType: data.document.documentType,
            year: data.document.year
          });
        }
      }
      
      setDocument(data.document);
      
      // If document is still parsing, start polling
      if (data.document.status === 'PARSING' && data.document.jobId) {
        console.log(`🔄 Document is still parsing, starting job polling for ${data.document.jobId}`);
        startPollingJobStatus(data.document.jobId);
      }
    } catch (error) {
      console.error('❌ Error fetching document:', error);
      toast({
        title: "Error loading document",
        description: "Failed to load document data. Please try again.",
        variant: "destructive"
      });
    } finally {
      setLoading(false);
    }
  };

  // Poll job status for parsing
  const startPollingJobStatus = async (jobId: string) => {
    setProcessing(prev => ({ ...prev, isParsing: true }));
    
    let attempts = 0;
    const maxAttempts = 60; // 5 minutes
    
    const pollStatus = async () => {
      try {
        console.log(`🔄 Polling job status for ${jobId}...`);
        const response = await fetch(`/api/job-status/${jobId}`);
        const result = await response.json();
        
        console.log(`📊 Job ${jobId} result:`, result);
        
        if (result.status === 'SUCCESS' && result.markdown) {
          console.log(`✅ Job completed successfully with ${result.tokens || 0} tokens!`);
          console.log(`🤖 Automatic metadata extraction should now be triggered...`);
          
          // Refresh document data
          await fetchDocument();
          setProcessing(prev => ({ ...prev, isParsing: false }));
          
          toast({
            title: "Document processed successfully",
            description: `Processed ${result.tokens || 0} tokens. Metadata extraction in progress...`
          });
          
          return;
        }
        
        if (result.status === 'ERROR') {
          setProcessing(prev => ({ ...prev, isParsing: false }));
          toast({
            title: "Parsing failed",
            description: result.error || 'Document processing failed',
            variant: "destructive"
          });
          // Refresh document data to show error status
          await fetchDocument();
          return;
        }
        
        // Continue polling
        attempts++;
        if (attempts < maxAttempts) {
          setTimeout(pollStatus, 5000);
        } else {
          setProcessing(prev => ({ ...prev, isParsing: false }));
          toast({
            title: "Parsing timeout",
            description: "Document processing is taking longer than expected.",
            variant: "destructive"
          });
        }
      } catch (error) {
        console.error('Error polling job status:', error);
        setProcessing(prev => ({ ...prev, isParsing: false }));
      }
    };
    
    // Start polling
    pollStatus();
  };

  // Extract metadata
  const handleExtractMetadata = async () => {
    if (!document?.markdown) {
      toast({
        title: "No content available",
        description: "Please wait for the document to be parsed first.",
        variant: "destructive"
      });
      return;
    }

    setProcessing(prev => ({ ...prev, isExtractingMetadata: true }));

    try {
      const response = await fetch('/api/extract-metadata', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          documentId: id,
          markdown: document.markdown
        }),
      });

      if (!response.ok) {
        const error = await response.json();
        throw new Error(error.error || 'Failed to extract metadata');
      }

      const result = await response.json();

      // Refresh document data to show updated metadata
      await fetchDocument();

      // Check if cleaned markdown was updated - if so, show cleaned tab first
      const updatedDocument = await fetch(`/api/documents/${id}`).then(r => r.json());
      const hasCleanedContent = updatedDocument.document?.markdownCleaned;
      
      // Format token usage for display
      let description = "Document metadata has been analyzed and extracted.";
      if (result.usage) {
        description += ` ${formatTokenUsage(result.usage)}.`;
      }

      // Step-by-step tab focusing
      if (hasCleanedContent && document?.markdownCleaned !== updatedDocument.document.markdownCleaned) {
        // Step 1: Focus cleaned tab with cleaning stats
        const originalLength = updatedDocument.document.markdown?.length || 0;
        const cleanedLength = hasCleanedContent.length;
        const reductionPercent = originalLength > 0 ? Math.round((1 - cleanedLength / originalLength) * 100) : 0;
        const cleaningStats = `📊 ${originalLength.toLocaleString()} → ${cleanedLength.toLocaleString()} chars (${reductionPercent}% reduction)`;
        switchToTabWithFocus('cleaned', `✅ Document cleaned successfully! ${cleaningStats}`);
        
        // Show metadata extraction completion after a moment
        setTimeout(() => {
          toast({
            title: "✅ Metadata extracted successfully",
            description,
            className: "border-l-4 border-l-blue-500"
          });
          switchToTabWithFocus('metadata', undefined); // No duplicate message
        }, 3000);
      } else {
        // Direct to metadata tab if no cleaning occurred
        switchToTabWithFocus('metadata', `✅ Metadata extracted successfully! ${description.replace('.', '')}`);
      }

    } catch (error) {
      console.error('Metadata extraction error:', error);
      toast({
        title: "Metadata extraction failed",
        description: error instanceof Error ? error.message : 'An unexpected error occurred',
        variant: "destructive"
      });
    } finally {
      setProcessing(prev => ({ ...prev, isExtractingMetadata: false }));
    }
  };

  // Save to local storage
  const handleSaveToLocalStorage = async () => {
    if (!document?.markdown) {
      toast({
        title: "No content to save",
        description: "Please wait for the document to be parsed first.",
        variant: "destructive"
      });
      return;
    }

    setProcessing(prev => ({ ...prev, isSaving: true }));

    try {
      const response = await fetch('/api/save-both-versions', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          documentId: id
        }),
      });

      if (!response.ok) {
        const error = await response.json();
        throw new Error(error.error || 'Failed to save to local storage');
      }

      const result = await response.json();

      // Update document state to show as saved
      setDocument(prev => prev ? {
        ...prev,
        isQdrantSynced: true // Mark as synced to local storage
      } : null);

      const savedVersions = [];
      if (result.saved.original) savedVersions.push('original');
      if (result.saved.cleaned) savedVersions.push('cleaned');

      toast({
        title: "Saved to local storage",
        description: `Document versions saved: ${savedVersions.join(' and ')} → /documents/`
      });

    } catch (error) {
      console.error('Save error:', error);
      toast({
        title: "Save failed",
        description: error instanceof Error ? error.message : 'An unexpected error occurred',
        variant: "destructive"
      });
    } finally {
      setProcessing(prev => ({ ...prev, isSaving: false }));
    }
  };

  // Get status details
  const getStatusIcon = () => {
    if (processing.isParsing) return <Clock className="h-4 w-4 animate-pulse" />;
    
    switch (document?.status) {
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

  const getStatusText = () => {
    if (processing.isParsing) return "Processing...";
    
    switch (document?.status) {
      case 'UPLOADED': return "Uploaded";
      case 'PARSING': return "Processing...";
      case 'PARSED': return "Extracting Metadata...";
      case 'METADATA_EXTRACTED': return "Ready";
      case 'SAVED_TO_DRIVE': return "Saved";
      case 'ERROR': return "Error";
      default: return "Unknown";
    }
  };


  useEffect(() => {
    fetchDocument();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id]);

  // Periodic refresh to catch metadata extraction completion
  useEffect(() => {
    if (document?.status === 'PARSED') {
      console.log('🤖 Document is parsed, starting periodic check for metadata extraction completion...');
      console.log(`📄 Document details:`, {
        id: document.id,
        status: document.status,
        hasMarkdown: !!document.markdown,
        markdownLength: document.markdown?.length || 0,
        title: document.title,
        materialTypes: document.materialTypes
      });
      
      let checkCount = 0;
      const maxChecks = 20; // Maximum 1 minute of checking
      
      const interval = setInterval(async () => {
        checkCount++;
        console.log(`🔄 Metadata extraction check #${checkCount}/${maxChecks} for document ${id}`);
        console.log(`⏱️  Checking status at ${new Date().toLocaleTimeString()}`);
        
        const prevStatus = document.status;
        await fetchDocument();
        
        // Log if status changed
        if (document.status !== prevStatus) {
          console.log(`🔄 Status changed from ${prevStatus} to ${document.status}`);
        }
        
        // Stop checking if metadata is extracted
        if (document.status === 'METADATA_EXTRACTED') {
          console.log(`✅ Metadata extraction completed! Document now has:`, {
            title: document.title,
            materialTypes: document.materialTypes,
            documentType: document.documentType,
            year: document.year
          });
          clearInterval(interval);
          return;
        }
        
        if (checkCount >= maxChecks) {
          console.log('⏰ Metadata extraction check timeout reached - stopping periodic checks');
          console.log('📊 Final document status:', document.status);
          clearInterval(interval);
        }
      }, 3000); // Check every 3 seconds

      return () => {
        console.log('🛑 Stopping metadata extraction checks (component cleanup)');
        clearInterval(interval);
      };
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [document?.status]);

  if (loading) {
    return (
      <div className="min-h-screen bg-background flex items-center justify-center">
        <div className="text-center">
          <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-primary mx-auto mb-4" />
          <p className="text-muted-foreground">Loading document...</p>
        </div>
      </div>
    );
  }

  if (!document) {
    return (
      <div className="min-h-screen bg-background flex items-center justify-center">
        <div className="text-center">
          <AlertCircle className="h-12 w-12 text-red-500 mx-auto mb-4" />
          <h2 className="text-xl font-semibold mb-2">Document Not Found</h2>
          <p className="text-muted-foreground mb-4">The requested document could not be found.</p>
          <Button onClick={() => router.push('/app')}>
            <ArrowLeft className="h-4 w-4 mr-2" />
            Back to Dashboard
          </Button>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-background">
      <div className="container max-w-7xl mx-auto p-6">
        {/* Header */}
        <div className="flex items-center justify-between mb-6">
          <div className="flex items-center gap-4">
            <Button 
              variant="ghost" 
              size="sm" 
              onClick={() => router.push('/app')}
              className="flex items-center gap-2"
            >
              <ArrowLeft className="h-4 w-4" />
              Back to Dashboard
            </Button>
            <div>
              <h1 className="text-2xl font-bold tracking-tight">{document.title || document.originalFilename}</h1>
              <div className="flex items-center gap-2 mt-1">
                {getStatusIcon()}
                <span className="text-sm text-muted-foreground">{getStatusText()}</span>
                {document.parseTokens && (
                  <Badge variant="secondary" className="text-xs">
                    {document.parseTokens.toLocaleString()} tokens
                  </Badge>
                )}
              </div>
            </div>
          </div>
          
          <div className="flex items-center gap-2">
            <Button
              onClick={handleExtractMetadata}
              disabled={processing.isExtractingMetadata || !document.markdown || document.status === 'ERROR' || document.status === 'PARSED'}
              variant="default"
              className="flex items-center gap-2"
            >
              {processing.isExtractingMetadata || document.status === 'PARSED' ? (
                <RefreshCw className="h-4 w-4 animate-spin" />
              ) : (
                <Bot className="h-4 w-4" />
              )}
              {processing.isExtractingMetadata ? 'Extracting...' : 
               document.status === 'PARSED' ? 'Auto-extracting...' : 
               'Extract Metadata'}
            </Button>
            
            <Button
              onClick={handleSaveToLocalStorage}
              disabled={processing.isSaving || !document.markdown || document.isQdrantSynced}
              variant="outline"
              className="flex items-center gap-2"
            >
              {processing.isSaving ? (
                <RefreshCw className="h-4 w-4 animate-spin" />
              ) : (
                <Download className="h-4 w-4" />
              )}
              {processing.isSaving ? 'Saving...' : document.isQdrantSynced ? 'Saved' : 'Save locally'}
            </Button>
          </div>
        </div>

        {/* Error State */}
        {document.status === 'ERROR' && document.errorMessage && (
          <Card className="mb-6 border-red-200 bg-red-50">
            <CardContent className="pt-6">
              <div className="flex items-start gap-3">
                <AlertCircle className="h-5 w-5 text-red-500 mt-0.5" />
                <div>
                  <h3 className="font-medium text-red-900">Processing Error</h3>
                  <p className="text-sm text-red-700 mt-1">{document.errorMessage}</p>
                </div>
              </div>
            </CardContent>
          </Card>
        )}

        {/* Tabs */}
        <Tabs 
          value={activeTab} 
          onValueChange={(value) => setActiveTab(value as typeof activeTab)} 
          className="space-y-6"
          data-tabs-root
        >
          <TabsList className="grid w-full grid-cols-4">
            <TabsTrigger value="preview" className="flex items-center gap-2">
              <FileText className="h-4 w-4" />
              Preview
            </TabsTrigger>
            <TabsTrigger 
              value="cleaned" 
              className={`flex items-center gap-2 transition-all duration-300 ${
                highlightedTab === 'cleaned' ? 'ring-2 ring-green-500 bg-green-50 text-green-800' : ''
              }`}
            >
              <CheckCircle className="h-4 w-4" />
              Cleaned
            </TabsTrigger>
            <TabsTrigger 
              value="metadata" 
              className={`flex items-center gap-2 transition-all duration-300 ${
                highlightedTab === 'metadata' ? 'ring-2 ring-blue-500 bg-blue-50 text-blue-800' : ''
              }`}
            >
              <Database className="h-4 w-4" />
              Metadata
            </TabsTrigger>
            <TabsTrigger value="activity" className="flex items-center gap-2">
              <Activity className="h-4 w-4" />
              Activity
            </TabsTrigger>
          </TabsList>

          <TabsContent value="preview" className="space-y-6">
            {document.markdown ? (
              <MarkdownPreview 
                markdown={document.markdown}
                filename={document.originalFilename}
              />
            ) : (
              <Card>
                <CardContent className="flex flex-col items-center justify-center py-12">
                  <FileText className="h-12 w-12 text-muted-foreground mb-4" />
                  <h3 className="text-lg font-medium mb-2">
                    {processing.isParsing ? "Processing Document..." : "Content Not Available"}
                  </h3>
                  <p className="text-muted-foreground text-center max-w-md">
                    {processing.isParsing 
                      ? "Your document is being processed. This may take a few minutes."
                      : "The document content is not yet available. Please wait for processing to complete."
                    }
                  </p>
                  {processing.isParsing && (
                    <div className="mt-4 flex items-center gap-2 text-sm text-muted-foreground">
                      <div className="animate-spin rounded-full h-4 w-4 border-b-2 border-primary" />
                      Processing...
                    </div>
                  )}
                </CardContent>
              </Card>
            )}
          </TabsContent>

          <TabsContent value="cleaned" className="space-y-6">
            {document.markdownCleaned ? (
              <MarkdownPreview 
                markdown={document.markdownCleaned}
                filename={document.originalFilename}
              />
            ) : document.markdown ? (
              <Card>
                <CardContent className="flex flex-col items-center justify-center py-12">
                  <CheckCircle className="h-12 w-12 text-muted-foreground mb-4" />
                  <h3 className="text-lg font-medium mb-2">Cleaned Version Not Available</h3>
                  <p className="text-muted-foreground text-center max-w-md">
                    This document was processed before the cleaning feature was implemented. 
                    The cleaned version will be available for newly uploaded documents.
                  </p>
                </CardContent>
              </Card>
            ) : (
              <Card>
                <CardContent className="flex flex-col items-center justify-center py-12">
                  <FileText className="h-12 w-12 text-muted-foreground mb-4" />
                  <h3 className="text-lg font-medium mb-2">
                    {processing.isParsing ? "Processing Document..." : "Content Not Available"}
                  </h3>
                  <p className="text-muted-foreground text-center max-w-md">
                    {processing.isParsing 
                      ? "Your document is being processed and cleaned. This may take a few minutes."
                      : "The document content is not yet available. Please wait for processing to complete."
                    }
                  </p>
                  {processing.isParsing && (
                    <div className="mt-4 flex items-center gap-2 text-sm text-muted-foreground">
                      <div className="animate-spin rounded-full h-4 w-4 border-b-2 border-primary" />
                      Processing...
                    </div>
                  )}
                </CardContent>
              </Card>
            )}
          </TabsContent>

          <TabsContent value="metadata" className="space-y-6">
            {document.materialTypes || document.documentType || document.title ? (
              <MetadataCard 
                metadata={{
                  material_types: document.materialTypes ? JSON.parse(document.materialTypes) : [],
                  document_type: document.documentType as 'study' | 'overview' | 'guideline' | 'news' | 'other',
                  title: document.title || '',
                  year: document.year,
                  relevant_segments: document.relevantSegments ? JSON.parse(document.relevantSegments) : [],
                  topics: document.topics ? JSON.parse(document.topics) : [],
                  is_core_reference: document.isCoreReference
                }}
                onEdit={() => {/* TODO: Implement edit */}}
              />
            ) : (
              <Card>
                <CardContent className="flex flex-col items-center justify-center py-12">
                  <Database className="h-12 w-12 text-muted-foreground mb-4" />
                  <h3 className="text-lg font-medium mb-2">No Metadata Available</h3>
                  <p className="text-muted-foreground text-center max-w-md mb-4">
                    Metadata has not been extracted yet. Click &quot;Extract Metadata&quot; to analyze this document with AI.
                  </p>
                  <Button 
                    onClick={handleExtractMetadata}
                    disabled={processing.isExtractingMetadata || !document.markdown}
                    className="flex items-center gap-2"
                  >
                    <Bot className="h-4 w-4" />
                    Extract Metadata
                  </Button>
                </CardContent>
              </Card>
            )}
          </TabsContent>

          <TabsContent value="activity" className="space-y-6">
            <ActivityTimeline 
              document={document}
            />
          </TabsContent>
        </Tabs>
      </div>
    </div>
  );
}