import OpenAI from 'openai';
import { Metadata, MetadataSchema } from './schemas';
import { validateApiResponse } from './zodUtils';
import { buildExtractionPrompt } from './extraction-prompt';
import { 
  createActivityLog, 
  addActivityStep, 
  createCleaningStep, 
  createMetadataStep,
  type ActivityLog 
} from './activity-logger';

export class OpenAIClient {
  private client: OpenAI;

  constructor() {
    const apiKey = process.env.OPENAI_API_KEY;
    if (!apiKey) {
      throw new Error('OPENAI_API_KEY environment variable is required');
    }

    this.client = new OpenAI({
      apiKey,
      timeout: 20 * 60 * 1000, // 20 minutes timeout for large documents
      maxRetries: 2,
    });
  }

  async cleanDocument(markdown: string): Promise<{ content: string; usage?: { prompt_tokens: number; completion_tokens: number; total_tokens: number } }> {
    const MAX_CHUNK_SIZE = 400000; // 400k characters per chunk
    
    try {
      console.log(`🧹 Starting OpenAI document cleaning...`);
      console.log(`📄 Original content length: ${markdown.length} characters`);

      if (!markdown || markdown.trim().length === 0) {
        console.log(`⚠️  Empty content provided, returning as-is`);
        return { content: markdown };
      }

      // Check if document needs chunking
      if (markdown.length > MAX_CHUNK_SIZE) {
        console.log(`📦 Document too large (${markdown.length} chars), processing in chunks of ${MAX_CHUNK_SIZE} chars`);
        return await this.cleanDocumentInChunks(markdown, MAX_CHUNK_SIZE);
      }

      const cleaningPrompt = this.buildCleaningPrompt(markdown);
      
      console.log(`🔄 Calling OpenAI API for document cleaning...`);

      const response = await this.client.chat.completions.create({
        model: 'gpt-5-mini',
        messages: [
          {
            role: 'system',
            content: 'You are a document cleaning expert. Return ONLY the cleaned markdown content with no additional text or explanations.'
          },
          {
            role: 'user',
            content: cleaningPrompt
          }
        ],
        temperature: 1, 
        max_completion_tokens: 80000
      });

      console.log(`✅ OpenAI cleaning response received`);
      console.log(`📊 Cleaning usage:`, response.usage);

      const cleanedContent = response.choices[0]?.message?.content?.trim();
      
      if (!cleanedContent) {
        console.error('❌ No cleaned content from OpenAI, returning original');
        return { content: markdown };
      }

      const reductionPercent = Math.round((1 - cleanedContent.length / markdown.length) * 100);
      console.log(`✅ Document cleaned successfully!`);
      console.log(`📊 Length: ${markdown.length} → ${cleanedContent.length} chars (${reductionPercent}% reduction)`);

      return { content: cleanedContent, usage: response.usage || undefined };

    } catch (error) {
      console.error('❌ Document cleaning failed:', error);
      
      // Check for specific error types
      if (error instanceof Error) {
        if (error.message.includes('timeout') || error.message.includes('timed out')) {
          console.error('⏱️  TIMEOUT: OpenAI API call exceeded 5 minute timeout');
        } else if (error.message.includes('rate limit')) {
          console.error('🚫 RATE LIMIT: OpenAI API rate limit exceeded');
        } else if (error.message.includes('context length') || error.message.includes('maximum context')) {
          console.error('📏 CONTEXT LENGTH ERROR: Document too large for model context window');
        } else {
          console.error('💥 ERROR DETAILS:', error.message);
        }
      }
      
      console.log('🔄 Falling back to original content');
      return { content: markdown }; // Fallback to original
    }
  }

  private async cleanSingleChunk(
    chunk: string, 
    chunkIndex: number, 
    totalChunks: number
  ): Promise<{ content: string; usage?: { prompt_tokens: number; completion_tokens: number; total_tokens: number } }> {
    const MAX_RETRIES = 2;
    let chunkCleaned: string | null = null;
    let chunkUsage: { prompt_tokens: number; completion_tokens: number; total_tokens: number } | null = null;
    
    console.log(`🔄 Processing chunk ${chunkIndex + 1}/${totalChunks} (${chunk.length} chars)...`);
    
    // Retry logic for each chunk
    for (let attempt = 1; attempt <= MAX_RETRIES; attempt++) {
      try {
        if (attempt > 1) {
          console.log(`   🔁 Retry attempt ${attempt}/${MAX_RETRIES} for chunk ${chunkIndex + 1}...`);
        }
        
        const cleaningPrompt = this.buildCleaningPrompt(chunk);
        
        const response = await this.client.chat.completions.create({
          model: 'gpt-5-mini',
          messages: [
            {
              role: 'system',
              content: 'You are a document cleaning expert specialized in academic and research documents.'
            },
            {
              role: 'user',
              content: cleaningPrompt
            }
          ],
          temperature: 1,
          max_completion_tokens: 80000
        });
        
        chunkCleaned = response.choices[0]?.message?.content?.trim() || null;
        chunkUsage = response.usage || null;
        
        if (chunkCleaned) {
          console.log(`✅ Chunk ${chunkIndex + 1} cleaned: ${chunk.length} → ${chunkCleaned.length} chars`);
          break; // Success, exit retry loop
        } else {
          console.warn(`⚠️  Chunk ${chunkIndex + 1} returned empty on attempt ${attempt}`);
          if (attempt === MAX_RETRIES) {
            console.warn(`⚠️  All retries exhausted for chunk ${chunkIndex + 1}, keeping original`);
          }
        }
        
      } catch (chunkError) {
        console.error(`❌ Chunk ${chunkIndex + 1} failed on attempt ${attempt}:`, chunkError instanceof Error ? chunkError.message : chunkError);
        
        if (attempt === MAX_RETRIES) {
          console.error(`❌ All ${MAX_RETRIES} retries failed for chunk ${chunkIndex + 1}, keeping original content`);
        }
      }
    }
    
    // Return cleaned or original chunk
    if (chunkCleaned) {
      return { content: chunkCleaned, usage: chunkUsage || undefined };
    } else {
      console.log(`🔄 Keeping original content for chunk ${chunkIndex + 1}`);
      return { content: chunk };
    }
  }

  private async cleanDocumentInChunks(markdown: string, chunkSize: number): Promise<{ content: string; usage?: { prompt_tokens: number; completion_tokens: number; total_tokens: number } }> {
    const BATCH_SIZE = 3; // Process 3 chunks in parallel
    
    try {
      const chunks: string[] = [];
      let position = 0;
      
      // Split document into chunks
      while (position < markdown.length) {
        const chunk = markdown.substring(position, position + chunkSize);
        chunks.push(chunk);
        position += chunkSize;
      }
      
      console.log(`📦 Split document into ${chunks.length} chunks`);
      console.log(`⚡ Processing in batches of ${BATCH_SIZE} for faster results`);
      
      // Store results with their original index to maintain order
      const results: Array<{
        index: number;
        content: string;
        usage?: { prompt_tokens: number; completion_tokens: number; total_tokens: number };
      }> = [];
      
      const totalUsage = {
        prompt_tokens: 0,
        completion_tokens: 0,
        total_tokens: 0
      };
      
      // Process chunks in batches
      for (let batchStart = 0; batchStart < chunks.length; batchStart += BATCH_SIZE) {
        const batchEnd = Math.min(batchStart + BATCH_SIZE, chunks.length);
        const batchSize = batchEnd - batchStart;
        
        console.log(`\n🔄 Processing batch: chunks ${batchStart + 1}-${batchEnd} (${batchSize} chunks in parallel)...`);
        
        // Create promises for this batch
        const batchPromises = [];
        for (let i = batchStart; i < batchEnd; i++) {
          batchPromises.push(this.cleanSingleChunk(chunks[i], i, chunks.length));
        }
        
        // Wait for all chunks in this batch to complete
        const batchResults = await Promise.allSettled(batchPromises);
        
        // Process results
        batchResults.forEach((result, batchIdx) => {
          const chunkIndex = batchStart + batchIdx;
          
          if (result.status === 'fulfilled') {
            results.push({
              index: chunkIndex,
              content: result.value.content,
              usage: result.value.usage
            });
            
            // Accumulate usage
            if (result.value.usage) {
              totalUsage.prompt_tokens += result.value.usage.prompt_tokens;
              totalUsage.completion_tokens += result.value.usage.completion_tokens;
              totalUsage.total_tokens += result.value.usage.total_tokens;
            }
          } else {
            console.error(`❌ Batch processing failed for chunk ${chunkIndex + 1}:`, result.reason);
            // Fallback to original content
            results.push({
              index: chunkIndex,
              content: chunks[chunkIndex]
            });
          }
        });
      }
      
      // Sort results by index to maintain correct order
      results.sort((a, b) => a.index - b.index);
      
      // Reconstruct document in correct order
      const cleanedContent = results.map(r => r.content).join('');
      
      const reductionPercent = Math.round((1 - cleanedContent.length / markdown.length) * 100);
      console.log(`✅ All chunks processed successfully!`);
      console.log(`📊 Total length: ${markdown.length} → ${cleanedContent.length} chars (${reductionPercent}% reduction)`);
      console.log(`📊 Total usage:`, totalUsage);
      
      return { content: cleanedContent, usage: totalUsage };
      
    } catch (error) {
      console.error('❌ Chunked document cleaning failed:', error);
      console.log('🔄 Falling back to original content');
      return { content: markdown };
    }
  }

  private buildCleaningPrompt(markdownContent: string): string {
    return `Clean this academic/research document by removing noise sections while preserving the core content.

REMOVE these sections completely:
- References / Bibliography (everything after "References", "Bibliography", "Works Cited")
- Acknowledgments / Acknowledgements
- Funding information / Grant information
- Author information / Author contributions / Conflict of interest
- Footnotes at the end of the document
- Page numbers, headers, footers
- Copyright notices, publisher information

KEEP these sections:
- Title and abstract
- DOI (with doi.org/xxx url or DOI: xxx)
- Introduction / Background
- Methods / Methodology / Materials and Methods
- Results / Findings
- Supplementary materials / Supporting information
- Figure/table captions
- Discussion
- Conclusion / Conclusions
- Any main body content that discusses the research

FORMATTING RULES:
- Preserve all markdown formatting (headers, lists, emphasis)
- Keep the document structure intact
- Remove empty sections created by deletions
- Maintain proper spacing between sections
- Do NOT add any commentary or explanations

Return ONLY the cleaned markdown content:

${markdownContent}`;
  }

  async extractMetadata(markdown: string, userId?: string, activityLog?: ActivityLog): Promise<{ 
    metadata: Metadata; 
    cleanedMarkdown: string;
    success: boolean; 
    errors?: string[];
    usage?: {
      prompt_tokens: number;
      completion_tokens: number;
      total_tokens: number;
      cleaning_tokens?: number;
    };
    activityLog?: ActivityLog;
  }> {
    let log = activityLog || createActivityLog();
    
    try {
      console.log(`🤖 Starting OpenAI metadata extraction...`);
      console.log(`📄 Processing ${markdown.length} characters of content for user ${userId || 'unknown'}`);
      
      // Step 1: Clean the document first
      console.log(`🧹 Step 1: Cleaning document to remove noise sections...`);
      log = addActivityStep(log, createCleaningStep('started'));
      
      const cleaningResult = await this.cleanDocument(markdown);
      const cleanedMarkdown = cleaningResult.content;
      
      // Log cleaning completion
      const cleaningTokens = cleaningResult.usage?.total_tokens;
      log = addActivityStep(log, createCleaningStep(
        'completed',
        markdown.length,
        cleanedMarkdown.length,
        cleaningTokens
      ));
      
      // Step 2: Extract metadata from cleaned content
      console.log(`📊 Step 2: Extracting metadata from cleaned content...`);
      console.log(`📄 Using cleaned content (${cleanedMarkdown.length} chars) for metadata extraction`);
      log = addActivityStep(log, createMetadataStep('started'));
      
      // Build dynamic prompt with existing values
      const prompt = await buildExtractionPrompt(cleanedMarkdown, {
        includeExamples: true,
        verbose: false
      });
      
      console.log(`📝 Generated extraction prompt (${prompt.length} chars)`);
      console.log(`🔄 Calling OpenAI API...`);

      const response = await this.client.chat.completions.create({
        model: 'gpt-5-mini',
        messages: [
          {
            role: 'system',
            content: 'You are a metadata extraction expert. Return only valid JSON that matches the exact schema provided.'
          },
          {
            role: 'user',
            content: prompt
          }
        ],
        temperature: 1,
        max_completion_tokens: 30000
      });

      console.log(`✅ OpenAI API response received`);
      console.log(`📊 Usage:`, response.usage);

      const content = response.choices[0]?.message?.content?.trim();
      
      if (!content) {
        console.error('❌ No response content from OpenAI');
        throw new Error('No response from OpenAI');
      }
      
      console.log(`📄 OpenAI response length: ${content.length} characters`);

      // Parse the JSON response
      let jsonData;
      try {
        console.log(`🔄 Parsing JSON response...`);
        // Try to extract JSON if the response contains extra text
        const jsonMatch = content.match(/\{[\s\S]*\}/);
        const jsonString = jsonMatch ? jsonMatch[0] : content;
        jsonData = JSON.parse(jsonString);
        console.log(`✅ JSON parsed successfully`);
      } catch (parseError) {
        console.error('❌ Failed to parse OpenAI response as JSON:', parseError);
        console.log('Raw response:', content);
        throw new Error(`Failed to parse OpenAI response as JSON: ${content}`);
      }

      // Validate against schema
      console.log(`🔄 Validating against metadata schema...`);
      const validation = validateApiResponse(MetadataSchema, jsonData);
      
      if ('error' in validation) {
        console.error('❌ Schema validation failed:', validation.error);
        log = addActivityStep(log, createMetadataStep('failed', undefined, undefined, validation.error));
        return {
          metadata: {} as Metadata,
          cleanedMarkdown: cleanedMarkdown,
          success: false,
          errors: [validation.error],
          activityLog: log
        };
      }

      console.log(`✅ Metadata extraction completed successfully!`);
      console.log(`📋 Extracted metadata:`, {
        title: validation.data.title,
        material_types: validation.data.material_types,
        document_type: validation.data.document_type,
        year: validation.data.year
      });

      // Combine usage from cleaning and extraction
      const combinedUsage = response.usage ? {
        prompt_tokens: response.usage.prompt_tokens,
        completion_tokens: response.usage.completion_tokens,
        total_tokens: response.usage.total_tokens,
        cleaning_tokens: cleaningResult.usage?.total_tokens
      } : undefined;

      // Log successful metadata extraction
      const extractionTokens = response.usage?.total_tokens;
      log = addActivityStep(log, createMetadataStep(
        'completed',
        extractionTokens,
        validation.data
      ));

      return {
        metadata: validation.data,
        cleanedMarkdown: cleanedMarkdown,
        success: true,
        usage: combinedUsage,
        activityLog: log
      };

    } catch (error) {
      console.error('OpenAI metadata extraction error:', error);
      
      // Log the error
      const errorMessage = error instanceof Error ? error.message : 'Unknown error occurred';
      log = addActivityStep(log, createMetadataStep('failed', undefined, undefined, errorMessage));
      
      return {
        metadata: {} as Metadata,
        cleanedMarkdown: markdown, // Return original if extraction fails
        success: false,
        errors: [errorMessage],
        activityLog: log
      };
    }
  }
}

// Singleton instance
let openaiClient: OpenAIClient | null = null;

export function getOpenAIClient(): OpenAIClient {
  if (!openaiClient) {
    openaiClient = new OpenAIClient();
  }
  return openaiClient;
}