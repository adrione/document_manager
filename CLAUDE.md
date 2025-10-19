# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Development Commands

- `npm run dev`: Start development server with Turbopack (runs on http://localhost:3000)
- `npm run build`: Build the application for production with Turbopack
- `npm start`: Start the production server
- `npm run lint`: Run ESLint to check code quality


## Architecture Overview

This is a Next.js 15.5.4 application using the App Router architecture with TypeScript and Tailwind CSS v4. Documents are stored locally in a `documents/` folder that is excluded from Git.

### Key Technologies
- **Framework**: Next.js 15.5.4 with App Router
- **Language**: TypeScript 5.x with strict mode enabled
- **Styling**: Tailwind CSS v4 with PostCSS
- **Fonts**: Geist and Geist Mono from Google Fonts
- **Build Tool**: Turbopack for faster builds and development
- **Linting**: ESLint with Next.js TypeScript configuration

### Project Structure
- `src/app/`: App Router directory containing pages and layouts
  - `layout.tsx`: Root layout with font configuration
  - `page.tsx`: Home page component
  - `globals.css`: Global styles
- `public/`: Static assets (SVG icons, images)
- TypeScript path mapping configured with `@/*` pointing to `./src/*`

### Configuration Files
- `next.config.ts`: Next.js configuration (minimal setup)
- `tsconfig.json`: TypeScript configuration with strict mode and Next.js plugin
- `eslint.config.mjs`: ESLint flat config extending Next.js core-web-vitals and TypeScript rules
- `postcss.config.mjs`: PostCSS configuration for Tailwind CSS

### Development Notes
- Uses React 19.1.0 and Next.js 15.5.4
- Turbopack is enabled for both development and build processes
- ESLint ignores standard directories: node_modules, .next, out, build, next-env.d.ts
- Font optimization handled automatically via next/font
- Local document storage in `documents/` folder (excluded from Git)
- Google Drive integration has been replaced with local file storage

### AI Configuration
- **Default LLM**: gpt-5-mini (for metadata extraction)
- **Temperature**: 1.0 (for creative and diverse metadata extraction)
- **Max Completion Tokens**: 10,000 (for comprehensive analysis)
- **Automatic Metadata Extraction**: Enabled after document parsing
- **Dynamic Value Learning**: System learns from previous extractions to maintain consistency

### PDF Processing Pipeline
- **Primary**: LlamaParse (cloud-based, requires LLAMA_CLOUD_API_KEY)
- **Fallback**: DataLab Marker API (cloud-based, requires DATALAB_MARKER_API_KEY)
- **Processing Flow**: LlamaParse → DataLab Marker API → Error if both fail
- **DataLab Features**: HTTP API with file upload, polling mechanism, markdown output
- **Error Handling**: Comprehensive logging and UI error display when both services fail
- **Configuration**: Set `DATALAB_MARKER_API_KEY` in `.env.local` for PDF processing fallback
- **Note**: DataLab Marker API is optional - system displays appropriate errors if not configured