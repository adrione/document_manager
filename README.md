# Document Manager

A Verbal-style document management application built with Next.js that leverages AI to parse PDFs, extract metadata, and manage documents with Google Drive backup integration.

## Features

- 🤖 **AI-Powered PDF Parsing**: Uses Llama Cloud LlamaParse to convert PDFs to clean Markdown
- 📊 **Smart Metadata Extraction**: OpenAI automatically extracts structured metadata from documents  
- ☁️ **Google Drive Integration**: Automatic backup of parsed documents to Google Drive
- 🔐 **Secure Authentication**: NextAuth with bcrypt-secured credentials
- 🎨 **Modern UI**: Built with Tailwind CSS v4 and shadcn/ui components
- 📱 **Responsive Design**: Works seamlessly on desktop and mobile devices
- 🗃️ **Database Ready**: Prisma + SQLite with prepared Qdrant integration for future vector search

## Tech Stack

- **Framework**: Next.js 15.5.4 with App Router
- **Language**: TypeScript
- **Styling**: Tailwind CSS v4 + shadcn/ui
- **Authentication**: NextAuth v5 with Credentials provider
- **Database**: Prisma + SQLite (with Qdrant preparation)
- **AI Services**: 
  - Llama Cloud (PDF parsing)
  - OpenAI GPT-4 (metadata extraction)
- **Storage**: Google Drive API
- **Validation**: Zod schemas

## Prerequisites

Before you begin, ensure you have:

- Node.js 18+ installed
- npm or pnpm package manager
- API keys for:
  - OpenAI API
  - Llama Cloud API
  - Google Drive Service Account

## Quick Start

### 1. Clone and Install

```bash
git clone <your-repo-url>
cd document_manager
npm install
```

### 2. Environment Setup

Copy the example environment file:

```bash
cp .env.example .env.local
```

Edit `.env.local` with your API keys:

```env
# NextAuth Configuration
NEXTAUTH_SECRET=your-super-secret-key-here
NEXTAUTH_URL=http://localhost:3000

# OpenAI Configuration  
OPENAI_API_KEY=sk-your-openai-api-key-here

# Llama Cloud Configuration
LLAMA_CLOUD_API_KEY=your-llamacloud-api-key-here

# Google Drive Service Account
GOOGLE_CLIENT_EMAIL=your-service-account@project.iam.gserviceaccount.com
GOOGLE_PRIVATE_KEY="-----BEGIN PRIVATE KEY-----\nYour-key-here\n-----END PRIVATE KEY-----\n"
GOOGLE_DRIVE_PARENT_FOLDER_ID=your-drive-folder-id
```

### 3. Database Setup

Initialize the database and seed the demo user:

```bash
npx prisma generate
npx prisma db push
npm run db:seed
```

### 4. Start Development Server

```bash
npm run dev
```

Open [http://localhost:3000](http://localhost:3000) and sign in with:

- **Email**: `admin@example.com`  
- **Password**: `CHANGE_ME_SEED_PASSWORD`

## API Configuration Guide

### OpenAI API Setup

1. Get your API key from [OpenAI Platform](https://platform.openai.com/api-keys)
2. Add to `.env.local` as `OPENAI_API_KEY`

### Llama Cloud Setup

1. Sign up at [Llama Cloud](https://cloud.llamaindex.ai/)
2. Create an API key in your dashboard
3. Add to `.env.local` as `LLAMA_CLOUD_API_KEY`

### Google Drive Service Account

1. Go to [Google Cloud Console](https://console.cloud.google.com/)
2. Create a new project or select existing
3. Enable the Google Drive API
4. Create a service account:
   - Go to IAM & Admin → Service Accounts
   - Click "Create Service Account"
   - Download the JSON key file
5. Extract from the JSON:
   - `client_email` → `GOOGLE_CLIENT_EMAIL`
   - `private_key` → `GOOGLE_PRIVATE_KEY` (keep the `\n` characters)
6. Create a folder in Google Drive and share it with the service account email
7. Copy the folder ID from the URL → `GOOGLE_DRIVE_PARENT_FOLDER_ID`

## Usage

### Upload and Parse Documents

1. **Upload**: Drag and drop a PDF file or click to browse
2. **Parse**: The app automatically sends the PDF to Llama Cloud for parsing
3. **Preview**: View the extracted Markdown content with syntax highlighting

### Extract Metadata

1. Click **"Extract Metadata"** after parsing
2. OpenAI analyzes the content and extracts:
   - Material type (Creatine, HMB, Beta-Alanine, Other)
   - Document type (study, overview, guideline, news, other)
   - Title, year, and core reference status
   - Relevant segments (seniors, women, athletes, etc.)
   - Topics (cognitive, muscle, bone health, etc.)

### Google Drive Backup

1. Click **"Save to Drive"** to backup the parsed Markdown
2. Get a shareable link to access the document anywhere
3. Files are organized in your configured Drive folder

### Edit Metadata

1. Go to the **Metadata** tab
2. Click the edit button to modify any field
3. Use the form validation to ensure data quality
4. Download metadata as JSON for external use

## Project Structure

```
src/
├── app/
│   ├── (app)/              # Protected app routes
│   │   ├── layout.tsx      # App layout with sidebar
│   │   └── page.tsx        # Main dashboard
│   ├── (auth)/             # Authentication routes  
│   │   └── login/          
│   ├── api/                # API routes
│   │   ├── auth/           # NextAuth endpoints
│   │   ├── parse/          # PDF parsing endpoint
│   │   ├── save-md/        # Google Drive save endpoint
│   │   └── extract-metadata/ # OpenAI metadata endpoint
│   ├── globals.css         # Tailwind + CSS variables
│   └── layout.tsx          # Root layout
├── components/             # React components
│   ├── ui/                 # shadcn/ui base components
│   ├── UploadBox.tsx       # File upload with drag & drop
│   ├── MarkdownPreview.tsx # Markdown rendering with syntax highlighting
│   ├── MetadataCard.tsx    # Metadata display
│   ├── MetadataForm.tsx    # Metadata editing form
│   ├── DriveStatus.tsx     # Google Drive status
│   ├── Navbar.tsx          # Navigation bar
│   ├── Sidebar.tsx         # Document sidebar
│   └── AuthGuard.tsx       # Authentication wrapper
├── lib/                    # Core libraries
│   ├── auth.ts             # NextAuth configuration
│   ├── llama.ts            # Llama Cloud client
│   ├── openai.ts           # OpenAI client  
│   ├── googleDrive.ts      # Google Drive client
│   ├── qdrant.ts           # Qdrant integration stubs
│   ├── schemas.ts          # Zod validation schemas
│   └── utils.ts            # Utility functions
├── hooks/                  # React hooks
│   └── use-toast.ts        # Toast notifications
└── prisma/                 # Database
    └── schema.prisma       # Database schema
```

## Security Notes

🔒 **Important Security Considerations**:

- The demo user credentials are for development only
- Change `NEXTAUTH_SECRET` in production
- Use environment variables for all API keys
- Service account keys should be kept secure
- Consider implementing rate limiting for production
- PDFs are processed in memory - monitor memory usage for large files

## Future Enhancements

The app is prepared for future Qdrant vector database integration:

- **Semantic Search**: Find documents by meaning, not just keywords
- **Document Similarity**: Discover related documents automatically  
- **RAG Integration**: Build a knowledge base for document Q&A
- **Embeddings**: Dense and sparse vector representations ready

## Development Commands

```bash
# Development
npm run dev          # Start dev server with Turbopack
npm run build        # Build for production  
npm run start        # Start production server
npm run lint         # Run ESLint

# Database
npm run db:push      # Push schema changes to database
npm run db:seed      # Seed demo user

# Production
npm run build && npm run start
```

## Troubleshooting

### Common Issues

**Authentication Issues**:
- Check `NEXTAUTH_SECRET` is set
- Verify database connection
- Ensure user is seeded correctly

**PDF Parsing Fails**:
- Verify `LLAMA_CLOUD_API_KEY` is correct
- Check file size limit (50MB max)
- Ensure PDF is not corrupted or password-protected

**Google Drive Save Fails**:
- Check service account credentials
- Verify folder is shared with service account
- Confirm folder ID is correct
- Check Google Drive API is enabled

**Metadata Extraction Fails**:
- Verify `OPENAI_API_KEY` is correct
- Check OpenAI account has credits
- Ensure content is not too large (50KB limit)

### Getting Help

1. Check the browser console for errors
2. Review server logs for API issues  
3. Verify all environment variables are set
4. Test API keys in isolation

## Deployment

### Deploying to Vercel

This application is optimized for deployment on Vercel:

1. **Push your code** to a GitHub repository

2. **Connect to Vercel**:
   - Go to [vercel.com](https://vercel.com) and import your repository
   - Vercel will automatically detect this is a Next.js project

3. **Set Environment Variables** in Vercel dashboard:
   ```
   NEXTAUTH_URL=https://your-app.vercel.app
   NEXTAUTH_SECRET=your-production-secret
   OPENAI_API_KEY=your-openai-key
   LLAMACLOUD_API_KEY=your-llama-key
   GOOGLE_DRIVE_*=your-google-drive-credentials
   ```

4. **Database Setup**:
   - The app includes a `postinstall` script that runs `prisma generate` automatically
   - For production, consider upgrading to PostgreSQL instead of SQLite
   - Run `prisma db push` after deployment to create tables

5. **Deploy**: Vercel will automatically build and deploy your application

### Important Notes for Vercel

- The `postinstall` script in `package.json` ensures Prisma Client is generated during build
- API routes are configured as serverless functions with 60-second timeout
- All sensitive data is handled through environment variables

### Production Checklist

- [ ] All environment variables configured in Vercel
- [ ] Database schema deployed (`prisma db push`)
- [ ] Google Drive service account configured
- [ ] Webhooks configured for async processing (if needed)
- [ ] Test user login and document upload functionality

## Contributing

This project follows modern development practices:

- TypeScript for type safety
- ESLint for code quality
- Prettier for formatting
- Husky for git hooks
- Zod for runtime validation

## License

This project is for educational and development purposes. Check individual service terms for production use.

---

Built with ❤️ using Next.js, OpenAI, and Llama Cloud
