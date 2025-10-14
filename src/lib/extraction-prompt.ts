import { getExistingMaterials, getExistingTopics, getExistingSegments, getCustomTypeCounts } from './dynamic-values';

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
  
  // Get existing values efficiently from metadata_custom table (top 30 each)
  const [materials, topics, segments] = await Promise.all([
    getExistingMaterials({ topN: 30 }),
    getExistingTopics({ topN: 30 }),
    getExistingSegments({ topN: 30 })
  ]);

  // Get total counts for verbose logging
  const counts = verbose ? await getCustomTypeCounts() : { materials: materials.length, topics: topics.length, segments: segments.length };
  
  const statsNote = verbose
    ? `\n(Showing top 30 most frequent values. Total in DB: ${counts.materials} materials, ${counts.topics} topics, ${counts.segments} segments)\n`
    : '';

  return `You are a scientific document metadata extraction expert. Analyze the document and return ONLY valid JSON matching this schema:

\`\`\`json
{
  "material_types": ["Creatine", "HMB", "Beta-Alanine"],
  "material_types_custom": ["string array - custom materials not in the enum above"],
  "document_type": "study" | "overview" | "guideline" | "news" | "other",
  "title": "string (1-200 characters)",
  "year": number | null (1900-2100, or null if not found),
  "relevant_segments": ["seniors_55" | "women_30_55" | "knowledge_workers" | "athletes" | "post_menopause" | "young_adults_18_25" | "college_students"],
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
${formatValueList(materials)}

**Previously Seen Topics** (use these EXACT terms if applicable):
${formatValueList(topics)}

**Previously Seen Segments** (use these EXACT terms if applicable):
${formatValueList(segments)}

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

3. **Material Handling (IMPORTANT CHANGE)**
   - material_types: Array of known materials ["Creatine", "HMB", "Beta-Alanine"]
   - material_types_custom: Array of custom materials not in the enum (max 10 items)
   - For combinations like "Creatine and HMB": use material_types: ["Creatine", "HMB"]
   - For unknown materials: use material_types_custom: ["Whey Protein", "Collagen"]
   - topics_custom: Max 20 items (only truly relevant topics)
   - relevant_segments_custom: Max 10 items
   - De-duplicate: Don't repeat values across enum and custom arrays

4. **Segment Selection Guidelines**
   - "young_adults_18_25": Studies with participants aged 18-25, college-aged adults
   - "college_students": University/academic-based research, student populations
   - "athletes": Sports performance studies, athletic populations
   - "seniors_55": Studies with participants 55+ years old
   - "women_30_55": Women-specific studies aged 30-55
   - "knowledge_workers": Office workers, cognitive workers, professionals
   - "post_menopause": Post-menopausal women studies

5. **Data Quality**
   - Extract year from publication date, DOI, or references
   - If no clear publication year is found, set year to null
   - For title: Use main document title or create descriptive one (50-150 chars ideal)
   - For is_core_reference: true if comprehensive meta-analysis, authoritative guideline, or foundational study

6. **Return Format**
   - ONLY valid JSON, no markdown, no explanations
   - Use double quotes for all strings
   - Arrays must contain valid enum values or strings matching the format above
${
  includeExamples
    ? `
━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
📖 EXAMPLES
━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━

**Example 1: Single Creatine study**
\`\`\`json
{
  "material_types": ["Creatine"],
  "document_type": "study",
  "title": "Effects of Creatine Supplementation on Cognitive Performance in Older Adults",
  "year": 2023,
  "relevant_segments": ["seniors_55"],
  "topics": ["cognitive", "muscle"],
  "topics_custom": ["Memory"],
  "is_core_reference": false
}
\`\`\`

**Example 2: Combination study (Creatine + HMB)**
\`\`\`json
{
  "material_types": ["Creatine", "HMB"],
  "document_type": "study",
  "title": "Combined Creatine and HMB Supplementation in Athletes",
  "year": 2024,
  "relevant_segments": ["athletes"],
  "topics": ["muscle", "fatigue"],
  "topics_custom": ["Recovery", "Strength"],
  "is_core_reference": false
}
\`\`\`

**Example 3: Custom material (Whey Protein)**
\`\`\`json
{
  "material_types_custom": ["Whey Protein"],
  "document_type": "study",
  "title": "Whey Protein and Muscle Recovery in Athletes",
  "year": 2024,
  "relevant_segments": ["athletes"],
  "topics": ["muscle"],
  "topics_custom": ["Recovery", "Post-Exercise"],
  "is_core_reference": false
}
\`\`\`

**Example 4: Mixed enum + custom materials**
\`\`\`json
{
  "material_types": ["Beta-Alanine"],
  "material_types_custom": ["Collagen Type II"],
  "document_type": "study",
  "title": "Beta-Alanine and Collagen for Joint Health in Athletes",
  "year": 2024,
  "relevant_segments": ["athletes"],
  "topics": ["fatigue", "bone_health"],
  "topics_custom": ["Joint Health"],
  "is_core_reference": false
}
\`\`\`

**Example 5: College-aged participants study**
\`\`\`json
{
  "material_types": ["Creatine"],
  "document_type": "study",
  "title": "Creatine Supplementation and Cognitive Performance in College-Aged Adults",
  "year": 2025,
  "relevant_segments": ["young_adults_18_25"],
  "topics": ["cognitive"],
  "topics_custom": ["Reaction Time", "Executive Function"],
  "is_core_reference": false
}
\`\`\`

**Example 6: University-based research**
\`\`\`json
{
  "material_types": ["HMB"],
  "document_type": "study",
  "title": "HMB Effects on Academic Performance in University Students",
  "year": 2024,
  "relevant_segments": ["college_students"],
  "topics": ["cognitive", "fatigue"],
  "topics_custom": ["Academic Performance", "Study Focus"],
  "is_core_reference": false
}
\`\`\`

**Example 7: Document without clear publication year**
\`\`\`json
{
  "material_types": ["Creatine"],
  "document_type": "study",
  "title": "Cognitive Effects of Creatine in Athletic Performance",
  "year": null,
  "relevant_segments": ["athletes"],
  "topics": ["cognitive", "muscle"],
  "topics_custom": ["Athletic Performance"],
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