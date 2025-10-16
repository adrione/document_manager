'use client';

import React from 'react';
import { useRouter } from 'next/navigation';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { ArrowLeft, Upload, RefreshCw } from 'lucide-react';
import { useToast } from '@/hooks/use-toast';
import { Toaster } from '@/components/ui/toaster';

export default function QdrantSyncPage() {
  const router = useRouter();
  const { toast } = useToast();
  const [isResetting, setIsResetting] = React.useState(false);

  const handleBackToDashboard = () => {
    router.push('/app');
  };

  return (
    <div className="min-h-screen bg-background">
      <div className="container max-w-4xl mx-auto p-6">
        {/* Header */}
        <div className="flex items-center gap-4 mb-8">
          <Button 
            variant="outline" 
            onClick={handleBackToDashboard}
            className="flex items-center gap-2"
          >
            <ArrowLeft className="h-4 w-4" />
            Back to Dashboard
          </Button>
          <div className="flex-1">
            <h1 className="text-3xl font-bold tracking-tight">Qdrant Sync Management</h1>
            <p className="text-muted-foreground">
              Manage document synchronization with the Qdrant vector database for semantic search.
            </p>
          </div>
        </div>

        {/* Qdrant Sync Actions Section */}
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <Upload className="h-5 w-5" />
              Qdrant Sync Actions
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {/* Sync with Qdrant Button */}
              <Button 
                onClick={async () => {
                  try {
                    const response = await fetch('/api/qdrant/sync', {
                      method: 'POST',
                    });
                    
                    if (response.status === 401) {
                      toast({
                        title: "Authentication required",
                        description: "Please log in to sync documents.",
                        variant: "destructive"
                      });
                      return;
                    }
                    
                    const result = await response.json();
                    
                    if (result.success) {
                      toast({
                        title: "Sync completed successfully",
                        description: `Processed ${result.processedDocuments} documents with ${result.totalChunks} vector embeddings.`,
                      });
                    } else {
                      toast({
                        title: "Sync completed with issues",
                        description: result.message || "Some documents may not have synced properly.",
                        variant: "destructive"
                      });
                    }
                  } catch (error) {
                    toast({
                      title: "Sync failed",
                      description: error instanceof Error ? error.message : "An unexpected error occurred",
                      variant: "destructive"
                    });
                  }
                }}
                className="h-auto p-4 flex items-center gap-3 justify-start"
              >
                <Upload className="h-5 w-5" />
                <div className="text-left">
                  <div className="font-medium">Sync with Qdrant</div>
                  <div className="text-sm opacity-90">Sync all documents to vector database</div>
                </div>
              </Button>

              {/* Reset Sync Button */}
              <Button 
                variant="outline"
                disabled={isResetting}
                onClick={async () => {
                  if (isResetting) return;
                  
                  setIsResetting(true);
                  
                  try {
                    // Show loading state after a brief delay to let users see the button change
                    setTimeout(() => {
                      toast({
                        title: "Resetting sync status...",
                        description: "Please wait while we reset the sync status for all documents."
                      });
                    }, 100);

                    const response = await fetch('/api/sync/reset', {
                      method: 'POST',
                    });
                    
                    if (!response.ok) {
                      const errorData = await response.json().catch(() => ({}));
                      throw new Error(errorData.error || `HTTP ${response.status}: ${response.statusText}`);
                    }
                    
                    const result = await response.json();
                    
                    // Show success popup
                    toast({
                      title: "✅ Reset Completed Successfully",
                      description: `Successfully reset sync status for ${result.count} document${result.count === 1 ? '' : 's'}. All documents can now be synced again to Qdrant.`,
                      duration: 5000, // Show for 5 seconds
                      variant: "default"
                    });
                  } catch (error) {
                    console.error('Reset sync error:', error);
                    
                    // Show detailed error popup
                    const errorMessage = error instanceof Error ? error.message : 'Unknown error occurred';
                    toast({
                      title: "❌ Reset Failed",
                      description: `Failed to reset sync status: ${errorMessage}. Please check your connection and try again.`,
                      variant: "destructive",
                      duration: 8000 // Show error longer
                    });
                  } finally {
                    setIsResetting(false);
                  }
                }}
                className={`h-auto p-4 flex items-center gap-3 justify-start transition-all duration-200 ${
                  isResetting 
                    ? 'opacity-60 cursor-not-allowed bg-muted text-muted-foreground border-muted' 
                    : 'hover:bg-accent hover:text-accent-foreground'
                }`}
              >
                <RefreshCw className={`h-5 w-5 ${isResetting ? 'animate-spin' : ''}`} />
                <div className="text-left">
                  <div className="font-medium">{isResetting ? 'Resetting...' : 'Reset Sync'}</div>
                  <div className="text-sm opacity-90">
                    {isResetting ? 'Please wait...' : 'Reset sync status for all documents'}
                  </div>
                </div>
              </Button>
            </div>
            
            <div className="text-xs text-muted-foreground p-3 bg-muted rounded-lg">
              <p><strong>Sync with Qdrant:</strong> This will sync all processed documents to the Qdrant vector database for semantic search capabilities.</p>
              <p className="mt-1"><strong>Reset Sync:</strong> This will mark all documents as not synced, allowing them to be synced again.</p>
            </div>
          </CardContent>
        </Card>

        {/* Additional Information */}
        <Card className="mt-6">
          <CardHeader>
            <CardTitle>About Vector Database Sync</CardTitle>
          </CardHeader>
          <CardContent>
            <div className="space-y-4 text-sm text-muted-foreground">
              <p>
                The Qdrant vector database enables semantic search capabilities across your document collection. 
                When documents are synced, they are converted into vector embeddings that allow for intelligent 
                search based on meaning rather than just keyword matching.
              </p>
              <div className="space-y-2">
                <p><strong>Sync Process:</strong></p>
                <ul className="list-disc list-inside ml-4 space-y-1">
                  <li>Documents are processed and converted to embeddings</li>
                  <li>Metadata is extracted and indexed for filtering</li>
                  <li>Content is chunked for optimal search performance</li>
                  <li>Sync status is tracked to avoid duplicate processing</li>
                </ul>
              </div>
              <div className="space-y-2">
                <p><strong>Reset Sync Status:</strong></p>
                <ul className="list-disc list-inside ml-4 space-y-1">
                  <li>Marks all documents as not synced (isQdrantSynced = false)</li>
                  <li>Useful for re-syncing after system updates</li>
                  <li>Does not delete existing vector data</li>
                  <li>Allows fresh synchronization of all documents</li>
                </ul>
              </div>
            </div>
          </CardContent>
        </Card>
      </div>

      {/* Toast Notifications */}
      <Toaster />
    </div>
  );
}