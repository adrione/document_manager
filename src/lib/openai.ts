import OpenAI from 'openai';
import { Metadata, MetadataSchema } from './schemas';
import { validateApiResponse } from './zodUtils';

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
      const prompt = `You are a scientific document analysis expert. Extract metadata from the following document content and return ONLY a valid JSON object that matches this exact schema:

{
  "material_type": "Creatine" | "HMB" | "Beta-Alanine" | "Other",
  "document_type": "study" | "overview" | "guideline" | "news" | "other",
  "title": "string (1-200 characters)",
  "year": number (1900-2100),
  "relevant_segments": ["seniors_55" | "women_30_55" | "knowledge_workers" | "athletes" | "post_menopause"],
  "topics": ["cognitive" | "muscle" | "bone_health" | "fatigue" | "metabolism" | "safety"],
  "is_core_reference": boolean
}

Instructions:
1. Analyze the document content carefully
2. Return ONLY valid JSON, no additional text or explanation
3. If uncertain about a field, make the best reasonable inference
4. For year, extract from the publication date or references
5. For title, use the main document title or create a descriptive one
6. For relevant_segments, include all applicable population groups
7. For topics, include all relevant health areas discussed
8. For is_core_reference, determine if this is a comprehensive/authoritative source

Document content to analyze:

${markdown.slice(0, 8000)} ${markdown.length > 8000 ? '... (truncated)' : ''}`;

      const response = await this.client.chat.completions.create({
        model: 'gpt-4',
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
        temperature: 0.1,
        max_tokens: 500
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