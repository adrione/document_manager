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

  async extractMetadata(markdown: string, userId?: string): Promise<{ 
    metadata: Metadata; 
    success: boolean; 
    errors?: string[] 
  }> {
    try {
      console.log(`🤖 Starting OpenAI metadata extraction...`);
      console.log(`📄 Processing ${markdown.length} characters of content for user ${userId || 'unknown'}`);
      
      // Build dynamic prompt with existing values
      const prompt = await buildExtractionPrompt(markdown, {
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
        max_completion_tokens: 10000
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
        return {
          metadata: {} as Metadata,
          success: false,
          errors: [validation.error]
        };
      }

      console.log(`✅ Metadata extraction completed successfully!`);
      console.log(`📋 Extracted metadata:`, {
        title: validation.data.title,
        material_type: validation.data.material_type,
        document_type: validation.data.document_type,
        year: validation.data.year
      });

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
}

// Singleton instance
let openaiClient: OpenAIClient | null = null;

export function getOpenAIClient(): OpenAIClient {
  if (!openaiClient) {
    openaiClient = new OpenAIClient();
  }
  return openaiClient;
}