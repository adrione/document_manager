'use client';

import React, { useState } from 'react';
import { UploadBox } from '@/components/UploadBox';
import { MarkdownPreview } from '@/components/MarkdownPreview';
import { MetadataCard } from '@/components/MetadataCard';
import { MetadataForm } from '@/components/MetadataForm';
import { DriveStatus } from '@/components/DriveStatus';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { 
  Upload, 
  FileText, 
  Database, 
  Activity,
  Download,
  AlertCircle,
  CheckCircle,
  Clock,
  Bot
} from 'lucide-react';
import { useToast } from '@/hooks/use-toast';
import type { Metadata, ParseResponse, ParseAsyncResponse, JobStatusResponse, SaveMdResponse, ExtractMetadataResponse } from '@/lib/schemas';

// Create simple Tabs components
const TabsComponent = ({ value, onValueChange, children, className }: {
  value: string;
  onValueChange: (value: string) => void;
  children: React.ReactNode;
  className?: string;
}) => (
  <div className={className}>
    {children}
  </div>
);

const TabsListComponent = ({ children, className }: {
  children: React.ReactNode;
  className?: string;
}) => (
  <div className={`inline-flex h-10 items-center justify-center rounded-md bg-muted p-1 text-muted-foreground ${className || ''}`}>
    {children}
  </div>
);

const TabsTriggerComponent = ({ value, children, active, onClick }: {
  value: string;
  children: React.ReactNode;
  active: boolean;
  onClick: () => void;
}) => (
  <button
    onClick={onClick}
    className={`inline-flex items-center justify-center whitespace-nowrap rounded-sm px-3 py-1.5 text-sm font-medium ring-offset-background transition-all focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 disabled:pointer-events-none disabled:opacity-50 ${
      active 
        ? 'bg-background text-foreground shadow-sm'
        : 'hover:bg-background/50'
    }`}
  >
    {children}
  </button>
);

const TabsContentComponent = ({ value, activeValue, children }: {
  value: string;
  activeValue: string;
  children: React.ReactNode;
}) => (
  <div className={`mt-4 ${value === activeValue ? 'block' : 'hidden'}`}>
    {children}
  </div>
);

interface ProcessingState {
  isUploading: boolean;
  isParsing: boolean;
  isSaving: boolean;
  isExtracting: boolean;
}

interface DocumentData {
  file: File | null;
  base64: string;
  markdown: string;
  metadata: Metadata | null;
  parseStats: {
    tokens: number;
    costEstimate: number;
  } | null;
  driveInfo: {
    fileId: string;
    webViewLink: string;
  } | null;
  jobId: string | null;
  jobStatus: 'PENDING' | 'SUCCESS' | 'ERROR' | null;
}

export default function HomePage() {
  const { toast } = useToast();
  const [activeTab, setActiveTab] = useState('preview');
  const [isEditingMetadata, setIsEditingMetadata] = useState(false);
  
  const [processing, setProcessing] = useState<ProcessingState>({
    isUploading: false,
    isParsing: false,
    isSaving: false,
    isExtracting: false
  });

  const [currentDocument, setCurrentDocument] = useState<DocumentData>({
    file: null,
    base64: '',
    markdown: '',
    metadata: null,
    parseStats: null,
    driveInfo: null,
    jobId: null,
    jobStatus: null
  });

  // Job status polling
  const pollJobStatus = async (jobId: string) => {
    const maxAttempts = 30; // 5 minutes max (10 seconds interval)
    let attempts = 0;

    const poll = async (): Promise<void> => {
      if (attempts >= maxAttempts) {
        setProcessing(prev => ({ ...prev, isParsing: false }));
        toast({
          title: "Processing timeout",
          description: "Document processing is taking longer than expected. Please try again.",
          variant: "destructive"
        });
        return;
      }

      try {
        const response = await fetch(`/api/job-status/${jobId}`);
        
        if (!response.ok) {
          throw new Error('Failed to check job status');
        }

        const result: JobStatusResponse = await response.json();
        
        setCurrentDocument(prev => ({
          ...prev,
          jobStatus: result.status
        }));

        if (result.status === 'SUCCESS' && result.markdown) {
          // Job completed successfully
          setCurrentDocument(prev => ({
            ...prev,
            markdown: result.markdown!,
            parseStats: {
              tokens: result.tokens || 0,
              costEstimate: result.costEstimate || 0
            },
            jobStatus: 'SUCCESS'
          }));

          setProcessing(prev => ({ ...prev, isParsing: false }));
          
          toast({
            title: "Document parsed successfully",
            description: `Processed ${result.tokens || 0} tokens. Ready for metadata extraction.`
          });

          setActiveTab('preview');
          return;
        }

        if (result.status === 'ERROR') {
          // Job failed
          setProcessing(prev => ({ ...prev, isParsing: false }));
          
          toast({
            title: "Parsing failed",
            description: result.error || 'Document processing failed',
            variant: "destructive"
          });
          return;
        }

        // Still pending, continue polling
        attempts++;
        setTimeout(poll, 10000); // Poll every 10 seconds

      } catch (error) {
        console.error('Job status polling error:', error);
        attempts++;
        if (attempts < maxAttempts) {
          setTimeout(poll, 10000);
        } else {
          setProcessing(prev => ({ ...prev, isParsing: false }));
          toast({
            title: "Status check failed",
            description: "Unable to check processing status. Please try again.",
            variant: "destructive"
          });
        }
      }
    };

    // Start polling after 5 seconds
    setTimeout(poll, 5000);
  };

  // File upload and parsing
  const handleFileSelect = async (file: File, base64: string) => {
    setProcessing(prev => ({ ...prev, isUploading: true, isParsing: true }));
    setCurrentDocument({
      file,
      base64,
      markdown: '',
      metadata: null,
      parseStats: null,
      driveInfo: null,
      jobId: null,
      jobStatus: null
    });

    try {
      const response = await fetch('/api/parse', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          file: base64,
          filename: file.name
        })
      });

      if (!response.ok) {
        const errorText = await response.text();
        console.error('Parse API error:', response.status, errorText);
        let errorMessage = 'Failed to parse document';
        
        try {
          const error = JSON.parse(errorText);
          errorMessage = error.error || errorMessage;
        } catch {
          errorMessage = `Server error (${response.status}): ${errorText.substring(0, 100)}`;
        }
        
        throw new Error(errorMessage);
      }

      const result: ParseResponse | ParseAsyncResponse = await response.json();
      
      // Check if this is an async response
      if ('jobId' in result) {
        // Async processing
        setCurrentDocument(prev => ({
          ...prev,
          jobId: result.jobId,
          jobStatus: result.status
        }));

        toast({
          title: "Document uploaded",
          description: "Your document is being processed. Please wait..."
        });

        // Start polling for job completion
        pollJobStatus(result.jobId);
      } else {
        // Immediate processing (fallback)
        setCurrentDocument(prev => ({
          ...prev,
          markdown: result.markdown,
          parseStats: {
            tokens: result.tokens,
            costEstimate: result.costEstimate
          }
        }));

        toast({
          title: "Document parsed successfully",
          description: `Processed ${result.tokens} tokens. Ready for metadata extraction.`
        });

        setActiveTab('preview');
        setProcessing(prev => ({ ...prev, isParsing: false }));
      }

    } catch (error) {
      console.error('Parse error:', error);
      toast({
        title: "Parsing failed",
        description: error instanceof Error ? error.message : 'An unexpected error occurred',
        variant: "destructive"
      });
    } finally {
      setProcessing(prev => ({ ...prev, isUploading: false, isParsing: false }));
    }
  };

  // Save to Google Drive
  const handleSaveToGoogleDrive = async () => {
    if (!currentDocument.markdown) {
      toast({
        title: "No content to save",
        description: "Please upload and parse a document first.",
        variant: "destructive"
      });
      return;
    }

    setProcessing(prev => ({ ...prev, isSaving: true }));

    try {
      const response = await fetch('/api/save-md', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          markdown: currentDocument.markdown,
          filename: currentDocument.file?.name || 'document'
        })
      });

      if (!response.ok) {
        const error = await response.json();
        throw new Error(error.error || 'Failed to save to Google Drive');
      }

      const result: SaveMdResponse = await response.json();
      
      setCurrentDocument(prev => ({
        ...prev,
        driveInfo: {
          fileId: result.driveFileId,
          webViewLink: result.driveWebViewLink
        }
      }));

      toast({
        title: "Saved to Google Drive",
        description: "Document has been successfully backed up to your Google Drive."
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

  // Extract metadata
  const handleExtractMetadata = async () => {
    if (!currentDocument.markdown) {
      toast({
        title: "No content to analyze",
        description: "Please upload and parse a document first.",
        variant: "destructive"
      });
      return;
    }

    setProcessing(prev => ({ ...prev, isExtracting: true }));

    try {
      const response = await fetch('/api/extract-metadata', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          markdown: currentDocument.markdown
        })
      });

      if (!response.ok) {
        const error = await response.json();
        throw new Error(error.error || 'Failed to extract metadata');
      }

      const result: ExtractMetadataResponse = await response.json();
      
      if (result.success && result.metadata) {
        setCurrentDocument(prev => ({
          ...prev,
          metadata: result.metadata
        }));

        toast({
          title: "Metadata extracted",
          description: "AI has successfully analyzed the document and extracted metadata."
        });

        setActiveTab('metadata');
      } else {
        throw new Error(result.errors?.join(', ') || 'Failed to extract metadata');
      }

    } catch (error) {
      console.error('Metadata extraction error:', error);
      toast({
        title: "Metadata extraction failed",
        description: error instanceof Error ? error.message : 'An unexpected error occurred',
        variant: "destructive"
      });
    } finally {
      setProcessing(prev => ({ ...prev, isExtracting: false }));
    }
  };

  // Save edited metadata
  const handleSaveMetadata = (metadata: Metadata) => {
    setCurrentDocument(prev => ({
      ...prev,
      metadata
    }));
    setIsEditingMetadata(false);
    
    toast({
      title: "Metadata updated",
      description: "Document metadata has been successfully updated."
    });
  };

  const getDriveStatus = () => {
    if (processing.isSaving) return 'saving';
    if (currentDocument.driveInfo) return 'saved';
    return 'idle';
  };

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="space-y-2">
        <h1 className="text-3xl font-bold tracking-tight">Document Manager</h1>
        <p className="text-muted-foreground">
          Upload PDF documents, extract content with AI, and manage metadata with Google Drive backup.
        </p>
      </div>

      {/* Upload Section */}
      {!currentDocument.markdown && (
        <div className="space-y-4">
          <UploadBox 
            onFileSelect={handleFileSelect}
            isLoading={processing.isUploading || processing.isParsing}
          />
          
          {/* Job Status Display */}
          {currentDocument.jobId && processing.isParsing && (
            <Card>
              <CardContent className="p-4">
                <div className="flex items-center gap-3">
                  <div className="animate-spin rounded-full h-6 w-6 border-b-2 border-primary" />
                  <div>
                    <p className="font-medium">Processing document...</p>
                    <p className="text-sm text-muted-foreground">
                      Job ID: {currentDocument.jobId} • Status: {currentDocument.jobStatus || 'PENDING'}
                    </p>
                  </div>
                </div>
              </CardContent>
            </Card>
          )}
        </div>
      )}

      {/* Main Content */}
      {currentDocument.markdown && (
        <div className="space-y-6">
          {/* Document Info Card */}
          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2">
                <FileText className="h-5 w-5" />
                {currentDocument.file?.name || 'Document'}
              </CardTitle>
            </CardHeader>
            <CardContent>
              <div className="flex flex-wrap gap-4 text-sm">
                <div className="flex items-center gap-2">
                  <span className="text-muted-foreground">Size:</span>
                  <span>{((currentDocument.file?.size || 0) / 1024 / 1024).toFixed(2)} MB</span>
                </div>
                {currentDocument.parseStats && (
                  <>
                    <div className="flex items-center gap-2">
                      <span className="text-muted-foreground">Tokens:</span>
                      <span>{currentDocument.parseStats.tokens.toLocaleString()}</span>
                    </div>
                    <div className="flex items-center gap-2">
                      <span className="text-muted-foreground">Cost:</span>
                      <span>${currentDocument.parseStats.costEstimate.toFixed(4)}</span>
                    </div>
                  </>
                )}
              </div>
            </CardContent>
          </Card>

          {/* Action Buttons */}
          <div className="flex flex-wrap gap-3">
            <Button
              onClick={() => {
                setCurrentDocument({
                  file: null,
                  base64: '',
                  markdown: '',
                  metadata: null,
                  parseStats: null,
                  driveInfo: null,
                  jobId: null,
                  jobStatus: null
                });
                setActiveTab('preview');
              }}
              variant="outline"
              className="flex items-center gap-2"
            >
              <Upload className="h-4 w-4" />
              Upload New Document
            </Button>

            <Button
              onClick={handleSaveToGoogleDrive}
              disabled={processing.isSaving || !!currentDocument.driveInfo}
              variant="outline"
              className="flex items-center gap-2"
            >
              {processing.isSaving ? (
                <Clock className="h-4 w-4 animate-pulse" />
              ) : currentDocument.driveInfo ? (
                <CheckCircle className="h-4 w-4" />
              ) : (
                <Download className="h-4 w-4" />
              )}
              {processing.isSaving ? 'Saving...' : currentDocument.driveInfo ? 'Saved' : 'Save to Drive'}
            </Button>

            <Button
              onClick={handleExtractMetadata}
              disabled={processing.isExtracting || !!currentDocument.metadata}
              className="flex items-center gap-2"
            >
              {processing.isExtracting ? (
                <Clock className="h-4 w-4 animate-pulse" />
              ) : currentDocument.metadata ? (
                <CheckCircle className="h-4 w-4" />
              ) : (
                <Bot className="h-4 w-4" />
              )}
              {processing.isExtracting ? 'Extracting...' : currentDocument.metadata ? 'Extracted' : 'Extract Metadata'}
            </Button>
          </div>

          {/* Tabs */}
          <TabsComponent value={activeTab} onValueChange={setActiveTab}>
            <TabsListComponent>
              <TabsTriggerComponent
                value="preview"
                active={activeTab === 'preview'}
                onClick={() => setActiveTab('preview')}
              >
                <FileText className="h-4 w-4 mr-2" />
                Preview
              </TabsTriggerComponent>
              <TabsTriggerComponent
                value="metadata"
                active={activeTab === 'metadata'}
                onClick={() => setActiveTab('metadata')}
              >
                <Database className="h-4 w-4 mr-2" />
                Metadata
                {currentDocument.metadata && (
                  <CheckCircle className="h-3 w-3 ml-1 text-green-600" />
                )}
              </TabsTriggerComponent>
              <TabsTriggerComponent
                value="activity"
                active={activeTab === 'activity'}
                onClick={() => setActiveTab('activity')}
              >
                <Activity className="h-4 w-4 mr-2" />
                Activity
              </TabsTriggerComponent>
            </TabsListComponent>

            <TabsContentComponent value="preview" activeValue={activeTab}>
              <MarkdownPreview 
                markdown={currentDocument.markdown}
                title={currentDocument.metadata?.title || currentDocument.file?.name}
                filename={currentDocument.file?.name?.replace('.pdf', '')}
              />
            </TabsContentComponent>

            <TabsContentComponent value="metadata" activeValue={activeTab}>
              <div className="space-y-4">
                {currentDocument.metadata ? (
                  isEditingMetadata ? (
                    <MetadataForm
                      metadata={currentDocument.metadata}
                      onSave={handleSaveMetadata}
                      onCancel={() => setIsEditingMetadata(false)}
                    />
                  ) : (
                    <MetadataCard
                      metadata={currentDocument.metadata}
                      onEdit={() => setIsEditingMetadata(true)}
                      onDownload={() => {
                        const blob = new Blob([JSON.stringify(currentDocument.metadata, null, 2)], { type: 'application/json' });
                        const url = URL.createObjectURL(blob);
                        const a = document.createElement('a');
                        a.href = url;
                        a.download = `${currentDocument.file?.name || 'document'}-metadata.json`;
                        a.click();
                        URL.revokeObjectURL(url);
                      }}
                    />
                  )
                ) : (
                  <Card>
                    <CardContent className="text-center py-8">
                      <Bot className="h-12 w-12 text-muted-foreground mx-auto mb-4" />
                      <p className="text-lg font-medium mb-2">No metadata extracted</p>
                      <p className="text-muted-foreground mb-4">
                        Use AI to analyze your document and extract structured metadata.
                      </p>
                      <Button onClick={handleExtractMetadata} disabled={processing.isExtracting}>
                        {processing.isExtracting ? (
                          <>
                            <Clock className="h-4 w-4 mr-2 animate-pulse" />
                            Extracting...
                          </>
                        ) : (
                          <>
                            <Bot className="h-4 w-4 mr-2" />
                            Extract Metadata
                          </>
                        )}
                      </Button>
                    </CardContent>
                  </Card>
                )}
              </div>
            </TabsContentComponent>

            <TabsContentComponent value="activity" activeValue={activeTab}>
              <DriveStatus
                status={getDriveStatus()}
                driveFileId={currentDocument.driveInfo?.fileId}
                driveWebViewLink={currentDocument.driveInfo?.webViewLink}
                onSave={handleSaveToGoogleDrive}
                showSaveButton={!currentDocument.driveInfo}
              />
            </TabsContentComponent>
          </TabsComponent>
        </div>
      )}
    </div>
  );
}