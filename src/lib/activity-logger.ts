/**
 * Activity logging utilities for tracking document processing steps
 */

export interface ActivityStep {
  step: string;
  timestamp: string;
  status: 'started' | 'completed' | 'failed';
  message?: string;         // Optional descriptive message
  chars_before?: number;
  chars_after?: number;
  reduction_percent?: number;
  tokens_used?: number;
  cleaning_tokens?: number;
  extraction_tokens?: number;
  metadata?: Record<string, unknown>;
  error?: string;
  duration_ms?: number;
}

export interface ActivityLog {
  steps: ActivityStep[];
  errors: string[];
  total_tokens: number;
  created_at: string;
  updated_at: string;
}

/**
 * Creates a new activity log
 */
export function createActivityLog(): ActivityLog {
  return {
    steps: [],
    errors: [],
    total_tokens: 0,
    created_at: new Date().toISOString(),
    updated_at: new Date().toISOString()
  };
}

/**
 * Parses activity log from JSON string
 */
export function parseActivityLog(logString: string | null): ActivityLog {
  if (!logString) {
    return createActivityLog();
  }

  try {
    const parsed = JSON.parse(logString);
    return {
      steps: parsed.steps || [],
      errors: parsed.errors || [],
      total_tokens: parsed.total_tokens || 0,
      created_at: parsed.created_at || new Date().toISOString(),
      updated_at: parsed.updated_at || new Date().toISOString()
    };
  } catch (error) {
    console.error('Failed to parse activity log:', error);
    return createActivityLog();
  }
}

/**
 * Adds a step to the activity log
 */
export function addActivityStep(
  log: ActivityLog, 
  step: Omit<ActivityStep, 'timestamp'>
): ActivityLog {
  const newStep: ActivityStep = {
    ...step,
    timestamp: new Date().toISOString()
  };

  const updatedLog = {
    ...log,
    steps: [...log.steps, newStep],
    updated_at: new Date().toISOString()
  };

  // Update total tokens if provided
  if (step.tokens_used) {
    updatedLog.total_tokens += step.tokens_used;
  }

  return updatedLog;
}

/**
 * Updates the last step in the activity log
 */
export function updateLastStep(
  log: ActivityLog,
  updates: Partial<Omit<ActivityStep, 'step' | 'timestamp'>>
): ActivityLog {
  if (log.steps.length === 0) {
    return log;
  }

  const lastStepIndex = log.steps.length - 1;
  const updatedSteps = [...log.steps];
  updatedSteps[lastStepIndex] = {
    ...updatedSteps[lastStepIndex],
    ...updates,
    timestamp: new Date().toISOString()
  };

  return {
    ...log,
    steps: updatedSteps,
    updated_at: new Date().toISOString()
  };
}

/**
 * Adds an error to the activity log
 */
export function addActivityError(log: ActivityLog, error: string): ActivityLog {
  return {
    ...log,
    errors: [...log.errors, error],
    updated_at: new Date().toISOString()
  };
}

/**
 * Converts activity log to JSON string for database storage
 */
export function serializeActivityLog(log: ActivityLog): string {
  return JSON.stringify(log, null, 2);
}

/**
 * Creates a cleaning step log
 */
export function createCleaningStep(
  status: ActivityStep['status'],
  charsBefore?: number,
  charsAfter?: number,
  tokensUsed?: number,
  error?: string
): Omit<ActivityStep, 'timestamp'> {
  const step: Omit<ActivityStep, 'timestamp'> = {
    step: 'cleaning',
    status
  };

  if (charsBefore) step.chars_before = charsBefore;
  if (charsAfter) {
    step.chars_after = charsAfter;
    if (charsBefore) {
      step.reduction_percent = Math.round((1 - charsAfter / charsBefore) * 100);
    }
  }
  if (tokensUsed) step.cleaning_tokens = tokensUsed;
  if (error) step.error = error;

  return step;
}

/**
 * Creates a metadata extraction step log
 */
export function createMetadataStep(
  status: ActivityStep['status'],
  tokensUsed?: number,
  metadata?: Record<string, unknown>,
  error?: string
): Omit<ActivityStep, 'timestamp'> {
  const step: Omit<ActivityStep, 'timestamp'> = {
    step: 'metadata_extraction',
    status
  };

  if (tokensUsed) step.extraction_tokens = tokensUsed;
  if (metadata) step.metadata = metadata;
  if (error) step.error = error;

  return step;
}

/**
 * Gets a human-readable summary of the activity log
 */
export function getActivitySummary(log: ActivityLog): string {
  const completedSteps = log.steps.filter(s => s.status === 'completed').length;
  const failedSteps = log.steps.filter(s => s.status === 'failed').length;
  const totalSteps = log.steps.length;

  let summary = `${completedSteps}/${totalSteps} steps completed`;
  
  if (failedSteps > 0) {
    summary += `, ${failedSteps} failed`;
  }
  
  if (log.total_tokens > 0) {
    summary += `, ${log.total_tokens.toLocaleString()} tokens used`;
  }

  return summary;
}