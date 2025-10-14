import { z } from "zod";

// Material types enum
export const MaterialTypeSchema = z.enum([
  "Creatine",
  "HMB", 
  "Beta-Alanine",
  "Other"
]);

// Document types enum
export const DocumentTypeSchema = z.enum([
  "study",
  "overview", 
  "guideline",
  "news",
  "other"
]);

// Relevant segments enum
export const RelevantSegmentSchema = z.enum([
  "seniors_55",
  "women_30_55",
  "knowledge_workers", 
  "athletes",
  "post_menopause"
]);

// Topics enum
export const TopicSchema = z.enum([
  "cognitive",
  "muscle",
  "bone_health",
  "fatigue", 
  "metabolism",
  "safety"
]);

// Main metadata schema
// Custom value validation
const customValueString = z
  .string()
  .min(2, 'Custom value too short')
  .max(60, 'Custom value too long')
  .regex(/^[A-Za-z0-9\s\-/()]+$/, 'Invalid characters in custom value');

export const MetadataSchema = z
  .object({
    material_type: MaterialTypeSchema,
    material_type_custom: customValueString.optional(),
    document_type: DocumentTypeSchema,
    title: z.string().min(1, "Title is required").max(200, "Title too long"),
    year: z.coerce
      .number()
      .int("Year must be an integer")
      .min(1900, "Year must be after 1900")
      .max(2100, "Year must be before 2100"),
    relevant_segments: z.array(RelevantSegmentSchema).min(1, "At least one segment required"),
    relevant_segments_custom: z.array(customValueString).max(10).optional(),
    topics: z.array(TopicSchema).min(1, "At least one topic required"), 
    topics_custom: z.array(customValueString).max(20).optional(),
    is_core_reference: z.coerce.boolean()
  })
  .refine(
    data => {
      // Rule: material_type_custom required if material_type === "Other"
      if (data.material_type === 'Other') {
        return !!data.material_type_custom;
      }
      return true;
    },
    {
      message: 'material_type_custom is required when material_type is "Other"',
      path: ['material_type_custom']
    }
  )
  .refine(
    data => {
      // Rule: material_type_custom should NOT exist if material_type !== "Other"
      if (data.material_type !== 'Other' && data.material_type_custom) {
        return false;
      }
      return true;
    },
    {
      message: 'material_type_custom should only be provided when material_type is "Other"',
      path: ['material_type_custom']
    }
  );

// Type exports
export type MaterialType = z.infer<typeof MaterialTypeSchema>;
export type DocumentType = z.infer<typeof DocumentTypeSchema>;
export type RelevantSegment = z.infer<typeof RelevantSegmentSchema>;
export type Topic = z.infer<typeof TopicSchema>;
export type Metadata = z.infer<typeof MetadataSchema>;

// API request/response schemas
export const ParseRequestSchema = z.object({
  file: z.string(), // base64 encoded file
  filename: z.string(),
  context7: z.string().optional()
});

export const ParseResponseSchema = z.object({
  documentId: z.string(),
  markdown: z.string(),
  tokens: z.number(),
  costEstimate: z.number()
});

export const ParseAsyncResponseSchema = z.object({
  documentId: z.string(),
  jobId: z.string(),
  status: z.enum(['PENDING', 'SUCCESS', 'ERROR']),
  message: z.string().optional()
});

export const JobStatusResponseSchema = z.object({
  id: z.string(),
  status: z.enum(['PENDING', 'SUCCESS', 'ERROR']),
  markdown: z.string().optional(),
  tokens: z.number().int().min(0).optional(),
  costEstimate: z.number().min(0).optional(),
  error: z.string().optional()
});

export const SaveMdRequestSchema = z.object({
  documentId: z.string(),
  markdown: z.string().optional(),
  filename: z.string().optional()
});

export const SaveMdResponseSchema = z.object({
  driveFileId: z.string(),
  driveWebViewLink: z.string()
});

export const ExtractMetadataRequestSchema = z.object({
  documentId: z.string(),
  markdown: z.string().optional()
});

export const ExtractMetadataResponseSchema = z.object({
  metadata: MetadataSchema,
  success: z.boolean(),
  errors: z.array(z.string()).optional()
});

// File upload schema
export const FileUploadSchema = z.object({
  file: z.instanceof(File),
  size: z.number().max(50 * 1024 * 1024, "File size must be less than 50MB"),
  type: z.string().refine(
    (type) => type === "application/pdf",
    "Only PDF files are allowed"
  )
});

// User schema
export const UserSchema = z.object({
  id: z.string(),
  email: z.string().email(),
  password: z.string().min(8)
});

export type ParseRequest = z.infer<typeof ParseRequestSchema>;
export type ParseResponse = z.infer<typeof ParseResponseSchema>;
export type ParseAsyncResponse = z.infer<typeof ParseAsyncResponseSchema>;
export type JobStatusResponse = z.infer<typeof JobStatusResponseSchema>;
export type SaveMdRequest = z.infer<typeof SaveMdRequestSchema>;
export type SaveMdResponse = z.infer<typeof SaveMdResponseSchema>;
export type ExtractMetadataRequest = z.infer<typeof ExtractMetadataRequestSchema>;
export type ExtractMetadataResponse = z.infer<typeof ExtractMetadataResponseSchema>;
export type FileUpload = z.infer<typeof FileUploadSchema>;
export type User = z.infer<typeof UserSchema>;