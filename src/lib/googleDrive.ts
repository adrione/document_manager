import { google } from 'googleapis';

export class GoogleDriveClient {
  private drive: any;

  constructor() {
    const clientEmail = process.env.GOOGLE_CLIENT_EMAIL;
    const privateKey = process.env.GOOGLE_PRIVATE_KEY;

    if (!clientEmail || !privateKey) {
      throw new Error('Google Drive service account credentials are required');
    }

    // Create JWT client for service account authentication
    const jwtClient = new google.auth.JWT(
      clientEmail,
      undefined,
      privateKey.replace(/\\n/g, '\n'), // Handle escaped newlines
      ['https://www.googleapis.com/auth/drive.file'],
      undefined
    );

    this.drive = google.drive({ version: 'v3', auth: jwtClient });
  }

  async saveMarkdown({ 
    markdown, 
    filename 
  }: { 
    markdown: string; 
    filename?: string 
  }): Promise<{ driveFileId: string; driveWebViewLink: string }> {
    try {
      const fileName = filename ? `${filename}.md` : `document-${Date.now()}.md`;
      const parentFolderId = process.env.GOOGLE_DRIVE_PARENT_FOLDER_ID;

      const fileMetadata: any = {
        name: fileName,
        mimeType: 'text/markdown'
      };

      // Add parent folder if specified
      if (parentFolderId) {
        fileMetadata.parents = [parentFolderId];
      }

      const media = {
        mimeType: 'text/markdown',
        body: markdown
      };

      const response = await this.drive.files.create({
        resource: fileMetadata,
        media: media,
        fields: 'id,webViewLink,name'
      });

      const fileId = response.data.id;
      const webViewLink = response.data.webViewLink;

      // Make the file publicly readable (optional)
      try {
        await this.drive.permissions.create({
          fileId: fileId,
          resource: {
            role: 'reader',
            type: 'anyone'
          }
        });
      } catch (permissionError) {
        console.warn('Could not set public permissions:', permissionError);
        // Continue without public permissions
      }

      return {
        driveFileId: fileId,
        driveWebViewLink: webViewLink
      };

    } catch (error) {
      console.error('Google Drive save error:', error);
      throw new Error(`Failed to save to Google Drive: ${error instanceof Error ? error.message : 'Unknown error'}`);
    }
  }

  async uploadFile({
    fileBuffer,
    filename,
    mimeType = 'application/pdf'
  }: {
    fileBuffer: Buffer;
    filename: string;
    mimeType?: string;
  }): Promise<{ driveFileId: string; driveWebViewLink: string }> {
    try {
      const parentFolderId = process.env.GOOGLE_DRIVE_PARENT_FOLDER_ID;

      const fileMetadata: any = {
        name: filename,
        mimeType: mimeType
      };

      if (parentFolderId) {
        fileMetadata.parents = [parentFolderId];
      }

      const media = {
        mimeType: mimeType,
        body: fileBuffer
      };

      const response = await this.drive.files.create({
        resource: fileMetadata,
        media: media,
        fields: 'id,webViewLink,name'
      });

      return {
        driveFileId: response.data.id,
        driveWebViewLink: response.data.webViewLink
      };

    } catch (error) {
      console.error('Google Drive upload error:', error);
      throw new Error(`Failed to upload to Google Drive: ${error instanceof Error ? error.message : 'Unknown error'}`);
    }
  }

  async getFileInfo(fileId: string) {
    try {
      const response = await this.drive.files.get({
        fileId: fileId,
        fields: 'id,name,webViewLink,createdTime,modifiedTime,size'
      });

      return response.data;
    } catch (error) {
      console.error('Google Drive get file info error:', error);
      throw new Error(`Failed to get file info: ${error instanceof Error ? error.message : 'Unknown error'}`);
    }
  }

  async deleteFile(fileId: string): Promise<void> {
    try {
      await this.drive.files.delete({ fileId });
    } catch (error) {
      console.error('Google Drive delete error:', error);
      throw new Error(`Failed to delete file: ${error instanceof Error ? error.message : 'Unknown error'}`);
    }
  }

  // Health check method
  async healthCheck(): Promise<boolean> {
    try {
      await this.drive.about.get({ fields: 'user' });
      return true;
    } catch {
      return false;
    }
  }
}

// Singleton instance
let googleDriveClient: GoogleDriveClient | null = null;

export function getGoogleDriveClient(): GoogleDriveClient {
  if (!googleDriveClient) {
    googleDriveClient = new GoogleDriveClient();
  }
  return googleDriveClient;
}