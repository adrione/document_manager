import { z } from "zod";

// Helper to create safe validation function
export function createSafeValidator<T>(schema: z.ZodSchema<T>) {
  return (data: unknown) => {
    const result = schema.safeParse(data);
    return {
      success: result.success,
      data: result.success ? result.data : null,
      errors: result.success ? [] : result.error.errors.map(err => ({
        path: err.path.join('.'),
        message: err.message
      }))
    };
  };
}

// Helper to format validation errors for UI display
export function formatZodErrors(errors: z.ZodError['errors']) {
  return errors.map(err => ({
    field: err.path.join('.') || 'root',
    message: err.message
  }));
}

// Helper to convert FormData to object for validation
export function formDataToObject(formData: FormData): Record<string, unknown> {
  const obj: Record<string, unknown> = {};
  
  for (const [key, value] of formData.entries()) {
    if (obj[key]) {
      // Handle multiple values for same key (convert to array)
      if (Array.isArray(obj[key])) {
        (obj[key] as unknown[]).push(value);
      } else {
        obj[key] = [obj[key], value];
      }
    } else {
      obj[key] = value;
    }
  }
  
  return obj;
}

// Helper for API response validation
export function validateApiResponse<T>(
  schema: z.ZodSchema<T>,
  data: unknown
): { data: T } | { error: string } {
  try {
    const validated = schema.parse(data);
    return { data: validated };
  } catch (error) {
    if (error instanceof z.ZodError) {
      return { 
        error: `Validation failed: ${error.errors.map(e => e.message).join(', ')}`
      };
    }
    return { error: 'Validation failed' };
  }
}