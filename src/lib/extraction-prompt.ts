import { getExistingCustomValues, type ExistingCustomValues } from './dynamic-values';

interface PromptOptions {
  includeExamples?: boolean;
  verbose?: boolean;
}

function formatValueList(values: string[], emptyMessage = '(None yet - you may create new ones)'): string {
  if (values.length === 0) return emptyMessage;
  return values.map(v => `  - "${v}"`).join('\n');
}

export async function buildExtractionPrompt(
  documentText: string,
  options: PromptOptions = {}
): Promise<string> {
  const { includeExamples = true, verbose = false } = options;
  
  // Get existing values (top 30 most frequent)
  const existingValues = await getExistingCustomValues({
    topN: 30,
    minOccurrences: 2
  });

  const statsNote = verbose
    ? `\n(Showing top 30 most frequent values. Total in DB: ${existingValues.materials.length} materials, ${existingValues.topics.length} topics, ${existingValues.segments.length} segments)\n`
    : '';

  return `You are a scientific document metadata extraction expert. Analyze the document and return ONLY valid JSON matching this schema:

\`\`\`json
{
  "material_type": "Creatine" | "HMB" | "Beta-Alanine" | "Other",
  "material_type_custom": "string (REQUIRED if material_type is 'Other')",
  "document_type": "study" | "overview" | "guideline" | "news" | "other",
  "title": "string (1-200 characters)",
  "year": number (1900-2100),
  "relevant_segments": ["seniors_55" | "women_30_55" | "knowledge_workers" | "athletes" | "post_menopause"],
  "relevant_segments_custom": ["string array - additional population groups"],
  "topics": ["cognitive" | "muscle" | "bone_health" | "fatigue" | "metabolism" | "safety"],
  "topics_custom": ["string array - additional health areas"],
  "is_core_reference": boolean
}
\`\`\`

━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
🔑 CRITICAL: REUSE EXISTING CUSTOM VALUES!
━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━

**Previously Seen Materials** (use these EXACT terms if applicable):${statsNote}
${formatValueList(existingValues.materials)}

**Previously Seen Topics** (use these EXACT terms if applicable):
${formatValueList(existingValues.topics)}

**Previously Seen Segments** (use these EXACT terms if applicable):
${formatValueList(existingValues.segments)}

━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
📋 EXTRACTION RULES
━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━

1. **Check Existing Values First**
   - If document mentions "Whey Protein" and it's in the list → use it EXACTLY
   - If document mentions "Heart Health" and "Cardiovascular Health" exists → use "Cardiovascular Health"
   - Avoid synonyms: Don't create "Sleep Quality" if "Sleep" exists

2. **Creating New Values**
   - Only create NEW custom values if no existing match
   - Use consistent Title Case: "Vitamin D3" not "vitamin d3"
   - Be specific: "Whey Protein Isolate" not just "Protein"
   - Keep concise: 2-60 characters, no special punctuation

3. **Custom Value Rules**
   - material_type_custom: REQUIRED when material_type = "Other", FORBIDDEN otherwise
   - topics_custom: Max 20 items (only truly relevant topics)
   - relevant_segments_custom: Max 10 items
   - De-duplicate: Don't repeat values across enum and custom arrays

4. **Data Quality**
   - Extract year from publication date, DOI, or references
   - For title: Use main document title or create descriptive one (50-150 chars ideal)
   - For is_core_reference: true if comprehensive meta-analysis, authoritative guideline, or foundational study

5. **Return Format**
   - ONLY valid JSON, no markdown, no explanations
   - Use double quotes for all strings
   - Arrays must contain valid enum values or strings matching the format above
${
  includeExamples
    ? `
━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
📖 EXAMPLES
━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━

**Example 1: Creatine study with existing topic**
\`\`\`json
{
  "material_type": "Creatine",
  "document_type": "study",
  "title": "Effects of Creatine Supplementation on Cognitive Performance in Older Adults",
  "year": 2023,
  "relevant_segments": ["seniors_55"],
  "topics": ["cognitive", "muscle"],
  "topics_custom": ["Memory"],
  "is_core_reference": false
}
\`\`\`

**Example 2: New material (Whey Protein) - First time**
\`\`\`json
{
  "material_type": "Other",
  "material_type_custom": "Whey Protein",
  "document_type": "study",
  "title": "Whey Protein and Muscle Recovery in Athletes",
  "year": 2024,
  "relevant_segments": ["athletes"],
  "topics": ["muscle"],
  "topics_custom": ["Recovery", "Post-Exercise"],
  "is_core_reference": false
}
\`\`\`

**Example 3: Reusing existing "Whey Protein" value**
\`\`\`json
{
  "material_type": "Other",
  "material_type_custom": "Whey Protein",
  "document_type": "overview",
  "title": "Systematic Review of Whey Protein Benefits",
  "year": 2024,
  "relevant_segments": ["athletes", "seniors_55"],
  "topics": ["muscle", "metabolism"],
  "topics_custom": ["Recovery"],
  "is_core_reference": true
}
\`\`\`

**Example 4: Beta-Alanine (no custom material needed)**
\`\`\`json
{
  "material_type": "Beta-Alanine",
  "document_type": "study",
  "title": "Beta-Alanine Supplementation Effects on Exercise Fatigue",
  "year": 2022,
  "relevant_segments": ["athletes"],
  "topics": ["fatigue", "muscle"],
  "is_core_reference": false
}
\`\`\`
`
    : ''
}
━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
📄 DOCUMENT TO ANALYZE
━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━

${documentText}

━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━

Return ONLY the JSON object, nothing else:`;
}