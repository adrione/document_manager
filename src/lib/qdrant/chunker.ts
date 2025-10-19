/**
 * Sophisticated Semantic Chunker for Markdown Documents
 * 
 * This module provides intelligent chunking of markdown documents with header hierarchy awareness,
 * token counting using tiktoken, and overlap strategies optimized for hybrid search in Qdrant.
 * 
 * Features:
 * - Smart markdown splitting by header hierarchy (#, ##, ###)
 * - Token counting with tiktoken cl100k_base encoding (OpenAI GPT-4 tokenizer)
 * - 1000 token target chunks with 200-token overlap (25%)
 * - Code block preservation
 * - Header context preservation
 * - Comprehensive chunk metadata generation
 */

import { encoding_for_model } from 'tiktoken';
import { createHash, randomUUID } from 'crypto';
import type { DocumentMetadata, QdrantChunk, ChunkMetadata } from './types';

// Tiktoken encoder for GPT-4 (cl100k_base)
const encoder = encoding_for_model('gpt-4');

// Chunking configuration - aligned for both dense and sparse embeddings
const TARGET_CHUNK_SIZE = 400; // tokens (400 tokens per chunk)
const OVERLAP_SIZE = 80; // tokens (80 token overlap = 20%)
const MIN_CHUNK_SIZE = 100; // tokens (minimum viable chunk)
const MAX_CHUNK_SIZE = 480; // tokens (400 + 80 overlap max)
const TINY_CHUNK_THRESHOLD = 15; // tokens (below this = skip, above = keep if can't merge)

/**
 * Interface for markdown sections parsed from headers
 */
interface MarkdownSection {
  /** Section title extracted from header */
  title: string;
  /** Header level (1-6) */
  level: number;
  /** Section content including subsections */
  content: string;
  /** Start position in original text */
  startPos: number;
  /** End position in original text */
  endPos: number;
  /** Token count for this section */
  tokenCount: number;
}

/**
 * Interface for code block preservation during chunking
 */
interface CodeBlockData {
  /** Original text with code blocks replaced by placeholders */
  text: string;
  /** Array of code blocks that were extracted */
  codeBlocks: string[];
  /** Map of placeholder to original code block */
  placeholderMap: Map<string, string>;
}

/**
 * Count tokens in text using tiktoken cl100k_base encoding.
 * 
 * @param text - Text to count tokens for
 * @returns Number of tokens in the text
 * 
 * @example
 * ```typescript
 * const tokens = countTokens("Hello, world!");
 * console.log(tokens); // ~3 tokens
 * ```
 */
export function countTokens(text: string): number {
  try {
    const tokens = encoder.encode(text);
    return tokens.length;
  } catch (error) {
    // Fallback to rough estimation: ~4 characters per token
    console.warn('Token counting failed, using fallback estimation:', error);
    return Math.ceil(text.length / 4);
  }
}

/**
 * Generate a unique hash for chunk content to enable deduplication.
 * 
 * @param text - Text content to hash
 * @returns SHA-256 hash of the content
 * 
 * @example
 * ```typescript
 * const hash = generateChunkHash("Sample content");
 * console.log(hash); // "a1b2c3d4e5f6..."
 * ```
 */
export function generateChunkHash(text: string): string {
  return createHash('sha256').update(text.trim()).digest('hex');
}

/**
 * Extract section title from markdown header or content.
 * Looks for the first header in the text or derives from content.
 * 
 * @param text - Text to extract title from
 * @returns Section title or fallback title
 * 
 * @example
 * ```typescript
 * const title = extractSectionTitle("## Introduction\nThis is content...");
 * console.log(title); // "Introduction"
 * ```
 */
export function extractSectionTitle(text: string): string {
  // Look for markdown headers
  const headerMatch = text.match(/^(#{1,6})\s+(.+)$/m);
  if (headerMatch) {
    return headerMatch[2].trim();
  }
  
  // Fallback: use first line or first few words
  const firstLine = text.split('\n')[0].trim();
  if (firstLine && firstLine.length > 0 && firstLine.length <= 100) {
    return firstLine;
  }
  
  // Ultimate fallback: first few words
  const words = text.trim().split(/\s+/).slice(0, 8).join(' ');
  return words || 'Untitled Section';
}

/**
 * Preserve code blocks during chunking by replacing them with placeholders.
 * This prevents code blocks from being split inappropriately.
 * 
 * @param text - Original text with code blocks
 * @returns Object with processed text and extracted code blocks
 * 
 * @example
 * ```typescript
 * const result = preserveCodeBlocks("Some text\n```js\nconsole.log('hi');\n```\nMore text");
 * // result.text contains placeholders, result.codeBlocks contains the code
 * ```
 */
export function preserveCodeBlocks(text: string): CodeBlockData {
  const codeBlocks: string[] = [];
  const placeholderMap = new Map<string, string>();
  
  // Match both fenced code blocks (```) and indented code blocks
  const codeBlockRegex = /```[\s\S]*?```|^(?: {4}|\t).*$/gm;
  
  let processedText = text;
  let match;
  let blockIndex = 0;
  
  while ((match = codeBlockRegex.exec(text)) !== null) {
    const codeBlock = match[0];
    const placeholder = `__CODE_BLOCK_${blockIndex}__`;
    
    codeBlocks.push(codeBlock);
    placeholderMap.set(placeholder, codeBlock);
    processedText = processedText.replace(codeBlock, placeholder);
    
    blockIndex++;
  }
  
  return {
    text: processedText,
    codeBlocks,
    placeholderMap
  };
}

/**
 * Restore code blocks from placeholders after chunking.
 * 
 * @param text - Text with code block placeholders
 * @param placeholderMap - Map of placeholders to original code blocks
 * @returns Text with original code blocks restored
 */
function restoreCodeBlocks(text: string, placeholderMap: Map<string, string>): string {
  let restoredText = text;
  
  for (const [placeholder, codeBlock] of placeholderMap.entries()) {
    restoredText = restoredText.replace(placeholder, codeBlock);
  }
  
  return restoredText;
}

/**
 * Parse markdown text into structured sections based on header hierarchy.
 * 
 * @param text - Markdown text to parse
 * @returns Array of markdown sections with metadata
 */
function parseMarkdownSections(text: string): MarkdownSection[] {
  const sections: MarkdownSection[] = [];
  const lines = text.split('\n');
  
  let currentSection: MarkdownSection | null = null;
  let currentContent: string[] = [];
  
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    const headerMatch = line.match(/^(#{1,6})\s+(.+)$/);
    
    if (headerMatch) {
      // Save previous section if exists
      if (currentSection) {
        currentSection.content = currentContent.join('\n');
        currentSection.endPos = text.indexOf(currentContent.join('\n')) + currentSection.content.length;
        currentSection.tokenCount = countTokens(currentSection.content);
        sections.push(currentSection);
      }
      
      // Start new section
      const level = headerMatch[1].length;
      const title = headerMatch[2].trim();
      const startPos = text.indexOf(line);
      
      currentSection = {
        title,
        level,
        content: '',
        startPos,
        endPos: 0,
        tokenCount: 0
      };
      
      currentContent = [line];
    } else {
      // Add line to current section
      if (currentSection) {
        currentContent.push(line);
      } else {
        // Handle content before first header
        if (!sections.length) {
          currentSection = {
            title: 'Introduction',
            level: 1,
            content: '',
            startPos: 0,
            endPos: 0,
            tokenCount: 0
          };
          currentContent = [line];
        }
      }
    }
  }
  
  // Don't forget the last section
  if (currentSection) {
    currentSection.content = currentContent.join('\n');
    currentSection.endPos = text.length;
    currentSection.tokenCount = countTokens(currentSection.content);
    sections.push(currentSection);
  }
  
  return sections;
}

/**
 * Split a large section into smaller chunks while preserving context.
 * Uses paragraph boundaries as split points and maintains overlap between chunks.
 * 
 * @param text - Text to split
 * @param maxTokens - Maximum tokens per chunk
 * @param overlapTokens - Number of tokens to overlap between chunks
 * @returns Array of text chunks
 * 
 * @example
 * ```typescript
 * const chunks = splitSection("Very long text...", 1000, 200);
 * // Returns array of overlapping text chunks
 * ```
 */
export function splitSection(text: string, maxTokens: number, overlapTokens: number): string[] {
  const chunks: string[] = [];
  
  if (countTokens(text) <= maxTokens) {
    return [text];
  }
  
  // Preserve code blocks during splitting
  const { text: processedText, placeholderMap } = preserveCodeBlocks(text);
  
  // Split by paragraphs first (double newline)
  const paragraphs = processedText.split(/\n\s*\n/);
  
  let currentChunk = '';
  let currentTokens = 0;
  
  for (let i = 0; i < paragraphs.length; i++) {
    const paragraph = paragraphs[i].trim();
    if (!paragraph) continue;
    
    const paragraphTokens = countTokens(paragraph);
    
    // If single paragraph exceeds max tokens, split by sentences
    if (paragraphTokens > maxTokens) {
      // Save current chunk if it has content
      if (currentChunk.trim()) {
        chunks.push(restoreCodeBlocks(currentChunk.trim(), placeholderMap));
        currentChunk = '';
        currentTokens = 0;
      }
      
      // Split large paragraph by sentences
      const sentences = paragraph.split(/[.!?]+\s+/);
      let sentenceChunk = '';
      let sentenceTokens = 0;
      
      for (const sentence of sentences) {
        const sentenceTokenCount = countTokens(sentence);
        
        // If single sentence exceeds maxTokens, force split it by character chunks
        if (sentenceTokenCount > maxTokens) {
          if (sentenceChunk.trim()) {
            chunks.push(restoreCodeBlocks(sentenceChunk.trim(), placeholderMap));
            sentenceChunk = '';
            sentenceTokens = 0;
          }
          
          // Split oversized sentence into smaller chunks
          const words = sentence.split(/\s+/);
          let wordChunk = '';
          for (const word of words) {
            const testChunk = wordChunk ? wordChunk + ' ' + word : word;
            if (countTokens(testChunk) > maxTokens && wordChunk) {
              chunks.push(restoreCodeBlocks(wordChunk, placeholderMap));
              wordChunk = word;
            } else {
              wordChunk = testChunk;
            }
          }
          if (wordChunk) {
            sentenceChunk = wordChunk;
            sentenceTokens = countTokens(wordChunk);
          }
          continue;
        }
        
        if (sentenceTokens + sentenceTokenCount > maxTokens && sentenceChunk) {
          chunks.push(restoreCodeBlocks(sentenceChunk.trim(), placeholderMap));
          
          // Start new chunk with overlap from previous chunk
          const overlapText = getOverlapText(sentenceChunk, overlapTokens);
          const overlapTokenCount = countTokens(overlapText);
          
          // Ensure overlap + sentence doesn't exceed maxTokens
          if (overlapTokenCount + sentenceTokenCount > maxTokens) {
            // Just use the sentence without overlap if it would exceed
            sentenceChunk = sentence;
            sentenceTokens = sentenceTokenCount;
          } else {
            sentenceChunk = overlapText + ' ' + sentence;
            sentenceTokens = overlapTokenCount + sentenceTokenCount;
          }
        } else {
          sentenceChunk += (sentenceChunk ? ' ' : '') + sentence;
          sentenceTokens += sentenceTokenCount;
        }
      }
      
      if (sentenceChunk.trim()) {
        currentChunk = sentenceChunk;
        currentTokens = sentenceTokens;
      }
    } else {
      // Check if adding this paragraph would exceed the limit
      if (currentTokens + paragraphTokens > maxTokens && currentChunk.trim()) {
        // Save current chunk
        chunks.push(restoreCodeBlocks(currentChunk.trim(), placeholderMap));
        
        // Start new chunk with overlap
        const overlapText = getOverlapText(currentChunk, overlapTokens);
        const overlapTokenCount = countTokens(overlapText);
        
        // Ensure overlap + paragraph doesn't exceed maxTokens
        if (overlapTokenCount + paragraphTokens > maxTokens) {
          // If paragraph itself exceeds maxTokens, it should have been split earlier
          // This is a safety fallback - just use the paragraph without overlap
          if (paragraphTokens > maxTokens) {
            console.warn(`Paragraph exceeds maxTokens (${paragraphTokens} > ${maxTokens}), splitting by words`);
            // Emergency split by words
            const words = paragraph.split(/\s+/);
            let wordChunk = '';
            for (const word of words) {
              const testChunk = wordChunk ? wordChunk + ' ' + word : word;
              if (countTokens(testChunk) > maxTokens && wordChunk) {
                chunks.push(restoreCodeBlocks(wordChunk, placeholderMap));
                wordChunk = word;
              } else {
                wordChunk = testChunk;
              }
            }
            currentChunk = wordChunk;
            currentTokens = countTokens(wordChunk);
          } else {
            currentChunk = paragraph;
            currentTokens = paragraphTokens;
          }
        } else {
          currentChunk = overlapText + '\n\n' + paragraph;
          currentTokens = overlapTokenCount + paragraphTokens;
        }
      } else {
        // Add paragraph to current chunk
        currentChunk += (currentChunk ? '\n\n' : '') + paragraph;
        currentTokens += paragraphTokens;
      }
    }
  }
  
  // Don't forget the last chunk
  if (currentChunk.trim()) {
    chunks.push(restoreCodeBlocks(currentChunk.trim(), placeholderMap));
  }
  
  return chunks.filter(chunk => chunk.trim().length > 0);
}

/**
 * Extract overlap text from the end of a chunk to start the next chunk.
 * 
 * @param text - Source text to extract overlap from
 * @param overlapTokens - Number of tokens to extract
 * @returns Overlap text
 */
function getOverlapText(text: string, overlapTokens: number): string {
  const words = text.trim().split(/\s+/);
  
  // Start from the end and work backwards until we reach the token limit
  let overlapText = '';
  
  for (let i = words.length - 1; i >= 0; i--) {
    const testText = words.slice(i).join(' ');
    const testTokens = countTokens(testText);
    
    if (testTokens <= overlapTokens) {
      overlapText = testText;
    } else {
      break;
    }
  }
  
  return overlapText;
}

/**
 * Main chunking function that intelligently splits markdown documents by header hierarchy.
 * Creates semantic chunks with proper overlap and metadata for hybrid search.
 * 
 * @param text - Markdown text to chunk
 * @param metadata - Document metadata to include in each chunk
 * @returns Array of Qdrant chunks ready for ingestion
 * 
 * @example
 * ```typescript
 * const chunks = chunkByHeaders(markdownText, documentMetadata);
 * console.log(`Created ${chunks.length} chunks`);
 * ```
 */
export function chunkByHeaders(text: string, metadata: DocumentMetadata): QdrantChunk[] {
  const chunks: QdrantChunk[] = [];
  const timestamp = new Date().toISOString();
  
  try {
    // Parse markdown into sections
    const sections = parseMarkdownSections(text);
    
    if (sections.length === 0) {
      // Fallback: treat entire document as one section
      const fallbackSection: MarkdownSection = {
        title: metadata.title || 'Document',
        level: 1,
        content: text,
        startPos: 0,
        endPos: text.length,
        tokenCount: countTokens(text)
      };
      sections.push(fallbackSection);
    }
    
    let globalChunkIndex = 0;
    
    // Process each section
    for (const section of sections) {
      let sectionChunks: string[] = [];
      
      // IMPORTANT: Recount tokens from actual content (don't trust pre-calculated value)
      const actualTokenCount = countTokens(section.content);
      
      if (actualTokenCount <= TARGET_CHUNK_SIZE) {
        // Section fits in one chunk
        console.log(`   Section "${section.title}" fits in one chunk (${actualTokenCount} tokens)`);
        sectionChunks = [section.content];
      } else {
        // Split large section
        console.log(`   Section "${section.title}" needs splitting (${actualTokenCount} tokens > ${TARGET_CHUNK_SIZE})`);
        sectionChunks = splitSection(section.content, TARGET_CHUNK_SIZE, OVERLAP_SIZE);
        
        // Verify split actually worked
        const oversizedChunks = sectionChunks.filter(chunk => countTokens(chunk) > MAX_CHUNK_SIZE);
        if (oversizedChunks.length > 0) {
          console.error(`   ❌ WARNING: splitSection failed to split properly!`);
          oversizedChunks.forEach((chunk, idx) => {
            const tokens = countTokens(chunk);
            console.error(`      Oversized chunk ${idx}: ${tokens} tokens (max: ${MAX_CHUNK_SIZE})`);
          });
          
          // Emergency: Force split oversized chunks by sentences
          const repairedChunks: string[] = [];
          for (const chunk of sectionChunks) {
            const chunkTokens = countTokens(chunk);
            if (chunkTokens > MAX_CHUNK_SIZE) {
              console.log(`   🔧 Force-splitting oversized chunk (${chunkTokens} tokens) by sentences...`);
              // Split by sentences as first attempt
              const sentences = chunk.split(/(?<=[.!?])\s+/);
              let currentChunk = '';
              let currentTokens = 0;
              
              for (const sentence of sentences) {
                const sentenceTokens = countTokens(sentence);
                if (currentTokens + sentenceTokens > TARGET_CHUNK_SIZE && currentChunk) {
                  repairedChunks.push(currentChunk.trim());
                  currentChunk = sentence;
                  currentTokens = sentenceTokens;
                } else {
                  currentChunk += (currentChunk ? ' ' : '') + sentence;
                  currentTokens += sentenceTokens;
                }
              }
              if (currentChunk.trim()) {
                repairedChunks.push(currentChunk.trim());
              }
            } else {
              repairedChunks.push(chunk);
            }
          }
          
          // Secondary fallback: Split by character count if sentence splitting still failed
          const finalChunks: string[] = [];
          for (const chunk of repairedChunks) {
            const chunkTokens = countTokens(chunk);
            if (chunkTokens > MAX_CHUNK_SIZE) {
              console.warn(`   ⚠️  Chunk still oversized (${chunkTokens} tokens) after sentence split. Using character-based split...`);
              // Brute force: split by character count
              // Approximate: 1 token ≈ 4 characters, target 400 tokens = ~1600 chars
              const targetChars = TARGET_CHUNK_SIZE * 4;
              let position = 0;
              
              while (position < chunk.length) {
                const slice = chunk.substring(position, position + targetChars);
                const sliceTokens = countTokens(slice);
                
                if (sliceTokens > MAX_CHUNK_SIZE) {
                  // Still too big, reduce further
                  const safeChars = Math.floor(targetChars * (TARGET_CHUNK_SIZE / sliceTokens));
                  finalChunks.push(chunk.substring(position, position + safeChars));
                  position += safeChars;
                } else {
                  finalChunks.push(slice);
                  position += targetChars;
                }
              }
              console.log(`   ✅ Character-based split complete: ${chunkTokens} tokens → ${finalChunks.length - (finalChunks.length - 1)} chunks`);
            } else {
              finalChunks.push(chunk);
            }
          }
          
          sectionChunks = finalChunks;
          console.log(`   ✅ Force-split complete: ${sectionChunks.length} chunks`);
        }
      }
      
      // Create chunk objects for each section chunk
      for (let i = 0; i < sectionChunks.length; i++) {
        const chunkContent = sectionChunks[i].trim();
        
        // Handle small chunks intelligently
        const tokenCount = countTokens(chunkContent);
        
        console.log(`📊 Processing chunk ${i}: ${tokenCount} tokens from section: ${section.title}`);
        
        if (tokenCount < MIN_CHUNK_SIZE) {
          // Try merging with next chunk to preserve context
          const nextChunkIndex = i + 1;
          if (nextChunkIndex < sectionChunks.length) {
            const nextChunk = sectionChunks[nextChunkIndex].trim();
            const nextChunkTokens = countTokens(nextChunk);
            
            console.log(`   └─ Small chunk detected. Next chunk has ${nextChunkTokens} tokens`);
            
            // IMPORTANT: Only merge if BOTH chunks are small AND combined size is safe
            // Don't merge if next chunk is already large (might have been merged before)
            if (nextChunkTokens < MAX_CHUNK_SIZE - 100) { // Leave buffer for merging
              const mergedContent = chunkContent + '\n\n' + nextChunk;
              const mergedTokens = countTokens(mergedContent);
              
              console.log(`   └─ Merge check: ${tokenCount} + ${nextChunkTokens} = ${mergedTokens} tokens (limit: ${MAX_CHUNK_SIZE})`);
              
              // If merge stays within limits, do it
              if (mergedTokens <= MAX_CHUNK_SIZE) {
                console.log(`   ✅ MERGE SUCCESS: Creating merged chunk of ${mergedTokens} tokens`);
                // Replace next chunk with merged version and skip current
                sectionChunks[nextChunkIndex] = mergedContent;
                continue;
              } else {
                console.log(`   ❌ MERGE BLOCKED: Would exceed limit (${mergedTokens} > ${MAX_CHUNK_SIZE})`);
              }
            } else {
              console.log(`   ❌ MERGE BLOCKED: Next chunk too large (${nextChunkTokens} >= ${MAX_CHUNK_SIZE - 100})`);
            }
          }
          
          // Can't merge - decide to keep or skip based on size
          if (tokenCount < TINY_CHUNK_THRESHOLD) {
            console.log(`   ⏭️  SKIPPING: Chunk too tiny (${tokenCount} < ${TINY_CHUNK_THRESHOLD} tokens)`);
            continue;
          }
          
          // Keep medium-small chunks (15-100 tokens) - they have meaningful content
          console.log(`   ✅ KEEPING: Small but meaningful chunk (${tokenCount} tokens)`);
        }
        
        // splitSection already handles overlap, so use content as-is
        const finalContent = chunkContent;
        
        // Generate chunk metadata
        const chunkMetadata: ChunkMetadata = {
          source_file: metadata.filename,
          section_title: section.title,
          chunk_index: globalChunkIndex,
          total_chunks: 0, // Will be updated after all chunks are created
          char_count: finalContent.length,
          token_count: countTokens(finalContent),
          chunk_hash: generateChunkHash(finalContent),
          ingestion_timestamp: timestamp
        };
        
        // Create Qdrant chunk with valid UUID
        const qdrantChunk: QdrantChunk = {
          id: randomUUID(),
          content: finalContent,
          dense_vector: [], // Will be populated during embedding
          sparse_vector: {}, // Will be populated during embedding
          document_metadata: metadata,
          chunk_metadata: chunkMetadata
        };
        
        chunks.push(qdrantChunk);
        globalChunkIndex++;
      }
    }
    
    // Update total_chunks in all chunk metadata
    const totalChunks = chunks.length;
    chunks.forEach(chunk => {
      chunk.chunk_metadata.total_chunks = totalChunks;
    });
    
    // Log all final chunk sizes for debugging
    console.log(`\n📋 Final chunk summary for ${metadata.filename}:`);
    chunks.forEach((chunk, idx) => {
      const tokens = chunk.chunk_metadata.token_count;
      const status = tokens > MAX_CHUNK_SIZE ? '❌ OVERSIZED' : tokens > MAX_CHUNK_SIZE - 50 ? '⚠️  NEAR LIMIT' : '✅';
      console.log(`   Chunk ${idx}: ${tokens} tokens ${status}`);
    });
    console.log(`Successfully created ${totalChunks} chunks from document: ${metadata.filename}\n`);
    
    return chunks;
    
  } catch (error) {
    console.error('Error during chunking:', error);
    throw new Error(`Failed to chunk document ${metadata.filename}: ${error instanceof Error ? error.message : 'Unknown error'}`);
  }
}

/**
 * Utility function to analyze chunk statistics for debugging and optimization.
 * 
 * @param chunks - Array of chunks to analyze
 * @returns Statistics about the chunks
 */
export function analyzeChunks(chunks: QdrantChunk[]) {
  if (chunks.length === 0) {
    return {
      totalChunks: 0,
      avgTokens: 0,
      avgChars: 0,
      minTokens: 0,
      maxTokens: 0,
      tokenDistribution: []
    };
  }
  
  const tokenCounts = chunks.map(chunk => chunk.chunk_metadata.token_count);
  const charCounts = chunks.map(chunk => chunk.chunk_metadata.char_count);
  
  const totalTokens = tokenCounts.reduce((sum, count) => sum + count, 0);
  const totalChars = charCounts.reduce((sum, count) => sum + count, 0);
  
  return {
    totalChunks: chunks.length,
    avgTokens: Math.round(totalTokens / chunks.length),
    avgChars: Math.round(totalChars / chunks.length),
    minTokens: Math.min(...tokenCounts),
    maxTokens: Math.max(...tokenCounts),
    totalTokens,
    totalChars,
    tokenDistribution: tokenCounts.sort((a, b) => a - b)
  };
}

/**
 * Validate chunks for quality issues
 * @param chunks - Chunks to validate
 * @param maxChunkSize - Maximum allowed chunk size in tokens (default: 480 = 400 + 80 overlap)
 * @returns Validation report with warnings and errors
 */
export function validateChunks(chunks: QdrantChunk[], maxChunkSize: number = 480) {
  const issues: string[] = [];
  const warnings: string[] = [];
  
  for (const chunk of chunks) {
    const { token_count, char_count, chunk_index } = chunk.chunk_metadata;
    
    // Check for overly small chunks
    if (token_count < MIN_CHUNK_SIZE) {
      warnings.push(`Chunk ${chunk_index} is very small (${token_count} tokens)`);
    }
    
    // Check for overly large chunks
    if (token_count > maxChunkSize) {
      issues.push(`Chunk ${chunk_index} exceeds maximum size (${token_count} tokens, max: ${maxChunkSize})`);
    }
    
    // Check for empty content
    if (!chunk.content.trim()) {
      issues.push(`Chunk ${chunk_index} has empty content`);
    }
    
    // Check for reasonable char/token ratio
    const ratio = char_count / token_count;
    if (ratio < 2 || ratio > 8) {
      warnings.push(`Chunk ${chunk_index} has unusual char/token ratio: ${ratio.toFixed(2)}`);
    }
  }
  
  return {
    isValid: issues.length === 0,
    issues,
    warnings,
    totalChunks: chunks.length
  };
}