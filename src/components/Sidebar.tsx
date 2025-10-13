'use client';

import React from 'react';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Button } from '@/components/ui/button';
import { 
  FileText, 
  Search, 
  Filter, 
  Calendar,
  CheckCircle,
  Clock,
  XCircle,
  UploadCloud
} from 'lucide-react';
import { cn } from '@/lib/utils';

// Mock document type for the session
interface SessionDocument {
  id: string;
  filename: string;
  originalFilename: string;
  status: 'uploaded' | 'parsing' | 'parsed' | 'saved' | 'error';
  createdAt: string;
  title?: string;
  materialType?: string;
}

interface SidebarProps {
  documents?: SessionDocument[];
  selectedDocument?: string;
  onDocumentSelect?: (documentId: string) => void;
  onFilterChange?: (filters: DocumentFilters) => void;
  className?: string;
}

interface DocumentFilters {
  search: string;
  status: 'all' | 'uploaded' | 'parsing' | 'parsed' | 'saved' | 'error';
  materialType: 'all' | 'Creatine' | 'HMB' | 'Beta-Alanine' | 'Other';
}

export function Sidebar({ 
  documents = [], 
  selectedDocument,
  onDocumentSelect,
  onFilterChange,
  className 
}: SidebarProps) {
  const [filters, setFilters] = React.useState<DocumentFilters>({
    search: '',
    status: 'all',
    materialType: 'all'
  });

  const handleFilterChange = (newFilters: Partial<DocumentFilters>) => {
    const updatedFilters = { ...filters, ...newFilters };
    setFilters(updatedFilters);
    onFilterChange?.(updatedFilters);
  };

  const getStatusIcon = (status: SessionDocument['status']) => {
    switch (status) {
      case 'uploaded':
        return <UploadCloud className="h-3 w-3 text-blue-500" />;
      case 'parsing':
        return <Clock className="h-3 w-3 text-yellow-500 animate-pulse" />;
      case 'parsed':
        return <FileText className="h-3 w-3 text-green-500" />;
      case 'saved':
        return <CheckCircle className="h-3 w-3 text-green-600" />;
      case 'error':
        return <XCircle className="h-3 w-3 text-red-500" />;
      default:
        return <FileText className="h-3 w-3" />;
    }
  };

  const getStatusLabel = (status: SessionDocument['status']) => {
    switch (status) {
      case 'uploaded':
        return 'Uploaded';
      case 'parsing':
        return 'Parsing...';
      case 'parsed':
        return 'Parsed';
      case 'saved':
        return 'Saved';
      case 'error':
        return 'Error';
      default:
        return 'Unknown';
    }
  };

  const filteredDocuments = documents.filter(doc => {
    const matchesSearch = doc.originalFilename.toLowerCase().includes(filters.search.toLowerCase()) ||
                         doc.title?.toLowerCase().includes(filters.search.toLowerCase());
    const matchesStatus = filters.status === 'all' || doc.status === filters.status;
    const matchesMaterial = filters.materialType === 'all' || doc.materialType === filters.materialType;
    
    return matchesSearch && matchesStatus && matchesMaterial;
  });

  const statusCounts = documents.reduce((acc, doc) => {
    acc[doc.status] = (acc[doc.status] || 0) + 1;
    return acc;
  }, {} as Record<string, number>);

  return (
    <div className={cn("w-full space-y-4", className)}>
      {/* Search */}
      <Card>
        <CardHeader className="pb-3">
          <CardTitle className="text-base">Search Documents</CardTitle>
        </CardHeader>
        <CardContent className="space-y-3">
          <div className="relative">
            <Search className="absolute left-2.5 top-2.5 h-4 w-4 text-muted-foreground" />
            <Input
              placeholder="Search documents..."
              value={filters.search}
              onChange={(e) => handleFilterChange({ search: e.target.value })}
              className="pl-9"
            />
          </div>
        </CardContent>
      </Card>

      {/* Filters */}
      <Card>
        <CardHeader className="pb-3">
          <CardTitle className="text-base flex items-center gap-2">
            <Filter className="h-4 w-4" />
            Filters
          </CardTitle>
        </CardHeader>
        <CardContent className="space-y-4">
          {/* Status Filter */}
          <div className="space-y-2">
            <label className="text-sm font-medium">Status</label>
            <select
              value={filters.status}
              onChange={(e) => handleFilterChange({ status: e.target.value as DocumentFilters['status'] })}
              className="w-full h-9 px-3 rounded-md border border-input bg-background text-sm"
            >
              <option value="all">All Statuses</option>
              <option value="uploaded">Uploaded ({statusCounts.uploaded || 0})</option>
              <option value="parsing">Parsing ({statusCounts.parsing || 0})</option>
              <option value="parsed">Parsed ({statusCounts.parsed || 0})</option>
              <option value="saved">Saved ({statusCounts.saved || 0})</option>
              <option value="error">Error ({statusCounts.error || 0})</option>
            </select>
          </div>

          {/* Material Type Filter */}
          <div className="space-y-2">
            <label className="text-sm font-medium">Material Type</label>
            <select
              value={filters.materialType}
              onChange={(e) => handleFilterChange({ materialType: e.target.value as DocumentFilters['materialType'] })}
              className="w-full h-9 px-3 rounded-md border border-input bg-background text-sm"
            >
              <option value="all">All Types</option>
              <option value="Creatine">Creatine</option>
              <option value="HMB">HMB</option>
              <option value="Beta-Alanine">Beta-Alanine</option>
              <option value="Other">Other</option>
            </select>
          </div>

          {/* Clear Filters */}
          <Button
            variant="outline"
            size="sm"
            onClick={() => handleFilterChange({ search: '', status: 'all', materialType: 'all' })}
            className="w-full"
          >
            Clear Filters
          </Button>
        </CardContent>
      </Card>

      {/* Documents List */}
      <Card>
        <CardHeader className="pb-3">
          <CardTitle className="text-base">
            Session Documents ({filteredDocuments.length})
          </CardTitle>
        </CardHeader>
        <CardContent className="space-y-2">
          {filteredDocuments.length === 0 ? (
            <div className="text-center py-6">
              <FileText className="h-8 w-8 text-muted-foreground mx-auto mb-2" />
              <p className="text-sm text-muted-foreground">
                {documents.length === 0 
                  ? "No documents uploaded yet"
                  : "No documents match your filters"
                }
              </p>
            </div>
          ) : (
            filteredDocuments.map((doc) => (
              <div
                key={doc.id}
                onClick={() => onDocumentSelect?.(doc.id)}
                className={cn(
                  "p-3 rounded-lg border cursor-pointer transition-colors hover:bg-accent",
                  selectedDocument === doc.id && "bg-accent border-primary"
                )}
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="flex-1 min-w-0">
                    <p className="text-sm font-medium truncate">
                      {doc.title || doc.originalFilename}
                    </p>
                    {doc.title && (
                      <p className="text-xs text-muted-foreground truncate">
                        {doc.originalFilename}
                      </p>
                    )}
                    <div className="flex items-center gap-2 mt-1">
                      {getStatusIcon(doc.status)}
                      <span className="text-xs text-muted-foreground">
                        {getStatusLabel(doc.status)}
                      </span>
                    </div>
                    {doc.materialType && (
                      <div className="mt-1">
                        <span className="text-xs bg-secondary text-secondary-foreground px-1.5 py-0.5 rounded-sm">
                          {doc.materialType}
                        </span>
                      </div>
                    )}
                  </div>
                  <div className="text-xs text-muted-foreground flex items-center">
                    <Calendar className="h-3 w-3 mr-1" />
                    {new Date(doc.createdAt).toLocaleDateString()}
                  </div>
                </div>
              </div>
            ))
          )}
        </CardContent>
      </Card>

      {/* Stats */}
      {documents.length > 0 && (
        <Card>
          <CardHeader className="pb-3">
            <CardTitle className="text-base">Session Stats</CardTitle>
          </CardHeader>
          <CardContent className="space-y-2">
            <div className="flex justify-between text-sm">
              <span>Total Documents:</span>
              <span className="font-medium">{documents.length}</span>
            </div>
            <div className="flex justify-between text-sm">
              <span>Completed:</span>
              <span className="font-medium text-green-600">
                {statusCounts.saved || 0}
              </span>
            </div>
            <div className="flex justify-between text-sm">
              <span>Processing:</span>
              <span className="font-medium text-yellow-600">
                {(statusCounts.parsing || 0) + (statusCounts.uploaded || 0)}
              </span>
            </div>
            <div className="flex justify-between text-sm">
              <span>Errors:</span>
              <span className="font-medium text-red-600">
                {statusCounts.error || 0}
              </span>
            </div>
          </CardContent>
        </Card>
      )}
    </div>
  );
}