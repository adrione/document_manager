import { NextRequest, NextResponse } from 'next/server';
import { auth } from '@/lib/auth';
import { getLlamaClient } from '@/lib/llama';
import { ParseRequestSchema, ParseResponseSchema, ParseAsyncResponseSchema } from '@/lib/schemas';
import { validateApiResponse } from '@/lib/zodUtils';
import { PrismaClient } from '@prisma/client';
import { promises as fs } from 'fs';
import path from 'path';

const prisma = new PrismaClient();

export async function POST(request: NextRequest) {
  try {
    // Check authentication
    const session = await auth();
    if (!session || !session.user) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    console.log('Session data:', JSON.stringify(session, null, 2));

    // Parse and validate request body
    const body = await request.json();
    const validation = validateApiResponse(ParseRequestSchema, body);
    
    if ('error' in validation) {
      return NextResponse.json(
        { error: 'Invalid request data', details: validation.error },
        { status: 400 }
      );
    }

    const { file, filename, context7 } = validation.data;

    // Validate file size (base64 encoded, so approximately 4/3 of original size)
    const estimatedSize = (file.length * 3) / 4;
    const maxSize = 50 * 1024 * 1024; // 50MB
    
    if (estimatedSize > maxSize) {
      return NextResponse.json(
        { error: 'File size exceeds 50MB limit' },
        { status: 400 }
      );
    }

    // Verify user exists before creating document
    const userExists = await prisma.user.findUnique({
      where: { id: session.user.id }
    });

    if (!userExists) {
      console.error('User not found in database:', session.user.id);
      return NextResponse.json(
        { error: 'User not found. Please log out and log in again.' },
        { status: 400 }
      );
    }

    console.log('Creating document for user:', session.user.id);

    // Create document record immediately
    const document = await prisma.document.create({
      data: {
        filename: filename.replace(/\.[^/.]+$/, ''), // Remove extension for clean display
        originalFilename: filename,
        markdown: '',
        status: 'UPLOADED',
        userId: session.user.id!
      }
    });

    // Save original file to disk for potential Nougat fallback
    try {
      const uploadsDir = path.join(process.cwd(), 'uploads');
      await fs.mkdir(uploadsDir, { recursive: true });
      
      // Use document ID + original filename for uniqueness
      const savedFilename = `${document.id}_${filename}`;
      const filePath = path.join(uploadsDir, savedFilename);
      
      // Convert base64 to buffer and save
      const fileBuffer = Buffer.from(file, 'base64');
      await fs.writeFile(filePath, fileBuffer);
      
      // Update document record with the saved filename
      await prisma.document.update({
        where: { id: document.id },
        data: {
          filename: savedFilename // Store the actual saved filename
        }
      });
      
      console.log(`📁 Original file saved: ${filePath}`);
    } catch (saveError) {
      console.error('Failed to save original file:', saveError);
      // Don't fail the entire process if file saving fails
    }

    // Build webhook URL for async processing (only for production)
    const protocol = request.headers.get('x-forwarded-proto') || 'https';
    const host = request.headers.get('host');
    const isLocalhost = host?.includes('localhost') || host?.includes('127.0.0.1');
    
    // Only use webhooks in production with public URLs
    const webhookUrl = !isLocalhost && process.env.NODE_ENV === 'production' 
      ? `${protocol}://${host}/api/webhook/llamacloud` 
      : undefined;
    
    // Initialize Llama client and parse document
    const llamaClient = getLlamaClient();
    
    let result;
    
    try {
      result = await llamaClient.parseDocument({
        file,
        filename,
        context7,
        webhook_url: webhookUrl
      });
    } catch (error) {
      // If webhook URL validation fails, retry without webhook
      if (error instanceof Error && 
          error.message.includes('webhook_url') && 
          error.message.includes('non-public URL')) {
        
        console.log('Webhook URL rejected, falling back to polling mode');
        
        try {
          result = await llamaClient.parseDocument({
            file,
            filename,
            context7,
            webhook_url: undefined // No webhook
          });
        } catch (retryError) {
          throw retryError; // Re-throw the original error if retry also fails
        }
      } else {
        throw error; // Re-throw if not a webhook URL error
      }
    }

    // Check if this is an async response (contains id and status)
    if ('id' in result && 'status' in result) {
      // Update document with job ID and set status to PARSING
      await prisma.document.update({
        where: { id: document.id },
        data: {
          jobId: result.id,
          status: 'PARSING'
        }
      });

      // This is an async response
      const asyncValidation = validateApiResponse(ParseAsyncResponseSchema, {
        documentId: document.id,
        jobId: result.id,
        status: result.status,
        message: 'Document uploaded for processing. Please wait for completion.'
      });
      
      if ('error' in asyncValidation) {
        console.error('Invalid async LlamaParse response:', result);
        return NextResponse.json(
          { error: 'Invalid response from parser service' },
          { status: 500 }
        );
      }

      return NextResponse.json(asyncValidation.data);
    }

    // This is a sync response - update document with parsed content
    await prisma.document.update({
      where: { id: document.id },
      data: {
        markdown: result.markdown,
        parseTokens: result.tokens,
        parseCostEstimate: result.costEstimate,
        status: 'PARSED'
      }
    });

    // Validate as ParseResponse but include document ID
    const responseValidation = validateApiResponse(ParseResponseSchema, {
      documentId: document.id,
      markdown: result.markdown,
      tokens: result.tokens,
      costEstimate: result.costEstimate
    });
    
    if ('error' in responseValidation) {
      console.error('Invalid LlamaParse response:', result);
      return NextResponse.json(
        { error: 'Invalid response from parser service' },
        { status: 500 }
      );
    }

    return NextResponse.json(responseValidation.data);

  } catch (error) {
    console.error('Parse API error:', error);
    
    if (error instanceof Error) {
      // Handle specific error types
      if (error.message.includes('API key') || error.message.includes('authentication')) {
        return NextResponse.json(
          { error: 'Parser service authentication failed' },
          { status: 503 }
        );
      }
      
      if (error.message.includes('rate limit') || error.message.includes('quota')) {
        return NextResponse.json(
          { error: 'Parser service rate limit exceeded. Please try again later.' },
          { status: 429 }
        );
      }
    }

    return NextResponse.json(
      { error: 'Failed to parse document. Please try again.' },
      { status: 500 }
    );
  }
}