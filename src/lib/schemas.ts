import { z } from "zod";

// Document types enum (kept for document classification)
export const DocumentTypeSchema = z.enum([
  "study",
  "overview", 
  "guideline",
  "news",
  "other"
]);

// Main metadata schema
// Custom value validation
const customValueString = z
  .string()
  .min(2, 'Custom value too short')
  .max(60, 'Custom value too long')
  .regex(/^[A-Za-z0-9\s\-/_()]+$/, 'Invalid characters in custom value');

export const MetadataSchema = z.object({
  material_types: z.array(customValueString).min(1, "At least one material required").max(10),
  document_type: DocumentTypeSchema,
  title: z.string().min(1, "Title is required").max(200, "Title too long"),
  year: z.coerce
    .number()
    .int("Year must be an integer")
    .min(1900, "Year must be after 1900")
    .max(2100, "Year must be before 2100")
    .nullable()
    .optional(),
  relevant_segments: z.array(customValueString).min(1, "At least one segment required").max(10),
  topics: z.array(customValueString).min(1, "At least one topic required").max(20),
  is_core_reference: z.coerce.boolean()
});

// Type exports
export type DocumentType = z.infer<typeof DocumentTypeSchema>;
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
  isQdrantSynced: z.boolean()
});

export const ExtractMetadataRequestSchema = z.object({
  documentId: z.string(),
  markdown: z.string().optional()
});

// Token usage schema
export const TokenUsageSchema = z.object({
  prompt_tokens: z.number().int().min(0),
  completion_tokens: z.number().int().min(0),
  total_tokens: z.number().int().min(0),
  cleaning_tokens: z.number().int().min(0).optional()
});

export const ExtractMetadataResponseSchema = z.object({
  metadata: MetadataSchema,
  success: z.boolean(),
  errors: z.array(z.string()).optional(),
  usage: TokenUsageSchema.optional()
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
export type TokenUsage = z.infer<typeof TokenUsageSchema>;
export type ExtractMetadataResponse = z.infer<typeof ExtractMetadataResponseSchema>;
export type FileUpload = z.infer<typeof FileUploadSchema>;
export type User = z.infer<typeof UserSchema>;