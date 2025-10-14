'use client';

import React from 'react';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { ExternalLink, Download, HardDrive, CheckCircle, XCircle, Clock } from 'lucide-react';
import { cn } from '@/lib/utils';

// Create Badge component
const BadgeComponent = ({ children, variant = "default", className, ...props }: {
  children: React.ReactNode;
  variant?: "default" | "secondary" | "destructive" | "outline";
  className?: string;
}) => (
  <span
    className={cn(
      "inline-flex items-center rounded-full px-2.5 py-0.5 text-xs font-medium",
      {
        "bg-primary text-primary-foreground": variant === "default",
        "bg-secondary text-secondary-foreground": variant === "secondary", 
        "bg-destructive text-destructive-foreground": variant === "destructive",
        "border border-input bg-background hover:bg-accent hover:text-accent-foreground": variant === "outline"
      },
      className
    )}
    {...props}
  >
    {children}
  </span>
);

interface StorageStatusProps {
  status: 'idle' | 'saving' | 'saved' | 'error';
  driveFileId?: string;
  driveWebViewLink?: string;
  error?: string;
  onSave?: () => void;
  onRetry?: () => void;
  className?: string;
  showSaveButton?: boolean;
}

export function DriveStatus({
  status,
  driveFileId,
  driveWebViewLink,
  error,
  onSave,
  onRetry,
  className,
  showSaveButton = true
}: StorageStatusProps) {

  const getStatusIcon = () => {
    switch (status) {
      case 'saving':
        return <Clock className="h-4 w-4 animate-pulse" />;
      case 'saved':
        return <CheckCircle className="h-4 w-4 text-green-600" />;
      case 'error':
        return <XCircle className="h-4 w-4 text-red-600" />;
      default:
        return <HardDrive className="h-4 w-4" />;
    }
  };

  const getStatusText = () => {
    switch (status) {
      case 'saving':
        return 'Saving to local storage...';
      case 'saved':
        return 'Saved to local storage';
      case 'error':
        return 'Failed to save to local storage';
      default:
        return 'Not saved to local storage';
    }
  };

  const getStatusVariant = (): "default" | "secondary" | "destructive" | "outline" => {
    switch (status) {
      case 'saved':
        return 'default';
      case 'saving':
        return 'secondary';
      case 'error':
        return 'destructive';
      default:
        return 'outline';
    }
  };

  return (
    <Card className={cn("w-full", className)}>
      <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-4">
        <CardTitle className="text-lg font-semibold flex items-center gap-2">
          <HardDrive className="h-5 w-5" />
          Local Storage
        </CardTitle>
        {showSaveButton && (onSave || onRetry) && (
          <div className="flex gap-2">
            {status === 'error' && onRetry ? (
              <Button 
                variant="outline" 
                size="sm"
                onClick={onRetry}
                title="Retry saving to local storage"
              >
                <Download className="h-4 w-4 mr-1" />
                Retry
              </Button>
            ) : onSave && status !== 'saving' && status !== 'saved' ? (
              <Button 
                variant="outline" 
                size="sm"
                onClick={onSave}
                title="Save to local storage"
              >
                <Download className="h-4 w-4 mr-1" />
                Save
              </Button>
            ) : null}
          </div>
        )}
      </CardHeader>
      
      <CardContent className="space-y-4">
        {/* Status */}
        <div className="flex items-center gap-3">
          {getStatusIcon()}
          <div className="flex-1">
            <p className="text-sm font-medium">{getStatusText()}</p>
            {error && status === 'error' && (
              <p className="text-xs text-muted-foreground mt-1">{error}</p>
            )}
          </div>
          <BadgeComponent variant={getStatusVariant()}>
            {status === 'saved' ? 'Saved' : 
             status === 'saving' ? 'Saving' : 
             status === 'error' ? 'Error' : 'Not Saved'}
          </BadgeComponent>
        </div>

        {/* Storage Info */}
        {driveWebViewLink && status === 'saved' && (
          <div className="p-3 bg-muted rounded-lg">
            <div className="flex items-center justify-between">
              <div className="flex-1 min-w-0">
                <p className="text-sm font-medium mb-1">File Location</p>
                <p className="text-xs text-muted-foreground truncate">
                  {driveWebViewLink.replace('file://', '')}
                </p>
              </div>
            </div>
            {driveFileId && (
              <p className="text-xs text-muted-foreground mt-2">
                Filename: {driveFileId}
              </p>
            )}
          </div>
        )}

        {/* Info */}
        <div className="text-xs text-muted-foreground">
          {status === 'idle' && (
            <p>Click &quot;Save&quot; to save the markdown content to local storage.</p>
          )}
          {status === 'saving' && (
            <p>Saving document to the documents folder...</p>
          )}
          {status === 'saved' && (
            <p>Document successfully saved to local storage in the documents folder.</p>
          )}
          {status === 'error' && (
            <p>There was an issue saving to local storage. Please check file permissions and try again.</p>
          )}
        </div>
      </CardContent>
    </Card>
  );
}