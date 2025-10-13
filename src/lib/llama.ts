// Llama Cloud client for parsing PDFs with LlamaParse
// Uses direct HTTP calls to Llama Cloud API

interface LlamaParseRequest {
  file: string; // base64 encoded file
  filename: string;
  parsing_instruction?: string;
  context7?: string;
  webhook_url?: string;
}

interface LlamaParseResponse {
  markdown: string;
  tokens: number;
  costEstimate: number;
}

interface LlamaParseAsyncResponse {
  id: string;
  status: 'PENDING' | 'SUCCESS' | 'ERROR';
}

interface LlamaJobStatusResponse {
  id: string;
  status: 'PENDING' | 'SUCCESS' | 'ERROR';
  markdown?: string;
  tokens?: number;
  costEstimate?: number;
  error?: string;
}

export class LlamaClient {
  private apiKey: string;
  private baseUrl = 'https://api.cloud.llamaindex.ai';

  constructor() {
    this.apiKey = process.env.LLAMA_CLOUD_API_KEY || '';
    if (!this.apiKey) {
      throw new Error('LLAMA_CLOUD_API_KEY environment variable is required');
    }
  }

  async parseDocument({
    file,
    filename,
    context7,
    webhook_url
  }: LlamaParseRequest): Promise<LlamaParseResponse | LlamaParseAsyncResponse> {
    try {
      // Create the parsing instruction with optional context
      let parsing_instruction = `Parse this document and extract all content as Markdown. 
        Use the parse_mode="parse_document_with_agent" to get the best structured output.
        Maintain all formatting, headers, lists, and structure.
        Extract all text content including footnotes and references.`;
      
      if (context7) {
        parsing_instruction += `\n\nAdditional context: ${context7}`;
      }

      // Convert base64 to buffer for multipart form data
      const fileBuffer = Buffer.from(file, 'base64');

      // Create FormData for the API request
      const formData = new FormData();
      formData.append('file', new Blob([fileBuffer], { type: 'application/pdf' }), filename);
      formData.append('parsing_instruction', parsing_instruction);
      formData.append('parse_mode', 'parse_document_with_agent');
      formData.append('output_type', 'markdown');

      const response = await fetch(`${this.baseUrl}/api/v1/parsing/upload`, {
        method: 'POST',
        headers: {
          'Authorization': `Bearer ${this.apiKey}`
        },
        body: formData
      });

      if (!response.ok) {
        const errorText = await response.text();
        throw new Error(`Llama Cloud API error: ${response.status} - ${errorText}`);
      }

      const result = await response.json();

      // Extract markdown from the response
      // The actual response format may vary, so we'll handle common formats
      let markdown = '';
      let tokens = 0;
      let costEstimate = 0;

      if (result.markdown) {
        markdown = result.markdown;
      } else if (result.text) {
        markdown = result.text;
      } else if (result.content) {
        markdown = result.content;
      } else if (typeof result === 'string') {
        markdown = result;
      } else {
        // Fallback: stringify the entire result if we can't find the content
        markdown = JSON.stringify(result, null, 2);
      }

      // Extract token usage and cost if available
      if (result.usage) {
        tokens = result.usage.total_tokens || 0;
        costEstimate = result.usage.cost || 0;
      }

      return {
        markdown,
        tokens,
        costEstimate
      };

    } catch (error) {
      console.error('LlamaParse error:', error);
      throw new Error(`Failed to parse document: ${error instanceof Error ? error.message : 'Unknown error'}`);
    }
  }

  // Health check method
  async healthCheck(): Promise<boolean> {
    try {
      const response = await fetch(`${this.baseUrl}/api/v1/health`, {
        headers: {
          'Authorization': `Bearer ${this.apiKey}`
        }
      });
      return response.ok;
    } catch {
      return false;
    }
  }
}

// Singleton instance
let llamaClient: LlamaClient | null = null;

export function getLlamaClient(): LlamaClient {
  if (!llamaClient) {
    llamaClient = new LlamaClient();
  }
  return llamaClient;
}