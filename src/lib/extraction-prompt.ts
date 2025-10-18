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
  "material_types": ["string array - materials used in the study (e.g., Creatine, HMB, Beta-Alanine, Whey Protein)"],
  "document_type": "study" | "overview" | "guideline" | "news" | "other",
  "title": "string (1-200 characters)",
  "year": number | null (1900-2100, or null if not found),
  "relevant_segments": ["string array - target populations (e.g., seniors_55, athletes, knowledge_workers)"],
  "topics": ["string array - health topics (e.g., cognitive, muscle, bone_health, fatigue)"]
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

3. **Material Handling**
   - material_types: Array of all materials (max 10 items)
   - Use consistent naming: "Creatine", "HMB", "Beta-Alanine", "Whey Protein", "Collagen"
   - For combinations like "Creatine and HMB": use ["Creatine", "HMB"]
   - topics: Max 10 items
   - relevant_segments: Max 10 items

4. **Segment Selection Guidelines**
   - "young_adults_18_30": Studies with participants aged 18-25 or college adults
   - "athletes": Sports performance studies, athletic populations
   - "seniors_55": Studies with participants 55+ years old
   - "sarcopenia_frailty": older adults at risk of muscle loss
   - "women_30_55": Women-specific studies aged 30-55
   - "knowledge_workers": Office workers, cognitive workers, professionals
   - "post_menopause": Post-menopausal women studies
   - "vegetarian_vegan_adults": Vegetarian and vegan adults studies
   - "vegetarian_vegan_children": Vegetarian and vegan children studies
   - "peri_menopause": Perimenopausal women studies
   - "children_8_18": Children and adolescents studies aged 8-18
   - "children_0_8": Children and adolescents studies aged 0-8
   - "sleep_deprived": Sleep deprived studies
   - "shift_workers_sleep_deprived": shift workers sleep deprived studies
   - "metabolic_risk_adults": metabolic risk adults studies
   - "injury_rehab": Injury rehabilitation studies
   - "tactical_personnel": military, firefighters, police, SWAT, special forces

5. **Data Quality**
   - Extract year from publication date, DOI, or references
   - If no clear publication year is found, set year to null
   - For title: Use main document title or create descriptive one (50-150 chars ideal)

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
  "topics": ["cognitive", "muscle", "memory"]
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
  "topics": ["muscle", "fatigue", "recovery", "strength"]
}
\`\`\`

**Example 3: Whey Protein study**
\`\`\`json
{
  "material_types": ["Whey Protein"],
  "document_type": "study",
  "title": "Whey Protein and Muscle Recovery in Athletes",
  "year": 2024,
  "relevant_segments": ["athletes"],
  "topics": ["muscle", "recovery", "post-exercise"]
}
\`\`\`

**Example 4: Multiple materials**
\`\`\`json
{
  "material_types": ["Beta-Alanine", "Collagen Type II"],
  "document_type": "study",
  "title": "Beta-Alanine and Collagen for Joint Health in Athletes",
  "year": 2024,
  "relevant_segments": ["athletes"],
  "topics": ["fatigue", "bone_health", "joint_health"]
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
  "topics": ["cognitive", "reaction_time", "executive_function"]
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
  "topics": ["cognitive", "fatigue", "academic_performance", "study_focus"]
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
  "topics": ["cognitive", "muscle", "athletic_performance"]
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