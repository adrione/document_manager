#!/usr/bin/env tsx

/**
 * Test metadata extraction with college-aged adults document
 * Run with: npx tsx scripts/test-college-extraction.ts
 */

import { getOpenAIClient } from '../src/lib/openai';

async function testCollegeExtraction() {
  console.log('🧪 Testing metadata extraction with college-aged adults document...\n');

  const testMarkdown = `# Mid-Atlantic Regional Chapter of the American College of Sports Medicine

Annual Scientific Meeting, November 7<sup>th</sup> – 8<sup>th</sup>, 2025  
Conference Proceedings  
International Journal of Exercise Science, Volume 9, Issue 14

# Creatine Supplementation and Cognitive Performance: Findings from a Three-Week Trial in College-Aged Adults

Emily G. Larson<sup>1</sup>, Wyatt C. Barzak<sup>1</sup>, Dalton M. Bish<sup>1</sup>, Elizabeth E. Geer<sup>1</sup>, Victoria C. Pekrul<sup>1</sup>, Hayden D. Gerhart<sup>1</sup>, Jeff D. Buxton<sup>1</sup>, Philip J. Prins<sup>1</sup>, Eric S. Rawson<sup>2</sup>. <sup>1</sup>Grove City College, Grove City, PA, <sup>2</sup>Messiah University, Mechanicsburg, PA

Creatine monohydrate (CM) supplementation is well-established for enhancing muscular performance, but its cognitive effects are unclear. **PURPOSE:** This study examined the impact of a three-week CM supplementation protocol on reaction time and executive function in healthy, college-aged adults. **METHODS:** Twenty-six participants (15 males, 11 females; age: 20.46 ± 1.43 yrs; height: 173.05 ± 7.36 cm; mass: 78.43 ± 14.93 kg) were randomly assigned to receive either CM (n=14: 10 g/day for 2 weeks, then 5 g/day for 1 week) or placebo (n=12). Reaction time and cognitive outcomes were assessed weekly using wireless LED targets and computerized reaction time tasks and measures of executive function (Switching Task and Stroop Test). **RESULTS:** Significant group × time interactions were observed for the Switching Task assessment (p≤0.005). In the CM group, average reaction time did not differ from baseline to session 1 but improved by session 3 (Δ=–289.6 ms), whereas the PLA group demonstrated progressive improvement across all sessions (Δ = –364.7 ms at session 3 vs baseline). Main effects of time were also significant (p≤0.001), with session 3 scores higher than both baseline and session 1, and session 2 higher than baseline. For Stroop performance and simple reaction time (best and average), no group × time interactions or group main effects were observed. Only main effects of time were noted (p≤0.009), indicating generalized improvement across sessions irrespective of supplementation. **CONCLUSION:** While CM supplementation did not yield consistent group-level improvements, the observed group × time interactions suggest potential session-specific effects. These findings suggest possible cognitive effects emerging after sustained supplementation and warrant further trials with longer protocols. **SIGNIFICANCE/NOVELTY:** This is the first study to evaluate a structured CM loading and maintenance protocol on cognition in college-aged adults, highlighting potential time-dependent effects.

The authors declare no conflict of interest.`;

  try {
    const openaiClient = getOpenAIClient();
    const result = await openaiClient.extractMetadata(testMarkdown);

    if (result.success) {
      console.log('✅ SUCCESS! Metadata extraction completed without validation errors');
      console.log('\n📋 Extracted Metadata:');
      console.log(JSON.stringify(result.metadata, null, 2));
      
      // Specifically check if relevant_segments was populated
      if (result.metadata.relevant_segments && result.metadata.relevant_segments.length > 0) {
        console.log(`\n🎯 Relevant Segments: [${result.metadata.relevant_segments.join(', ')}]`);
        
        if (result.metadata.relevant_segments.includes('young_adults_18_25')) {
          console.log('✅ PERFECT! Correctly identified as "young_adults_18_25"');
        } else if (result.metadata.relevant_segments.includes('college_students')) {
          console.log('✅ GREAT! Correctly identified as "college_students"');
        } else {
          console.log('ℹ️  Assigned to different segment:', result.metadata.relevant_segments);
        }
      } else {
        console.log('❌ No relevant segments identified - this shouldn\'t happen');
      }

      // Check cleaned markdown
      console.log(`\n📄 Content Processing:`);
      console.log(`   Original: ${testMarkdown.length} chars`);
      console.log(`   Cleaned:  ${result.cleanedMarkdown.length} chars`);
      const reduction = Math.round((1 - result.cleanedMarkdown.length / testMarkdown.length) * 100);
      console.log(`   Reduction: ${reduction}% smaller`);

    } else {
      console.log('❌ FAILED! Validation errors:');
      result.errors?.forEach(error => console.log(`   - ${error}`));
    }

  } catch (error) {
    console.error('❌ Test failed with error:', error);
    process.exit(1);
  }
}

testCollegeExtraction();