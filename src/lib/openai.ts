import OpenAI from 'openai';
import { Metadata, MetadataSchema } from './schemas';
import { validateApiResponse } from './zodUtils';
import { buildExtractionPrompt } from './extraction-prompt';

export class OpenAIClient {
  private client: OpenAI;

  constructor() {
    const apiKey = process.env.OPENAI_API_KEY;
    if (!apiKey) {
      throw new Error('OPENAI_API_KEY environment variable is required');
    }

    this.client = new OpenAI({
      apiKey
    });
  }

  async extractMetadata(markdown: string): Promise<{ 
    metadata: Metadata; 
    success: boolean; 
    errors?: string[] 
  }> {
    try {
      // Build dynamic prompt with existing values
      const prompt = await buildExtractionPrompt(markdown, {
        includeExamples: true,
        verbose: false
      });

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
        temperature: 1.0,
        max_completion_tokens: 10000
      });

      const content = response.choices[0]?.message?.content?.trim();
      
      if (!content) {
        throw new Error('No response from OpenAI');
      }

      // Parse the JSON response
      let jsonData;
      try {
        // Try to extract JSON if the response contains extra text
        const jsonMatch = content.match(/\{[\s\S]*\}/);
        const jsonString = jsonMatch ? jsonMatch[0] : content;
        jsonData = JSON.parse(jsonString);
      } catch (parseError) {
        throw new Error(`Failed to parse OpenAI response as JSON: ${content}`);
      }

      // Validate against schema
      const validation = validateApiResponse(MetadataSchema, jsonData);
      
      if ('error' in validation) {
        return {
          metadata: {} as Metadata,
          success: false,
          errors: [validation.error]
        };
      }

      return {
        metadata: validation.data,
        success: true
      };

    } catch (error) {
      console.error('OpenAI metadata extraction error:', error);
      return {
        metadata: {} as Metadata,
        success: false,
        errors: [error instanceof Error ? error.message : 'Unknown error occurred']
      };
    }
  }

  async generateSummary(markdown: string): Promise<string> {
    try {
      const prompt = `Provide a concise 2-3 sentence summary of this document:

${markdown.slice(0, 4000)} ${markdown.length > 4000 ? '... (truncated)' : ''}`;

      const response = await this.client.chat.completions.create({
        model: 'gpt-3.5-turbo',
        messages: [
          {
            role: 'system',
            content: 'You are a document summarization expert. Provide clear, concise summaries.'
          },
          {
            role: 'user',
            content: prompt
          }
        ],
        temperature: 0.3,
        max_tokens: 150
      });

      return response.choices[0]?.message?.content?.trim() || 'Summary not available';

    } catch (error) {
      console.error('OpenAI summary generation error:', error);
      return 'Failed to generate summary';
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