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
  const { verbose = false } = options;
  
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

  return `You are a scientific document metadata extraction expert. Return ONLY valid JSON:

{
  "material_types": ["string array - max 10"],
  "document_type": "study" | "overview" | "guideline" | "other",
  "title": "string (1-200 chars)",
  "year": number | null (1900-2100),
  "relevant_segments": ["string array - max 10"],
  "topics": ["string array - max 10"]
}

━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
🔑 MANDATORY: REUSE EXISTING VALUES (No Synonyms!)
━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━

**Check First - Previously Seen Materials:**${statsNote}
${formatValueList(materials)}

**Check First - Previously Seen Topics:**
${formatValueList(topics)}

**Check First - Previously Seen Segments:**
${formatValueList(segments)}

━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
📋 EXTRACTION RULES
━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━

**1. MATERIAL NAMING (use generic unless comparing types)**
✅ Correct: "Creatine" (default), "HMB", "Whey Protein", "Beta-Alanine"
❌ Wrong: "Creatine Monohydrate", "Whey Isolate" (unless study compares forms)
Exception: Always specify Collagen type → "Collagen Type I", "Collagen Type II"
Combinations: "Creatine + HMB study" → ["Creatine", "HMB"]

**2. TOPIC STANDARDIZATION (lowercase_with_underscores; controlled expansion)**

**Priority (apply in order):**
1. **Exact match** → Reuse from Previously Seen Topics
2. **Synonym/variant** → Map to parent term (see examples below)
3. **New topic** → Create ONLY if ALL criteria met:
   - Not a synonym of existing topic
   - Format: 1-3 words, lowercase_with_underscores, no double underscores
   - Prefer broader terms (e.g., "cognitive" over "cognitive_function")
   - Not a segment or material name

**Limits:**
- Pick 2-10 topics total per document
- Max 5 brand-new topic per document
- If unsure, map to nearest parent or omit

**Mapping Examples (synonym→parent):**
- muscle_mass, skeletal_muscle, lean_mass → muscle
- cognitive_function, mental_performance → cognitive
- heart_health, cardiac_function, CV_health → cardiovascular
- sleep_quality, sleep_duration → sleep
- kidney_function, renal_health → renal_function
- hair_follicle_health, alopecia → hair_loss
- glycemic_control, insulin_resistance, fasting_glucose → glucose_control

**New Topics Allowed (if genuinely distinct):**
✅ executive_function, reaction_time, dht, igf1, pharmacokinetics, circadian_rhythm, mitochondrial_biogenesis
❌ muscle_function (map to muscle), sleep_architecture (map to sleep)

**3. SEGMENT SELECTION (pick primary population)**
- young_adults_18_25: Ages 18-25, college students, university participants
- athletes: Sports performance, athletic populations
- adults_30_55: Adults aged 30-55
- seniors_55: Ages 55+, elderly, older adults
- sarcopenia_frailty: Older adults at risk of muscle loss
- women_30_55: Women-specific studies aged 30-55
- knowledge_workers: Office workers, professionals, desk workers
- post_menopause: Post-menopausal women
- vegetarian_vegan_adults: Plant-based diet adults
- children_8_18: Adolescents and children 8-18
- metabolic_risk_adults: Prediabetes, metabolic syndrome
- injury_rehab: Injury rehabilitation
- tactical_personnel: Military, firefighters, police

If multiple apply, use max 5 segments

**Creating New Segments (only if no existing match):**
- Check existing segments first - map to closest match if possible
- Create new ONLY if genuinely distinct population not covered above
- Format: lowercase_with_underscores, 2-4 words max
- Must be: demographic/life stage/occupation/health condition
- Examples of valid new segments: pregnant_women, shift_workers, endurance_athletes
- Max 3 brand-new segment per document

❌ Don't create: study_specific ("our_cohort"), methodology ("double_blind"), outcomes ("high_responders")

**4. YEAR EXTRACTION (priority order)**
1. Publication date in text
2. DOI date (yyyy in DOI)
3. "Received/Accepted" dates  
4. If none found → null

━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
❌ COMMON MISTAKES TO AVOID
━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━

Wrong: {"topics": ["muscle", "skeletal_muscle", "muscle_mass"]}
Right: {"topics": ["muscle", "strength"]}

Wrong: {"material_types": ["Creatine Monohydrate", "Creatine HCl"]}
Right: {"material_types": ["Creatine"]} (unless comparing forms)

Wrong: {"topics": ["Hair Loss", "Hair Follicle Health"]} (Title Case + duplicate)
Right: {"topics": ["hair_loss"]} (lowercase, one term)

Wrong: {"relevant_segments": ["young_adults_18_30", "college_students"]}
Right: {"relevant_segments": ["young_adults_18_25"]} (standardized term)

Wrong: {"topics": ["cognitive", "cognitive_function", "mental_performance", "memory", "focus", "reaction_time", "executive_function"]} (too many, synonyms)
Right: {"topics": ["cognitive", "memory", "reaction_time"]} (2-5 topics, distinct concepts)

━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
📄 DOCUMENT

${documentText}

━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━

Return ONLY valid JSON (no markdown, no explanations):`;
}