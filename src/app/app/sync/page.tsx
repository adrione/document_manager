'use client';

import React, { useState, useEffect } from 'react';
import { useRouter } from 'next/navigation';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Progress } from '@/components/ui/progress';
import { 
  ArrowLeft, 
  RefreshCw, 
  Database, 
  CheckCircle, 
  XCircle, 
  Clock, 
  AlertTriangle,
  Loader2,
  FileText,
  ChevronDown,
  ChevronUp
} from 'lucide-react';
import { useToast } from '@/hooks/use-toast';

interface SyncResponse {
  success: boolean;
  totalDocuments: number;
  processedDocuments: number;
  failedDocuments: number;
  totalChunks: number;
  errors: Array<{
    documentId: string;
    filename: string;
    error: string;
  }>;
  processingTime: number;
  message?: string;
}

type SyncStatus = 'idle' | 'syncing' | 'completed' | 'error';

export default function SyncPage() {
  const router = useRouter();
  const { toast } = useToast();
  const [syncStatus, setSyncStatus] = useState<SyncStatus>('idle');
  const [syncResults, setSyncResults] = useState<SyncResponse | null>(null);
  const [showConfirmDialog, setShowConfirmDialog] = useState(false);
  const [showErrorDetails, setShowErrorDetails] = useState(false);
  const [syncProgress, setSyncProgress] = useState('');
  const [progressPercentage, setProgressPercentage] = useState(0);
  const [isRecreating, setIsRecreating] = useState(false);
  const [isResettingFlags, setIsResettingFlags] = useState(false);

  const handleBackToDashboard = () => {
    router.push('/app');
  };

  const handleStartSync = () => {
    setShowConfirmDialog(true);
  };

  const handleConfirmSync = async () => {
    setShowConfirmDialog(false);
    setSyncStatus('syncing');
    setSyncResults(null);
    setSyncProgress('Initializing sync...');
    setProgressPercentage(0);

    try {
      const response = await fetch('/api/qdrant/sync', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
      });

      if (response.status === 401) {
        toast({
          title: "Authentication required",
          description: "Please log in to sync documents.",
          variant: "destructive"
        });
        router.push('/login');
        return;
      }

      const result: SyncResponse = await response.json();
      setSyncResults(result);

      if (result.success) {
        setSyncStatus('completed');
        setProgressPercentage(100);
        toast({
          title: "Sync completed successfully",
          description: `Processed ${result.processedDocuments} documents in ${(result.processingTime / 1000).toFixed(1)}s`,
        });
      } else {
        setSyncStatus('error');
        setProgressPercentage(100);
        toast({
          title: "Sync completed with errors",
          description: result.message || "Some documents failed to sync",
          variant: "destructive"
        });
      }

    } catch (error) {
      console.error('Sync error:', error);
      setSyncStatus('error');
      toast({
        title: "Sync failed",
        description: error instanceof Error ? error.message : 'An unexpected error occurred',
        variant: "destructive"
      });
    }
  };

  const handleCancelConfirm = () => {
    setShowConfirmDialog(false);
  };

  const handleRetrySync = () => {
    handleConfirmSync();
  };

  const resetSync = () => {
    setSyncStatus('idle');
    setSyncResults(null);
    setSyncProgress('');
    setProgressPercentage(0);
    setShowErrorDetails(false);
  };

  // Simulate progress updates during sync (in real implementation, this could be from WebSocket or polling)
  useEffect(() => {
    let progressInterval: NodeJS.Timeout;
    
    if (syncStatus === 'syncing') {
      const progressMessages = [
        'Initializing sync...',
        'Connecting to Qdrant...',
        'Fetching documents to sync...',
        'Processing documents...',
        'Validating document metadata...',
        'Creating vector embeddings...',
        'Upserting to Qdrant...',
        'Finalizing sync...'
      ];
      
      let messageIndex = 0;
      progressInterval = setInterval(() => {
        if (messageIndex < progressMessages.length - 1) {
          messageIndex++;
          setSyncProgress(progressMessages[messageIndex]);
          // Update progress percentage based on steps
          const progressPercent = Math.round(((messageIndex + 1) / progressMessages.length) * 80); // Max 80% for simulation
          setProgressPercentage(progressPercent);
        }
      }, 2000);
    }

    return () => {
      if (progressInterval) {
        clearInterval(progressInterval);
      }
    };
  }, [syncStatus]);

  const getStatusIcon = () => {
    switch (syncStatus) {
      case 'syncing':
        return <Loader2 className="h-5 w-5 animate-spin text-blue-500" />;
      case 'completed':
        return syncResults?.failedDocuments === 0 
          ? <CheckCircle className="h-5 w-5 text-green-500" />
          : <AlertTriangle className="h-5 w-5 text-yellow-500" />;
      case 'error':
        return <XCircle className="h-5 w-5 text-red-500" />;
      default:
        return <Database className="h-5 w-5 text-muted-foreground" />;
    }
  };

  const getStatusText = () => {
    switch (syncStatus) {
      case 'syncing':
        return 'Syncing in progress...';
      case 'completed':
        return syncResults?.failedDocuments === 0 
          ? 'Sync completed successfully'
          : 'Sync completed with warnings';
      case 'error':
        return 'Sync failed';
      default:
        return 'Ready to sync';
    }
  };

  return (
    <div className="min-h-screen bg-background">
      <div className="container max-w-4xl mx-auto p-6">
        {/* Header */}
        <div className="flex items-center gap-4 mb-6">
          <Button 
            variant="ghost" 
            size="sm" 
            onClick={handleBackToDashboard}
            className="flex items-center gap-2"
          >
            <ArrowLeft className="h-4 w-4" />
            Back to Dashboard
          </Button>
          <div className="flex-1">
            <h1 className="text-3xl font-bold tracking-tight">Sync with Qdrant</h1>
            <p className="text-muted-foreground">
              Synchronize your processed documents with the Qdrant vector database for advanced search and retrieval.
            </p>
          </div>
        </div>

        {/* Sync Status Card */}
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-3">
              {getStatusIcon()}
              {getStatusText()}
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-4">
            {/* Sync Button */}
            <div className="flex items-center justify-between">
              <div>
                <p className="font-medium">Vector Database Synchronization</p>
                <p className="text-sm text-muted-foreground">
                  Sync documents with metadata to enable semantic search capabilities
                </p>
              </div>
              <div className="flex gap-2">
                {syncStatus === 'idle' && (
                  <Button onClick={handleStartSync} className="flex items-center gap-2">
                    <Database className="h-4 w-4" />
                    Sync with Qdrant
                  </Button>
                )}
                {syncStatus === 'syncing' && (
                  <Button disabled className="flex items-center gap-2">
                    <Loader2 className="h-4 w-4 animate-spin" />
                    Syncing...
                  </Button>
                )}
                {(syncStatus === 'completed' || syncStatus === 'error') && (
                  <div className="flex gap-2">
                    <Button variant="outline" onClick={resetSync}>
                      Reset
                    </Button>
                    <Button onClick={handleRetrySync} className="flex items-center gap-2">
                      <RefreshCw className="h-4 w-4" />
                      Sync Again
                    </Button>
                  </div>
                )}
              </div>
            </div>

            {/* Progress Display */}
            {syncStatus === 'syncing' && (
              <div className="bg-muted rounded-lg p-4 space-y-3">
                <div className="flex items-center gap-3">
                  <Loader2 className="h-4 w-4 animate-spin text-primary" />
                  <div className="flex-1">
                    <p className="font-medium">{syncProgress}</p>
                    <p className="text-sm text-muted-foreground">
                      Please wait while we process your documents...
                    </p>
                  </div>
                  <div className="text-sm text-muted-foreground font-medium">
                    {progressPercentage}%
                  </div>
                </div>
                <Progress value={progressPercentage} className="h-2" />
              </div>
            )}

            {/* Results Display */}
            {syncResults && (syncStatus === 'completed' || syncStatus === 'error') && (
              <div className="bg-muted rounded-lg p-4 space-y-4">
                <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
                  <div className="text-center">
                    <div className="text-2xl font-bold text-blue-600">
                      {syncResults.totalDocuments}
                    </div>
                    <div className="text-sm text-muted-foreground">Total Documents</div>
                  </div>
                  <div className="text-center">
                    <div className="text-2xl font-bold text-green-600">
                      {syncResults.processedDocuments}
                    </div>
                    <div className="text-sm text-muted-foreground">Processed</div>
                  </div>
                  <div className="text-center">
                    <div className="text-2xl font-bold text-red-600">
                      {syncResults.failedDocuments}
                    </div>
                    <div className="text-sm text-muted-foreground">Failed</div>
                  </div>
                  <div className="text-center">
                    <div className="text-2xl font-bold text-purple-600">
                      {syncResults.totalChunks}
                    </div>
                    <div className="text-sm text-muted-foreground">Vector Chunks</div>
                  </div>
                </div>

                <div className="flex items-center justify-between text-sm text-muted-foreground">
                  <span>Processing time: {(syncResults.processingTime / 1000).toFixed(1)}s</span>
                  {syncResults.message && (
                    <Badge variant={syncResults.success ? "default" : "destructive"}>
                      {syncResults.success ? "Success" : "Error"}
                    </Badge>
                  )}
                </div>

                {syncResults.message && (
                  <div className="p-3 bg-background rounded border">
                    <p className="text-sm">{syncResults.message}</p>
                  </div>
                )}

                {/* Error Details */}
                {syncResults.errors.length > 0 && (
                  <div>
                    <Button
                      variant="ghost"
                      size="sm"
                      onClick={() => setShowErrorDetails(!showErrorDetails)}
                      className="flex items-center gap-2"
                    >
                      <AlertTriangle className="h-4 w-4 text-yellow-500" />
                      View Error Details ({syncResults.errors.length})
                      {showErrorDetails ? <ChevronUp className="h-4 w-4" /> : <ChevronDown className="h-4 w-4" />}
                    </Button>

                    {showErrorDetails && (
                      <div className="mt-2 space-y-2">
                        {syncResults.errors.map((error, index) => (
                          <div key={index} className="p-3 bg-red-50 dark:bg-red-950/20 rounded border border-red-200 dark:border-red-800">
                            <div className="flex items-start gap-2">
                              <FileText className="h-4 w-4 text-red-500 mt-0.5" />
                              <div className="flex-1">
                                <p className="font-medium text-red-700 dark:text-red-300">
                                  {error.filename}
                                </p>
                                <p className="text-sm text-red-600 dark:text-red-400">
                                  {error.error}
                                </p>
                              </div>
                            </div>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                )}
              </div>
            )}

            {/* Reset Sync Flags Section */}
            <div className="pt-6 mt-6 border-t">
              <div className="mb-3">
                <p className="font-medium">Reset Sync Flags</p>
                <p className="text-sm text-muted-foreground">
                  Reset all document sync flags to force a complete re-sync. This doesn&apos;t delete vector data, just marks all documents as not synced.
                </p>
              </div>
              <Button 
                variant="outline"
                disabled={isResettingFlags}
                onClick={async () => {
                  if (isResettingFlags) return;
                  
                  if (!confirm('Reset all document sync flags? This will mark all documents as not synced, allowing them to be synced again.')) {
                    return;
                  }
                  
                  setIsResettingFlags(true);
                  
                  try {
                    toast({
                      title: "Resetting sync flags...",
                      description: "Please wait while we reset all document sync flags."
                    });

                    const response = await fetch('/api/qdrant/reset-flags', {
                      method: 'POST',
                    });
                    
                    if (!response.ok) {
                      const errorData = await response.json().catch(() => ({}));
                      throw new Error(errorData.error || `HTTP ${response.status}: ${response.statusText}`);
                    }
                    
                    const data = await response.json();
                    
                    toast({
                      title: "✅ Sync Flags Reset",
                      description: `Reset ${data.count} document(s). You can now sync them again.`,
                      duration: 5000,
                    });
                  } catch (error) {
                    console.error('Reset flags error:', error);
                    
                    const errorMessage = error instanceof Error ? error.message : 'Unknown error occurred';
                    toast({
                      title: "❌ Reset Failed",
                      description: `Failed to reset sync flags: ${errorMessage}`,
                      variant: "destructive",
                      duration: 8000
                    });
                  } finally {
                    setIsResettingFlags(false);
                  }
                }}
                className="w-full"
              >
                <RefreshCw className={`h-4 w-4 mr-2 ${isResettingFlags ? 'animate-spin' : ''}`} />
                {isResettingFlags ? 'Resetting Flags...' : 'Reset All Sync Flags'}
              </Button>
            </div>

            {/* Recreate Collection Section */}
            <div className="pt-6 mt-6 border-t">
              <div className="mb-3">
                <p className="font-medium text-destructive">⚠️ Advanced: Recreate Vector Collection</p>
                <p className="text-sm text-muted-foreground">
                  Only use this if you need to reset the entire vector database with new model configuration. This will DELETE all existing vector data.
                </p>
              </div>
              <Button 
                variant="destructive"
                disabled={isRecreating}
                onClick={async () => {
                  if (isRecreating) return;
                  
                  if (!confirm('⚠️ WARNING: This will DELETE ALL existing vector data and recreate the collection with updated configuration.\n\nAre you sure you want to continue?')) {
                    return;
                  }
                  
                  setIsRecreating(true);
                  
                  try {
                    toast({
                      title: "Recreating collection...",
                      description: "Please wait while we recreate the Qdrant collection."
                    });

                    const response = await fetch('/api/qdrant/recreate', {
                      method: 'POST',
                    });
                    
                    if (!response.ok) {
                      const errorData = await response.json().catch(() => ({}));
                      throw new Error(errorData.details || `HTTP ${response.status}: ${response.statusText}`);
                    }
                    
                    await response.json();
                    
                    toast({
                      title: "✅ Collection Recreated Successfully",
                      description: `Collection recreated with mixedbread-ai/mxbai-embed-large-v1 (1024 dims). You can now sync your documents.`,
                      duration: 5000,
                    });
                  } catch (error) {
                    console.error('Recreate collection error:', error);
                    
                    const errorMessage = error instanceof Error ? error.message : 'Unknown error occurred';
                    toast({
                      title: "❌ Recreate Failed",
                      description: `Failed to recreate collection: ${errorMessage}`,
                      variant: "destructive",
                      duration: 8000
                    });
                  } finally {
                    setIsRecreating(false);
                  }
                }}
                className="w-full"
              >
                <Database className={`h-4 w-4 mr-2 ${isRecreating ? 'animate-pulse' : ''}`} />
                {isRecreating ? 'Recreating Collection...' : 'Recreate Collection'}
              </Button>
            </div>
          </CardContent>
        </Card>

        {/* Confirmation Dialog */}
        {showConfirmDialog && (
          <div className="fixed inset-0 bg-black bg-opacity-50 flex items-center justify-center z-50">
            <Card className="w-full max-w-md mx-4">
              <CardHeader>
                <CardTitle className="flex items-center gap-2">
                  <Database className="h-5 w-5" />
                  Confirm Qdrant Sync
                </CardTitle>
              </CardHeader>
              <CardContent className="space-y-4">
                <p className="text-muted-foreground">
                  This will sync all processed documents with metadata to the Qdrant vector database. 
                  This process may take several minutes depending on the number of documents.
                </p>
                <div className="flex justify-end gap-2">
                  <Button variant="outline" onClick={handleCancelConfirm}>
                    Cancel
                  </Button>
                  <Button onClick={handleConfirmSync}>
                    Start Sync
                  </Button>
                </div>
              </CardContent>
            </Card>
          </div>
        )}

      </div>
    </div>
  );
}