/**
 * Utility functions for formatting and displaying token usage information
 */

export interface TokenUsage {
  prompt_tokens: number;
  completion_tokens: number;
  total_tokens: number;
  cleaning_tokens?: number;
}

/**
 * Formats token usage for display in notifications or UI
 */
export function formatTokenUsage(usage: TokenUsage): string {
  const { total_tokens, cleaning_tokens } = usage;
  const totalUsed = total_tokens + (cleaning_tokens || 0);
  
  let description = `Used ${totalUsed.toLocaleString()} tokens`;
  
  if (cleaning_tokens) {
    description += ` (${total_tokens.toLocaleString()} extraction + ${cleaning_tokens.toLocaleString()} cleaning)`;
  }
  
  return description;
}

/**
 * Formats token usage for console logging
 */
export function formatTokenUsageForLog(usage: TokenUsage): string {
  const { total_tokens, cleaning_tokens } = usage;
  const totalUsed = total_tokens + (cleaning_tokens || 0);
  
  return `Token Usage - Total: ${totalUsed.toLocaleString()} (${total_tokens.toLocaleString()} extraction${cleaning_tokens ? ` + ${cleaning_tokens.toLocaleString()} cleaning` : ''})`;
}

/**
 * Gets token usage efficiency (tokens per character)
 */
export function getTokenEfficiency(usage: TokenUsage, contentLength: number): number {
  const totalTokens = usage.total_tokens + (usage.cleaning_tokens || 0);
  return contentLength > 0 ? totalTokens / contentLength : 0;
}

/**
 * Categorizes token usage as low, normal, or high
 */
export function categorizeTokenUsage(totalTokens: number): 'low' | 'normal' | 'high' {
  if (totalTokens < 1000) return 'low';
  if (totalTokens < 5000) return 'normal';
  return 'high';
}

/**
 * Gets color class for token usage display
 */
export function getTokenUsageColor(totalTokens: number): string {
  const category = categorizeTokenUsage(totalTokens);
  switch (category) {
    case 'low': return 'text-green-600';
    case 'normal': return 'text-blue-600';
    case 'high': return 'text-amber-600';
  }
}