import fs from 'fs/promises';
import path from 'path';

export interface LocalStorageResponse {
  filePath: string;
  fileName: string;
}

export class LocalStorageClient {
  private documentsDir: string;

  constructor() {
    // Store documents in the root of the project
    this.documentsDir = path.join(process.cwd(), 'documents');
  }

  async saveMarkdown({ 
    markdown, 
    filename,
    subfolder
  }: { 
    markdown: string; 
    filename: string;
    subfolder?: string;
  }): Promise<LocalStorageResponse> {
    try {
      // Create filename format: "original filename (truncated 32 chars) + '-' + 'Original'/'Cleaned'"
      let processedFilename = filename;
      if (subfolder) {
        // Remove extension and truncate to 32 chars
        const baseFilename = filename.replace(/\.[^/.]+$/, '');
        const truncatedBase = baseFilename.length > 32 ? baseFilename.substring(0, 32) : baseFilename;
        const suffix = subfolder === 'original' ? 'Original' : 'Cleaned';
        processedFilename = `${truncatedBase}-${suffix}`;
      }

      const folderPath = subfolder ? `${subfolder}/${processedFilename}` : processedFilename;
      console.log(`📁 Saving markdown file "${folderPath}" to local storage...`);

      // Determine the target directory
      const targetDir = subfolder 
        ? path.join(this.documentsDir, subfolder)
        : this.documentsDir;

      // Ensure target directory exists
      await this.ensureDirectoryExists(targetDir);

      // Create a safe filename with .md extension
      const baseFilename = processedFilename.replace(/\.[^/.]+$/, ''); // Remove existing extension
      const mdFilename = `${baseFilename}.md`;
      const safeFilename = this.sanitizeFilename(mdFilename);
      const filePath = path.join(targetDir, safeFilename);

      // Write the markdown file
      await fs.writeFile(filePath, markdown, 'utf-8');

      console.log(`✅ File saved successfully: ${folderPath} → ${safeFilename}`);

      return {
        filePath: filePath,
        fileName: safeFilename
      };

    } catch (error) {
      console.error('Local storage save error:', error);
      throw new Error(`Failed to save to local storage: ${error instanceof Error ? error.message : 'Unknown error'}`);
    }
  }

  async uploadFileFromBuffer({
    fileBuffer,
    fileName
  }: {
    fileBuffer: Buffer;
    fileName: string;
    mimeType: string;
  }): Promise<LocalStorageResponse> {
    try {
      console.log(`📁 Saving file "${fileName}" to local storage...`);

      // Ensure documents directory exists
      await this.ensureDocumentsDir();

      // Create a safe filename
      const safeFilename = this.sanitizeFilename(fileName);
      const filePath = path.join(this.documentsDir, safeFilename);

      // Write the file
      await fs.writeFile(filePath, fileBuffer);

      console.log(`✅ File saved successfully: ${safeFilename}`);

      return {
        filePath: filePath,
        fileName: safeFilename
      };

    } catch (error) {
      console.error('Local storage save error:', error);
      throw new Error(`Failed to save to local storage: ${error instanceof Error ? error.message : 'Unknown error'}`);
    }
  }

  async deleteFile(filename: string): Promise<void> {
    try {
      const safeFilename = this.sanitizeFilename(filename);
      const filePath = path.join(this.documentsDir, safeFilename);
      
      await fs.unlink(filePath);
      console.log(`🗑️ File deleted: ${safeFilename}`);
    } catch (error) {
      console.error('Local storage delete error:', error);
      throw new Error(`Failed to delete file: ${error instanceof Error ? error.message : 'Unknown error'}`);
    }
  }

  async listFiles(): Promise<string[]> {
    try {
      await this.ensureDocumentsDir();
      const files = await fs.readdir(this.documentsDir);
      return files.filter(file => !file.startsWith('.'));
    } catch (error) {
      console.error('Error listing files:', error);
      return [];
    }
  }

  private async ensureDocumentsDir(): Promise<void> {
    await this.ensureDirectoryExists(this.documentsDir);
  }

  private async ensureDirectoryExists(dirPath: string): Promise<void> {
    try {
      await fs.access(dirPath);
    } catch {
      // Directory doesn't exist, create it
      await fs.mkdir(dirPath, { recursive: true });
      console.log(`📂 Created directory: ${dirPath}`);
    }
  }

  private sanitizeFilename(filename: string): string {
    // Remove or replace invalid characters
    return filename
      .replace(/[<>:"/\\|?*]/g, '_') // Replace invalid chars with underscore
      .replace(/\s+/g, '_') // Replace spaces with underscore
      .replace(/_{2,}/g, '_') // Replace multiple underscores with single
      .substring(0, 255); // Limit length
  }

  // Health check method for consistency
  async healthCheck(): Promise<boolean> {
    try {
      await this.ensureDocumentsDir();
      return true;
    } catch {
      return false;
    }
  }
}

// Singleton instance
let localStorageClient: LocalStorageClient | null = null;

export function getLocalStorageClient(): LocalStorageClient {
  if (!localStorageClient) {
    localStorageClient = new LocalStorageClient();
  }
  return localStorageClient;
}