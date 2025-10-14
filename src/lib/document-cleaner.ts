// Document cleaning functionality - integrated into OpenAI client

/**
 * Cleans markdown documents using LLM to remove noise sections
 * before metadata extraction for better accuracy and reduced tokens
 */

export async function cleanDocumentWithLLM(markdownContent: string): Promise<string> {
  try {
    console.log(`🧹 Starting document cleaning...`);
    console.log(`📄 Original content length: ${markdownContent.length} characters`);

    if (!markdownContent || markdownContent.trim().length === 0) {
      console.log(`⚠️  Empty content provided, returning as-is`);
      return markdownContent;
    }

    // Skip cleaning for very short documents (likely already clean)
    if (markdownContent.length < 1000) {
      console.log(`📋 Document too short (${markdownContent.length} chars), skipping cleaning`);
      return markdownContent;
    }

    // Build cleaning prompt
    const cleaningPrompt = buildCleaningPrompt(markdownContent);
    
    console.log(`📝 Generated cleaning prompt for ${markdownContent.length} chars of content`);
    console.log(`🔄 Calling OpenAI API for document cleaning...`);

    // Use OpenAI client directly (same pattern as existing code)
    const { OpenAI } = await import('openai');
    const client = new OpenAI({
      apiKey: process.env.OPENAI_API_KEY
    });

    const response = await client.chat.completions.create({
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
      return markdownContent;
    }

    const reductionPercent = Math.round((1 - cleanedContent.length / markdownContent.length) * 100);
    console.log(`✅ Document cleaned successfully!`);
    console.log(`📊 Length: ${markdownContent.length} → ${cleanedContent.length} chars (${reductionPercent}% reduction)`);

    return cleanedContent;

  } catch (error) {
    console.error('❌ Document cleaning failed:', error);
    console.log('🔄 Falling back to original content');
    
    // Fallback: return original content if cleaning fails
    return markdownContent;
  }
}

/**
 * Builds the prompt for document cleaning
 */
function buildCleaningPrompt(markdownContent: string): string {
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

/**
 * Estimates if document needs cleaning based on common patterns
 */
export function shouldCleanDocument(markdownContent: string): boolean {
  if (!markdownContent || markdownContent.length < 1000) {
    return false; // Skip very short documents
  }

  // Check for common noise patterns
  const noisePatterns = [
    /references?\s*\n/i,
    /bibliography\s*\n/i,
    /acknowledgment/i,
    /funding/i,
    /author.{0,20}contribution/i,
    /conflict.{0,20}interest/i,
    /supplementary/i,
    /supporting.{0,20}information/i
  ];

  return noisePatterns.some(pattern => pattern.test(markdownContent));
}

/**
 * Get cleaning statistics for logging
 */
export function getCleaningStats(original: string, cleaned: string) {
  const originalLength = original.length;
  const cleanedLength = cleaned.length;
  const reduction = originalLength - cleanedLength;
  const reductionPercent = Math.round((reduction / originalLength) * 100);

  return {
    originalLength,
    cleanedLength,
    reduction,
    reductionPercent,
    shouldClean: shouldCleanDocument(original)
  };
}