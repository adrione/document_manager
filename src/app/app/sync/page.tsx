'use client';

import React, { useState } from 'react';
import { useRouter } from 'next/navigation';
import { UploadBox } from '@/components/UploadBox';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { ArrowLeft, Upload } from 'lucide-react';
import { useToast } from '@/hooks/use-toast';
import type { ParseResponse, ParseAsyncResponse } from '@/lib/schemas';

export default function SyncPage() {
  const router = useRouter();
  const { toast } = useToast();
  const [processing, setProcessing] = useState({
    isUploading: false,
    isParsing: false
  });

  const handleBackToDashboard = () => {
    router.push('/app');
  };

  const handleFileUpload = async (file: File) => {
    setProcessing({ isUploading: true, isParsing: false });

    try {
      // Convert file to base64
      const base64 = await new Promise<string>((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => {
          const result = reader.result as string;
          const base64 = result.split(',')[1]; // Remove data:mime;base64, prefix
          resolve(base64);
        };
        reader.onerror = reject;
        reader.readAsDataURL(file);
      });

      // Send to parse API
      const response = await fetch('/api/parse', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          file: base64,
          filename: file.name,
          context7: 'Extract all text content from this document, preserving structure and formatting. Focus on readability and completeness.'
        }),
      });

      if (!response.ok) {
        const error = await response.json();
        throw new Error(error.error || 'Failed to upload document');
      }

      const result: ParseResponse | ParseAsyncResponse = await response.json();

      // Check if it's async or sync response
      if ('jobId' in result) {
        // Async response - navigate to document page for polling
        setProcessing({ isUploading: false, isParsing: true });
        
        toast({
          title: "Document uploaded successfully",
          description: "Processing started. Redirecting to document page..."
        });

        // Navigate to document page
        setTimeout(() => {
          router.push(`/app/document/${result.documentId}`);
        }, 1000);
      } else {
        // Sync response - document is immediately ready
        toast({
          title: "Document processed successfully",
          description: `Processed ${result.tokens} tokens. Redirecting to document page...`
        });

        // Navigate to document page
        setTimeout(() => {
          router.push(`/app/document/${result.documentId}`);
        }, 1000);
      }

    } catch (error) {
      console.error('Upload error:', error);
      toast({
        title: "Upload failed",
        description: error instanceof Error ? error.message : 'An unexpected error occurred',
        variant: "destructive"
      });
      setProcessing({ isUploading: false, isParsing: false });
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
            <h1 className="text-3xl font-bold tracking-tight">Upload Document</h1>
            <p className="text-muted-foreground">
              Upload and process a PDF document for analysis and metadata extraction.
            </p>
          </div>
        </div>

        {/* Upload Section */}
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <Upload className="h-5 w-5" />
              Select Document to Upload
            </CardTitle>
          </CardHeader>
          <CardContent>
            <UploadBox
              onFileSelect={handleFileUpload}
              disabled={processing.isUploading || processing.isParsing}
              className="min-h-[300px]"
            />
            
            {(processing.isUploading || processing.isParsing) && (
              <div className="mt-4 p-4 bg-muted rounded-lg">
                <div className="flex items-center gap-3">
                  <div className="animate-spin rounded-full h-5 w-5 border-b-2 border-primary" />
                  <div>
                    <p className="font-medium">
                      {processing.isUploading && "Uploading document..."}
                      {processing.isParsing && "Processing document..."}
                    </p>
                    <p className="text-sm text-muted-foreground">
                      {processing.isUploading && "Please wait while we upload your document."}
                      {processing.isParsing && "Your document is being processed. You'll be redirected shortly."}
                    </p>
                  </div>
                </div>
              </div>
            )}
          </CardContent>
        </Card>


        {/* Info Section */}
        <Card className="mt-6">
          <CardHeader>
            <CardTitle className="text-lg">What happens next?</CardTitle>
          </CardHeader>
          <CardContent className="space-y-3">
            <div className="flex items-start gap-3">
              <div className="w-6 h-6 rounded-full bg-primary text-primary-foreground text-sm flex items-center justify-center font-medium">1</div>
              <div>
                <p className="font-medium">Document Processing</p>
                <p className="text-sm text-muted-foreground">Your PDF will be converted to clean, searchable markdown format.</p>
              </div>
            </div>
            <div className="flex items-start gap-3">
              <div className="w-6 h-6 rounded-full bg-primary text-primary-foreground text-sm flex items-center justify-center font-medium">2</div>
              <div>
                <p className="font-medium">Content Preview</p>
                <p className="text-sm text-muted-foreground">Review the extracted content and structure on the document page.</p>
              </div>
            </div>
            <div className="flex items-start gap-3">
              <div className="w-6 h-6 rounded-full bg-primary text-primary-foreground text-sm flex items-center justify-center font-medium">3</div>
              <div>
                <p className="font-medium">Metadata Extraction</p>
                <p className="text-sm text-muted-foreground">Extract structured metadata using AI for better organization.</p>
              </div>
            </div>
            <div className="flex items-start gap-3">
              <div className="w-6 h-6 rounded-full bg-primary text-primary-foreground text-sm flex items-center justify-center font-medium">4</div>
              <div>
                <p className="font-medium">Document Processing</p>
                <p className="text-sm text-muted-foreground">Your document will be analyzed and metadata will be extracted automatically.</p>
              </div>
            </div>
          </CardContent>
        </Card>
      </div>
    </div>
  );
}