import { NextRequest, NextResponse } from 'next/server';

interface LlamaWebhookPayload {
  job_id?: string;      // Job ID from LlamaCloud
  txt: string;          // Raw text
  md: string;           // Markdown text  
  json: {
    pages: Array<{
      page: number;
      text: string;
      md: string;
      images?: Array<{
        name: string;
        width: number;
        height: number;
        x: number;
        y: number;
      }>;
    }>;
  };
  images: string[];     // List of image filenames
}

// Store for webhook results (in production, use Redis or database)
const webhookResults = new Map<string, {
  markdown: string;
  tokens: number;
  costEstimate: number;
  timestamp: number;
}>();

export async function POST(request: NextRequest) {
  try {
    const payload: LlamaWebhookPayload = await request.json();
    
    // Get job ID from payload, URL params, or headers
    const url = new URL(request.url);
    const jobId = payload.job_id || 
                  url.searchParams.get('job_id') || 
                  request.headers.get('x-job-id');
    
    if (!jobId) {
      console.error('Webhook missing job ID', payload);
      return NextResponse.json({ error: 'Missing job ID' }, { status: 400 });
    }
    
    // Extract markdown content
    let markdown = '';
    if (payload.md) {
      markdown = payload.md;
    } else if (payload.txt) {
      markdown = payload.txt;
    } else if (payload.json?.pages) {
      // Combine all pages into single markdown
      markdown = payload.json.pages
        .sort((a, b) => a.page - b.page)
        .map(page => page.md || page.text)
        .join('\n\n');
    }

    // Estimate token count (rough approximation)
    const tokens = Math.ceil(markdown.length / 4);
    const costEstimate = tokens * 0.0001; // Rough cost estimate

    // Store the result
    webhookResults.set(jobId, {
      markdown,
      tokens,
      costEstimate,
      timestamp: Date.now()
    });

    console.log(`Webhook received for job ${jobId}, stored ${tokens} tokens of content`);

    // Clean up old results (older than 1 hour)
    const oneHourAgo = Date.now() - (60 * 60 * 1000);
    for (const [key, value] of webhookResults.entries()) {
      if (value.timestamp < oneHourAgo) {
        webhookResults.delete(key);
      }
    }

    return NextResponse.json({ success: true });

  } catch (error) {
    console.error('Webhook processing error:', error);
    return NextResponse.json(
      { error: 'Failed to process webhook' },
      { status: 500 }
    );
  }
}

// Helper function to get webhook results
export function getWebhookResult(jobId: string) {
  return webhookResults.get(jobId);
}

// Helper function to remove webhook result after consumption
export function clearWebhookResult(jobId: string) {
  webhookResults.delete(jobId);
}