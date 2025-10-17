import { NextRequest, NextResponse } from 'next/server';
import { auth } from '@/lib/auth';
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

    // Verify user exists
    const userExists = await prisma.user.findUnique({
      where: { id: session.user.id }
    });

    if (!userExists) {
      return NextResponse.json(
        { error: 'User not found' },
        { status: 400 }
      );
    }

    // Get form data with files
    const formData = await request.formData();
    const files = formData.getAll('files') as File[];

    if (files.length === 0) {
      return NextResponse.json(
        { error: 'No files provided' },
        { status: 400 }
      );
    }

    // Validate all files before processing
    const maxSize = 50 * 1024 * 1024; // 50MB
    for (const file of files) {
      if (file.size > maxSize) {
        return NextResponse.json(
          { error: `File ${file.name} exceeds 50MB limit` },
          { status: 400 }
        );
      }
      if (file.type !== 'application/pdf') {
        return NextResponse.json(
          { error: `File ${file.name} is not a PDF` },
          { status: 400 }
        );
      }
    }

    // Ensure upload directory exists
    const uploadsDir = path.join(process.cwd(), 'uploads');
    await fs.mkdir(uploadsDir, { recursive: true });

    const uploadedDocuments: Array<{
      id: string;
      filename: string;
      originalFilename: string;
      status: string;
    }> = [];

    // Process each file: save to disk and create document record
    for (const file of files) {
      try {
        // Create document record first
        const document = await prisma.document.create({
          data: {
            filename: file.name.replace(/\.[^/.]+$/, ''), // Remove extension
            originalFilename: file.name,
            markdown: '',
            status: 'UPLOADED',
            userId: session.user.id!
          }
        });

        // Save file to disk with document ID prefix
        const savedFilename = `${document.id}_${file.name}`;
        const filePath = path.join(uploadsDir, savedFilename);
        
        // Convert File to Buffer and save
        const arrayBuffer = await file.arrayBuffer();
        const buffer = Buffer.from(arrayBuffer);
        await fs.writeFile(filePath, buffer);

        // Update document with saved filename
        await prisma.document.update({
          where: { id: document.id },
          data: { filename: savedFilename }
        });

        uploadedDocuments.push({
          id: document.id,
          filename: savedFilename,
          originalFilename: file.name,
          status: 'UPLOADED'
        });

        console.log(`✅ Uploaded and created record for: ${file.name} (${document.id})`);
      } catch (error) {
        console.error(`❌ Failed to upload ${file.name}:`, error);
        // Continue with other files even if one fails
      }
    }

    return NextResponse.json({
      success: true,
      uploaded: uploadedDocuments.length,
      total: files.length,
      documents: uploadedDocuments
    });

  } catch (error) {
    console.error('Batch upload error:', error);
    return NextResponse.json(
      { error: 'Failed to upload files' },
      { status: 500 }
    );
  }
}
