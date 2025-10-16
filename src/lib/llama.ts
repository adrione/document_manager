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
  error_message?: string;  // LlamaParse error message field
  error_code?: string;     // LlamaParse error code field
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
      
      // Add webhook URL if provided for async processing
      if (webhook_url) {
        formData.append('webhook_url', webhook_url);
      }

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

      // Check if this is an async response (has id and status, regardless of webhook)
      if (result.id && result.status) {
        return {
          id: result.id,
          status: result.status
        } as LlamaParseAsyncResponse;
      }

      // Handle immediate (sync) response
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
      } as LlamaParseResponse;

    } catch (error) {
      console.error('LlamaParse error:', error);
      throw new Error(`Failed to parse document: ${error instanceof Error ? error.message : 'Unknown error'}`);
    }
  }

  async getJobStatus(jobId: string): Promise<LlamaJobStatusResponse> {
    try {
      // First check the job status
      const statusResponse = await fetch(`${this.baseUrl}/api/v1/parsing/job/${jobId}`, {
        headers: {
          'Authorization': `Bearer ${this.apiKey}`
        }
      });

      if (!statusResponse.ok) {
        const errorText = await statusResponse.text();
        throw new Error(`Llama Cloud API error: ${statusResponse.status} - ${errorText}`);
      }

      const statusResult = await statusResponse.json();
      console.log(`Job status for ${jobId}:`, statusResult);

      if (statusResult.status === 'SUCCESS') {
        // If job is complete, get the results
        try {
          const resultResponse = await fetch(`${this.baseUrl}/api/v1/parsing/job/${jobId}/result/markdown`, {
            headers: {
              'Authorization': `Bearer ${this.apiKey}`
            }
          });

          if (resultResponse.ok) {
            const resultData = await resultResponse.json();
            console.log(`Job results for ${jobId}:`, Object.keys(resultData));
            
            // Extract markdown content
            let markdown = '';
            if (resultData.markdown) {
              markdown = resultData.markdown;
            } else if (resultData.text) {
              markdown = resultData.text;
            } else if (typeof resultData === 'string') {
              markdown = resultData;
            } else if (resultData.pages) {
              // Handle paginated response
              markdown = resultData.pages.map((page: { md?: string; text?: string }) => page.md || page.text || '').join('\n\n');
            }

            return {
              id: statusResult.id,
              status: 'SUCCESS',
              markdown,
              tokens: resultData.usage?.total_tokens || Math.ceil(markdown.length / 4),
              costEstimate: resultData.usage?.cost || 0,
              error: undefined
            };
          } else {
            console.log('Could not fetch results, using status endpoint only');
          }
        } catch (resultError) {
          console.log('Error fetching results:', resultError);
        }
      }

      return {
        id: statusResult.id,
        status: statusResult.status,
        markdown: undefined,
        tokens: 0,
        costEstimate: 0,
        error: statusResult.error,
        error_message: statusResult.error_message,
        error_code: statusResult.error_code
      };

    } catch (error) {
      console.error('LlamaParse job status error:', error);
      throw new Error(`Failed to get job status: ${error instanceof Error ? error.message : 'Unknown error'}`);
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