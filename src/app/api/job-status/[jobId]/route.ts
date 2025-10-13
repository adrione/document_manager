import { NextRequest, NextResponse } from 'next/server';
import { auth } from '@/lib/auth';
import { getLlamaClient } from '@/lib/llama';
import { getWebhookResult, clearWebhookResult } from '../../webhook/llamacloud/route';

export async function GET(
  request: NextRequest,
  { params }: { params: Promise<{ jobId: string }> }
) {
  try {
    // Check authentication
    const session = await auth();
    if (!session) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const { jobId } = await params;
    if (!jobId) {
      return NextResponse.json({ error: 'Job ID required' }, { status: 400 });
    }

    // First check if we have webhook results
    const webhookResult = getWebhookResult(jobId);
    if (webhookResult) {
      // Clear the result after retrieving it
      clearWebhookResult(jobId);
      
      return NextResponse.json({
        id: jobId,
        status: 'SUCCESS',
        markdown: webhookResult.markdown,
        tokens: webhookResult.tokens,
        costEstimate: webhookResult.costEstimate
      });
    }

    // If no webhook result, check job status directly
    const llamaClient = getLlamaClient();
    const jobStatus = await llamaClient.getJobStatus(jobId);
    
    console.log(`Job ${jobId} status:`, jobStatus);
    
    return NextResponse.json(jobStatus);

  } catch (error) {
    console.error('Job status API error:', error);
    
    if (error instanceof Error) {
      if (error.message.includes('API key') || error.message.includes('authentication')) {
        return NextResponse.json(
          { error: 'Parser service authentication failed' },
          { status: 503 }
        );
      }
      
      if (error.message.includes('404') || error.message.includes('not found')) {
        return NextResponse.json(
          { error: 'Job not found' },
          { status: 404 }
        );
      }
    }

    return NextResponse.json(
      { error: 'Failed to get job status' },
      { status: 500 }
    );
  }
}