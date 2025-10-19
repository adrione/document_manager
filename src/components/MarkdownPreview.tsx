'use client';

import React from 'react';
import ReactMarkdown from 'react-markdown';
import { Prism as SyntaxHighlighter } from 'react-syntax-highlighter';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Copy, Download, Printer } from 'lucide-react';
import { useToast } from '@/hooks/use-toast';
import { cn } from '@/lib/utils';

interface MarkdownPreviewProps {
  markdown: string;
  title?: string;
  filename?: string;
  className?: string;
}

export function MarkdownPreview({ 
  markdown, 
  title = "Document Preview", 
  filename = "document", 
  className 
}: MarkdownPreviewProps) {
  const { toast } = useToast();

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(markdown);
      toast({
        title: "Copied to clipboard",
        description: "Markdown content has been copied to your clipboard."
      });
    } catch {
      toast({
        title: "Copy failed",
        description: "Unable to copy to clipboard. Please try again.",
        variant: "destructive"
      });
    }
  };

  const handleDownload = () => {
    try {
      const blob = new Blob([markdown], { type: 'text/markdown' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `${filename}.md`;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      URL.revokeObjectURL(url);

      toast({
        title: "Download started",
        description: "Your markdown file is being downloaded."
      });
    } catch {
      toast({
        title: "Download failed",
        description: "Unable to download the file. Please try again.",
        variant: "destructive"
      });
    }
  };

  const handlePrint = () => {
    try {
      const printWindow = window.open('', '_blank');
      if (!printWindow) {
        throw new Error('Popup blocked');
      }

      printWindow.document.write(`
        <html>
          <head>
            <title>${title}</title>
            <style>
              body { font-family: system-ui, -apple-system, sans-serif; line-height: 1.6; max-width: 800px; margin: 0 auto; padding: 20px; }
              h1, h2, h3, h4, h5, h6 { margin-top: 1.5em; margin-bottom: 0.5em; }
              p { margin-bottom: 1em; }
              code { background: #f5f5f5; padding: 2px 4px; border-radius: 3px; }
              pre { background: #f5f5f5; padding: 1em; border-radius: 5px; overflow-x: auto; }
              blockquote { border-left: 3px solid #ddd; margin-left: 0; padding-left: 1em; }
              table { border-collapse: collapse; width: 100%; }
              th, td { border: 1px solid #ddd; padding: 8px; text-align: left; }
              th { background-color: #f2f2f2; }
            </style>
          </head>
          <body>
            <div id="content">${markdown}</div>
          </body>
        </html>
      `);
      printWindow.document.close();
      printWindow.print();
    } catch {
      toast({
        title: "Print failed",
        description: "Unable to open print dialog. Please try again.",
        variant: "destructive"
      });
    }
  };

  return (
    <Card className={cn("w-full", className)}>
      <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-4">
        <CardTitle className="text-lg font-semibold">{title}</CardTitle>
        <div className="flex gap-2">
          <Button 
            variant="outline" 
            size="sm"
            onClick={handleCopy}
            title="Copy markdown to clipboard"
          >
            <Copy className="h-4 w-4" />
          </Button>
          <Button 
            variant="outline" 
            size="sm"
            onClick={handleDownload}
            title="Download as markdown file"
          >
            <Download className="h-4 w-4" />
          </Button>
          <Button 
            variant="outline" 
            size="sm"
            onClick={handlePrint}
            title="Print document"
          >
            <Printer className="h-4 w-4" />
          </Button>
        </div>
      </CardHeader>
      
      <CardContent className="max-h-[600px] overflow-y-auto">
        {markdown ? (
          <div className="prose prose-sm max-w-none dark:prose-invert">
            <ReactMarkdown
              components={{
                code({ className, children, ...props }) {
                  const match = /language-(\w+)/.exec(className || '');
                  const language = match ? match[1] : '';
                  const isInline = !match; // If no language match, treat as inline

                  // Filter out problematic props for SyntaxHighlighter
                  // eslint-disable-next-line @typescript-eslint/no-unused-vars
                  const { ref: _ref, style: _style, ...safeProps } = props;

                  return !isInline && language ? (
                    <SyntaxHighlighter
                      language={language}
                      PreTag="div"
                      {...safeProps}
                    >
                      {String(children).replace(/\n$/, '')}
                    </SyntaxHighlighter>
                  ) : (
                    <code className={className} {...props}>
                      {children}
                    </code>
                  );
                },
                // Customize other elements for better styling
                h1: ({ children }) => <h1 className="text-2xl font-bold mb-4 mt-6">{children}</h1>,
                h2: ({ children }) => <h2 className="text-xl font-semibold mb-3 mt-5">{children}</h2>,
                h3: ({ children }) => <h3 className="text-lg font-medium mb-2 mt-4">{children}</h3>,
                p: ({ children }) => <p className="mb-3">{children}</p>,
                ul: ({ children }) => <ul className="list-disc list-inside mb-3 space-y-1">{children}</ul>,
                ol: ({ children }) => <ol className="list-decimal list-inside mb-3 space-y-1">{children}</ol>,
                li: ({ children }) => <li className="ml-4">{children}</li>,
                blockquote: ({ children }) => (
                  <blockquote className="border-l-4 border-gray-300 pl-4 italic my-4 text-gray-600">
                    {children}
                  </blockquote>
                ),
                table: ({ children }) => (
                  <div className="overflow-x-auto my-4">
                    <table className="min-w-full border border-gray-200 rounded-lg">
                      {children}
                    </table>
                  </div>
                ),
                th: ({ children }) => (
                  <th className="border border-gray-200 px-3 py-2 bg-gray-50 font-medium text-left">
                    {children}
                  </th>
                ),
                td: ({ children }) => (
                  <td className="border border-gray-200 px-3 py-2">{children}</td>
                ),
                img: ({ src, alt, ...props }) => {
                  // Don't render images with empty src to avoid browser warning
                  if (!src || (typeof src === 'string' && src.trim() === '')) {
                    return null;
                  }
                  return <img src={src} alt={alt || ''} {...props} />;
                },
              }}
            >
              {markdown}
            </ReactMarkdown>
          </div>
        ) : (
          <div className="text-center text-muted-foreground py-8">
            <p>No content to preview. Upload a document to see the parsed content.</p>
          </div>
        )}
      </CardContent>
    </Card>
  );
}