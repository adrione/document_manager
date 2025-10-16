import { promises as fs } from 'fs';
import path from 'path';
import { ActivityLog, addActivityStep } from './activity-logger';

export interface MarkerResult {
  success: boolean;
  markdown?: string;
  error?: string;
  activityLog?: ActivityLog;
}

export interface MarkerOptions {
  timeout?: number; // in milliseconds
  useLLM?: boolean; // Use LLM enhancement for better accuracy
}

export class MarkerAPIClient {
  private apiKey: string;
  private baseUrl = 'https://www.datalab.to';
  private defaultTimeout: number = 600000; // 10 minutes

  constructor() {
    this.apiKey = process.env.DATALAB_MARKER_API_KEY || '';
    if (!this.apiKey) {
      console.warn('⚠️ DATALAB_MARKER_API_KEY not found in environment variables');
    }
  }

  /**
   * Process a PDF file with DataLab Marker API
   */
  async processDocument(
    filePath: string, 
    options: MarkerOptions = {},
    activityLog?: ActivityLog
  ): Promise<MarkerResult> {
    const timeout = options.timeout || this.defaultTimeout;
    const useLLM = options.useLLM || false;

    try {
      // Start activity logging
      let updatedLog = activityLog;
      if (updatedLog) {
        updatedLog = addActivityStep(updatedLog, {
          step: 'marker_pdf',
          status: 'started',
          message: 'Starting DataLab Marker API processing'
        });
      }

      console.log(`📄 Starting DataLab Marker API processing for: ${filePath}`);

      // Check if API key is configured
      if (!this.checkApiKey()) {
        const error = 'DataLab Marker API key is not configured. This is an optional fallback for when LlamaParse fails. Add DATALAB_MARKER_API_KEY to your environment.';
        console.log(`⚠️ ${error}`);
        
        if (updatedLog) {
          updatedLog = addActivityStep(updatedLog, {
            step: 'marker_pdf',
            status: 'failed',
            error: 'DataLab API key not configured',
            metadata: { 
              reason: 'api_key_missing',
              config_required: 'DATALAB_MARKER_API_KEY',
              note: 'This is an optional feature for fallback processing'
            }
          });
        }

        return {
          success: false,
          error,
          activityLog: updatedLog
        };
      }

      // Check if input file exists
      try {
        await fs.access(filePath);
      } catch {
        const error = `Input file does not exist: ${filePath}`;
        console.error(`❌ ${error}`);
        
        if (updatedLog) {
          updatedLog = addActivityStep(updatedLog, {
            step: 'marker_pdf',
            status: 'failed',
            error,
            metadata: { reason: 'file_not_found', filePath }
          });
        }

        return {
          success: false,
          error,
          activityLog: updatedLog
        };
      }

      // Upload file and submit conversion job
      console.log(`📤 Uploading file and submitting conversion job...`);
      const checkUrl = await this.uploadAndSubmit(filePath, useLLM);
      
      if (updatedLog) {
        updatedLog = addActivityStep(updatedLog, {
          step: 'marker_pdf',
          status: 'started',
          message: 'File uploaded, polling for completion',
          metadata: { check_url: checkUrl, llm_enhanced: useLLM }
        });
      }

      // Poll for completion
      console.log(`🔄 Polling for job completion...`);
      const result = await this.pollForCompletion(checkUrl, timeout);

      const markdown = result.markdown || result.document || '';
      console.log(`✅ DataLab Marker API processing completed successfully`);
      console.log(`📄 Generated markdown length: ${markdown.length} characters`);

      // Complete activity logging
      if (updatedLog) {
        updatedLog = addActivityStep(updatedLog, {
          step: 'marker_pdf',
          status: 'completed',
          message: 'DataLab Marker API completed successfully',
          chars_after: markdown.length,
          metadata: {
            output_length: markdown.length,
            processing_method: 'datalab_marker_api',
            llm_enhanced: useLLM,
            job_completed: true
          }
        });
      }

      return {
        success: true,
        markdown,
        activityLog: updatedLog
      };

    } catch (error) {
      const errorMessage = error instanceof Error ? error.message : 'Unknown DataLab Marker API error';
      console.error(`❌ DataLab Marker API processing failed:`, error);

      let finalLog = activityLog;
      if (finalLog) {
        finalLog = addActivityStep(finalLog, {
          step: 'marker_pdf',
          status: 'failed',
          error: errorMessage,
          metadata: {
            error_type: error instanceof Error ? error.constructor.name : 'UnknownError',
            full_error: error instanceof Error ? {
              name: error.name,
              message: error.message,
              stack: error.stack
            } : error
          }
        });
      }

      return {
        success: false,
        error: errorMessage,
        activityLog: finalLog
      };
    }
  }

  /**
   * Check if API key is configured
   */
  private checkApiKey(): boolean {
    return Boolean(this.apiKey && this.apiKey.trim().length > 0);
  }

  /**
   * Upload file and submit conversion job
   */
  private async uploadAndSubmit(filePath: string, useLLM: boolean): Promise<string> {
    try {
      // Read file data
      const fileBuffer = await fs.readFile(filePath);
      const fileName = path.basename(filePath);

      // Create form data
      const formData = new FormData();
      formData.append('file', new Blob([new Uint8Array(fileBuffer)], { type: 'application/pdf' }), fileName);
      formData.append('output_format', 'markdown');
      
      if (useLLM) {
        formData.append('use_llm', 'true');
      }

      console.log(`🚀 Submitting to DataLab API: ${this.baseUrl}/api/v1/marker`);
      console.log(`📋 Parameters: output_format=markdown, use_llm=${useLLM}, file=${fileName}`);

      const response = await fetch(`${this.baseUrl}/api/v1/marker`, {
        method: 'POST',
        headers: {
          'X-Api-Key': this.apiKey
        },
        body: formData
      });

      if (!response.ok) {
        const errorText = await response.text();
        
        // Handle specific subscription error
        if (errorText.includes('paid subscription')) {
          throw new Error(`DataLab API requires a paid subscription. Please upgrade your DataLab account to use the Marker API.`);
        }
        
        throw new Error(`DataLab API submission failed: ${response.status} ${response.statusText} - ${errorText}`);
      }

      const result = await response.json();
      console.log(`📥 Submission response:`, { 
        status: response.status, 
        hasCheckUrl: Boolean(result.request_check_url),
        keys: Object.keys(result)
      });

      if (!result.request_check_url) {
        throw new Error('No request_check_url returned from DataLab API');
      }

      return result.request_check_url;

    } catch (error) {
      console.error('Upload and submission error:', error);
      throw error;
    }
  }

  /**
   * Poll for job completion
   */
  private async pollForCompletion(checkUrl: string, timeout: number): Promise<{ status: string; markdown?: string; document?: string; error?: string; message?: string }> {
    const startTime = Date.now();
    const maxAttempts = Math.floor(timeout / 5000); // Poll every 5 seconds
    let attempts = 0;

    console.log(`🔄 Starting polling for job completion (max ${maxAttempts} attempts)`);

    while (attempts < maxAttempts) {
      try {
        const elapsed = Date.now() - startTime;
        if (elapsed > timeout) {
          throw new Error(`DataLab API processing timed out after ${timeout}ms`);
        }

        console.log(`🔍 Polling attempt ${attempts + 1}/${maxAttempts} - ${checkUrl}`);

        const response = await fetch(checkUrl, {
          headers: {
            'X-Api-Key': this.apiKey
          }
        });

        if (!response.ok) {
          throw new Error(`Polling request failed: ${response.status} ${response.statusText}`);
        }

        const result = await response.json();
        console.log(`📊 Polling response:`, { 
          status: result.status || 'unknown',
          hasMarkdown: Boolean(result.markdown || result.document),
          hasError: Boolean(result.error),
          keys: Object.keys(result)
        });

        // Check if job is complete
        if (result.status === 'complete' || result.status === 'finished') {
          console.log(`✅ Job completed successfully`);
          return result;
        }

        // Check if job failed
        if (result.status === 'failed' || result.status === 'error') {
          const errorMsg = result.error || result.message || 'DataLab job failed without error details';
          throw new Error(`DataLab job failed: ${errorMsg}`);
        }

        // If job is still processing, wait and try again
        if (result.status === 'processing' || result.status === 'pending' || !result.status) {
          console.log(`⏳ Job still processing, waiting 5 seconds...`);
          await this.sleep(5000);
          attempts++;
          continue;
        }

        // Unknown status
        console.warn(`⚠️ Unknown job status: ${result.status}`);
        await this.sleep(5000);
        attempts++;

      } catch (error) {
        console.error(`❌ Polling attempt ${attempts + 1} failed:`, error);
        
        // If this is a network error and we haven't exceeded attempts, retry
        if (attempts < maxAttempts - 1) {
          console.log(`🔄 Retrying in 5 seconds...`);
          await this.sleep(5000);
          attempts++;
          continue;
        }
        
        throw error;
      }
    }

    throw new Error(`DataLab API polling exceeded maximum attempts (${maxAttempts})`);
  }

  /**
   * Sleep utility
   */
  private sleep(ms: number): Promise<void> {
    return new Promise(resolve => setTimeout(resolve, ms));
  }
}

// Singleton instance
let markerAPIClient: MarkerAPIClient | null = null;

/**
 * Get the DataLab Marker API client instance
 */
export function getMarkerClient(): MarkerAPIClient {
  if (!markerAPIClient) {
    markerAPIClient = new MarkerAPIClient();
  }
  return markerAPIClient;
}

/**
 * Process a document with DataLab Marker API (convenience function)
 */
export async function processWithMarker(
  filePath: string, 
  options: MarkerOptions = {},
  activityLog?: ActivityLog
): Promise<MarkerResult> {
  const client = getMarkerClient();
  return client.processDocument(filePath, options, activityLog);
}