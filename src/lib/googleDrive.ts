import { google } from 'googleapis';

export class GoogleDriveClient {
  private drive: ReturnType<typeof google.drive>;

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
      ['https://www.googleapis.com/auth/drive'],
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

      console.log(`📁 Saving markdown file "${fileName}" to Google Drive...`);

      // Validate parent folder exists if specified
      if (parentFolderId) {
        console.log(`📂 Using parent folder ID: ${parentFolderId}`);
        
        // Try to verify folder access with retry logic
        let folderAccessible = false;
        let lastError: unknown = null;
        
        for (let attempt = 1; attempt <= 3; attempt++) {
          try {
            const folderInfo = await this.drive.files.get({
              fileId: parentFolderId,
              fields: 'id,name,mimeType,owners',
              supportsAllDrives: true // Enable Shared Drive support
            });
            console.log(`✅ Parent folder verified: "${folderInfo.data.name}" (attempt ${attempt})`);
            folderAccessible = true;
            break;
          } catch (folderError: unknown) {
            lastError = folderError;
            console.log(`🔄 Folder access attempt ${attempt} failed: ${folderError instanceof Error ? folderError.message : 'Unknown error'}`);
            
            if (attempt < 3) {
              console.log(`⏳ Waiting 2 seconds before retry...`);
              await new Promise(resolve => setTimeout(resolve, 2000));
            }
          }
        }
        
        if (!folderAccessible) {
          console.error(`❌ Parent folder not accessible after 3 attempts: ${lastError instanceof Error ? lastError.message : 'Unknown error'}`);
          
          // Show what folders the service account CAN access
          await this.logAccessibleFolders();
          
          throw new Error(`Parent folder not accessible: ${parentFolderId}. 
          
Possible solutions:
1. Ensure the folder is shared with your service account: your-service-account@your-project.iam.gserviceaccount.com
2. Wait a few minutes after sharing for permissions to propagate
3. Check that the folder ID in GOOGLE_DRIVE_PARENT_FOLDER_ID is correct: ${parentFolderId}
4. Check the accessible folders list above to verify sharing

Last error: ${lastError instanceof Error ? lastError.message : 'Unknown error'}`);
        }
      }

      const fileMetadata: { name: string; mimeType: string; parents?: string[] } = {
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
        requestBody: fileMetadata,
        media: media,
        fields: 'id,webViewLink,name',
        supportsAllDrives: true // Enable Shared Drive support
      });

      const fileId = response.data.id;
      const webViewLink = response.data.webViewLink;

      if (!fileId) {
        throw new Error('File ID not returned from Drive API');
      }

      if (!webViewLink) {
        throw new Error('WebView link not returned from Drive API');
      }

      console.log(`✅ File created successfully: ${response.data.name} (ID: ${fileId})`);

      // Make the file publicly readable (optional)
      try {
        await this.drive.permissions.create({
          fileId: fileId,
          requestBody: {
            role: 'reader',
            type: 'anyone'
          },
          supportsAllDrives: true // Enable Shared Drive support
        });
        console.log(`🌐 File made publicly accessible`);
      } catch (permissionError) {
        console.warn('⚠️ Could not set public permissions:', permissionError);
        // Continue without public permissions
      }

      console.log(`📄 Markdown saved to Google Drive: ${webViewLink}`);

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

      const fileMetadata: { name: string; mimeType: string; parents?: string[] } = {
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
        requestBody: fileMetadata,
        media: media,
        fields: 'id,webViewLink,name',
        supportsAllDrives: true // Enable Shared Drive support
      });

      if (!response.data.id) {
        throw new Error('File ID not returned from Drive API');
      }

      if (!response.data.webViewLink) {
        throw new Error('WebView link not returned from Drive API');
      }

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

  async listAccessibleFolders(): Promise<Array<{ id: string; name: string; parents?: string[]; owners?: unknown[]; shared?: boolean }>> {
    try {
      const response = await this.drive.files.list({
        q: "mimeType='application/vnd.google-apps.folder' and trashed=false",
        fields: 'files(id,name,parents,owners,shared)',
        pageSize: 50,
        supportsAllDrives: true, // Enable Shared Drive support
        includeItemsFromAllDrives: true // Include items from Shared Drives
      });
      const files = response.data.files || [];
      return files.filter(file => file.id && file.name).map(file => ({
        id: file.id!,
        name: file.name!,
        parents: file.parents || undefined,
        owners: file.owners || undefined,
        shared: file.shared || undefined
      }));
    } catch (error) {
      console.error('Error listing folders:', error);
      return [];
    }
  }

  async logAccessibleFolders(): Promise<void> {
    console.log('📁 Checking folders accessible to service account...');
    const folders = await this.listAccessibleFolders();
    
    if (folders.length === 0) {
      console.log('❌ No folders accessible to service account');
      return;
    }

    console.log(`✅ Found ${folders.length} accessible folders:`);
    folders.forEach((folder, index) => {
      const isShared = folder.shared ? '🔗 shared' : '🔒 private';
      const hasParents = folder.parents ? `(in ${folder.parents[0]})` : '(root)';
      console.log(`   ${index + 1}. "${folder.name}" - ID: ${folder.id} ${isShared} ${hasParents}`);
    });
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