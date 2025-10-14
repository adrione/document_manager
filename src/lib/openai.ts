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

  async cleanDocument(markdown: string): Promise<string> {
    try {
      console.log(`🧹 Starting OpenAI document cleaning...`);
      console.log(`📄 Original content length: ${markdown.length} characters`);

      if (!markdown || markdown.trim().length === 0) {
        console.log(`⚠️  Empty content provided, returning as-is`);
        return markdown;
      }

      // Skip cleaning for very short documents
      if (markdown.length < 1000) {
        console.log(`📋 Document too short (${markdown.length} chars), skipping cleaning`);
        return markdown;
      }

      const cleaningPrompt = this.buildCleaningPrompt(markdown);
      
      console.log(`🔄 Calling OpenAI API for document cleaning...`);

      const response = await this.client.chat.completions.create({
        model: 'gpt-4o-mini',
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
        temperature: 0.1, // Low temperature for consistent cleaning
        max_completion_tokens: 8000
      });

      console.log(`✅ OpenAI cleaning response received`);
      console.log(`📊 Cleaning usage:`, response.usage);

      const cleanedContent = response.choices[0]?.message?.content?.trim();
      
      if (!cleanedContent) {
        console.error('❌ No cleaned content from OpenAI, returning original');
        return markdown;
      }

      const reductionPercent = Math.round((1 - cleanedContent.length / markdown.length) * 100);
      console.log(`✅ Document cleaned successfully!`);
      console.log(`📊 Length: ${markdown.length} → ${cleanedContent.length} chars (${reductionPercent}% reduction)`);

      return cleanedContent;

    } catch (error) {
      console.error('❌ Document cleaning failed:', error);
      console.log('🔄 Falling back to original content');
      return markdown; // Fallback to original
    }
  }

  private buildCleaningPrompt(markdownContent: string): string {
    return `Clean this academic/research document by removing noise sections while preserving the core content.

REMOVE these sections completely:
- References / Bibliography (everything after "References", "Bibliography", "Works Cited")
- Acknowledgments / Acknowledgements
- Funding information / Grant information
- Author information / Author contributions / Conflict of interest
- Supplementary materials / Supporting information
- Footnotes at the end of the document
- Figure/table captions that are just metadata
- Page numbers, headers, footers
- Copyright notices, publisher information

KEEP these sections (core content):
- Title and abstract
- Introduction / Background
- Methods / Methodology / Materials and Methods
- Results / Findings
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

  async extractMetadata(markdown: string, userId?: string): Promise<{ 
    metadata: Metadata; 
    cleanedMarkdown: string;
    success: boolean; 
    errors?: string[] 
  }> {
    try {
      console.log(`🤖 Starting OpenAI metadata extraction...`);
      console.log(`📄 Processing ${markdown.length} characters of content for user ${userId || 'unknown'}`);
      
      // Step 1: Clean the document first
      console.log(`🧹 Step 1: Cleaning document to remove noise sections...`);
      const cleanedMarkdown = await this.cleanDocument(markdown);
      
      // Step 2: Extract metadata from cleaned content
      console.log(`📊 Step 2: Extracting metadata from cleaned content...`);
      console.log(`📄 Using cleaned content (${cleanedMarkdown.length} chars) for metadata extraction`);
      
      // Build dynamic prompt with existing values
      const prompt = await buildExtractionPrompt(cleanedMarkdown, {
        includeExamples: true,
        verbose: false
      });
      
      console.log(`📝 Generated extraction prompt (${prompt.length} chars)`);
      console.log(`🔄 Calling OpenAI API...`);

      const response = await this.client.chat.completions.create({
        model: 'gpt-4o-mini',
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
          cleanedMarkdown: cleanedMarkdown,
          success: false,
          errors: [validation.error]
        };
      }

      console.log(`✅ Metadata extraction completed successfully!`);
      console.log(`📋 Extracted metadata:`, {
        title: validation.data.title,
        material_types: validation.data.material_types,
        document_type: validation.data.document_type,
        year: validation.data.year
      });

      return {
        metadata: validation.data,
        cleanedMarkdown: cleanedMarkdown,
        success: true
      };

    } catch (error) {
      console.error('OpenAI metadata extraction error:', error);
      return {
        metadata: {} as Metadata,
        cleanedMarkdown: markdown, // Return original if extraction fails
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