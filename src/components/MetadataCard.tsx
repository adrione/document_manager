'use client';

import React from 'react';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Edit, Download, FileText } from 'lucide-react';
import { cn } from '@/lib/utils';
import type { Metadata } from '@/lib/schemas';

// Create Badge component since we didn't create it yet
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

interface MetadataCardProps {
  metadata: Metadata;
  onEdit?: () => void;
  onDownload?: () => void;
  className?: string;
  showActions?: boolean;
}

export function MetadataCard({ 
  metadata, 
  onEdit, 
  onDownload, 
  className,
  showActions = true 
}: MetadataCardProps) {
  
  const getVariantForType = (type: string): "default" | "secondary" | "destructive" | "outline" => {
    switch (type) {
      case 'study': return 'default';
      case 'overview': return 'secondary';
      case 'guideline': return 'outline';
      case 'news': return 'destructive';
      default: return 'secondary';
    }
  };

  const getVariantForMaterial = (material: string): "default" | "secondary" | "destructive" | "outline" => {
    switch (material) {
      case 'Creatine': return 'default';
      case 'HMB': return 'secondary';
      case 'Beta-Alanine': return 'outline';
      default: return 'secondary';
    }
  };

  return (
    <Card className={cn("w-full", className)}>
      <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-4">
        <CardTitle className="text-lg font-semibold flex items-center gap-2">
          <FileText className="h-5 w-5" />
          Document Metadata
        </CardTitle>
        {showActions && (
          <div className="flex gap-2">
            {onEdit && (
              <Button 
                variant="outline" 
                size="sm"
                onClick={onEdit}
                title="Edit metadata"
              >
                <Edit className="h-4 w-4" />
              </Button>
            )}
            {onDownload && (
              <Button 
                variant="outline" 
                size="sm"
                onClick={onDownload}
                title="Download metadata as JSON"
              >
                <Download className="h-4 w-4" />
              </Button>
            )}
          </div>
        )}
      </CardHeader>
      
      <CardContent className="space-y-6">
        {/* Basic Information */}
        <div className="space-y-3">
          <div>
            <h3 className="text-sm font-medium text-muted-foreground mb-1">Title</h3>
            <p className="text-sm">{metadata.title || 'Untitled Document'}</p>
          </div>
          
          <div className="grid grid-cols-2 gap-4">
            <div>
              <h3 className="text-sm font-medium text-muted-foreground mb-1">Year</h3>
              <p className="text-sm">{metadata.year ?? 'Unknown'}</p>
            </div>
            <div>
              <h3 className="text-sm font-medium text-muted-foreground mb-1">Core Reference</h3>
              <BadgeComponent variant={metadata.is_core_reference ? "default" : "secondary"}>
                {metadata.is_core_reference ? "Yes" : "No"}
              </BadgeComponent>
            </div>
          </div>
        </div>

        {/* Material and Document Types */}
        <div className="space-y-3">
          <div>
            <h3 className="text-sm font-medium text-muted-foreground mb-2">Material Type</h3>
            <div className="flex flex-wrap gap-1.5">
              {metadata.material_types?.map((material, index) => (
                <BadgeComponent key={index} variant={getVariantForMaterial(material)}>
                  {material}
                </BadgeComponent>
              ))}
              {metadata.material_types_custom?.map((material, index) => (
                <BadgeComponent key={`custom-${index}`} variant="default" className="bg-blue-100 text-blue-800 border-blue-200">
                  {material}
                </BadgeComponent>
              ))}
            </div>
          </div>
          
          <div>
            <h3 className="text-sm font-medium text-muted-foreground mb-2">Document Type</h3>
            <BadgeComponent variant={getVariantForType(metadata.document_type)}>
              {metadata.document_type}
            </BadgeComponent>
          </div>
        </div>

        {/* Relevant Segments */}
        <div>
          <h3 className="text-sm font-medium text-muted-foreground mb-2">Relevant Segments</h3>
          <div className="flex flex-wrap gap-1.5">
            {metadata.relevant_segments?.map((segment) => (
              <BadgeComponent key={segment} variant="outline">
                {segment.replace(/_/g, ' ').replace(/\b\w/g, l => l.toUpperCase())}
              </BadgeComponent>
            ))}
            {metadata.relevant_segments_custom?.map((segment) => (
              <BadgeComponent key={`custom-${segment}`} variant="outline" className="bg-green-50 text-green-700 border-green-200">
                {segment}
              </BadgeComponent>
            ))}
          </div>
        </div>

        {/* Topics */}
        <div>
          <h3 className="text-sm font-medium text-muted-foreground mb-2">Topics</h3>
          <div className="flex flex-wrap gap-1.5">
            {metadata.topics?.map((topic) => (
              <BadgeComponent key={topic} variant="secondary">
                {topic.replace(/_/g, ' ').replace(/\b\w/g, l => l.toUpperCase())}
              </BadgeComponent>
            ))}
            {metadata.topics_custom?.map((topic) => (
              <BadgeComponent key={`custom-${topic}`} variant="secondary" className="bg-purple-50 text-purple-700 border-purple-200">
                {topic}
              </BadgeComponent>
            ))}
          </div>
        </div>
      </CardContent>
    </Card>
  );
}