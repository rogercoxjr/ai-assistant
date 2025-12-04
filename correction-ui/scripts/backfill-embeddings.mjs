#!/usr/bin/env node
/**
 * Backfill Email Embeddings Script
 *
 * This script backfills the email_embeddings table with embeddings from corrected classifications.
 *
 * Prerequisites:
 * - OPENAI_API_KEY environment variable set
 * - SUPABASE_URL environment variable set
 * - SUPABASE_SERVICE_ROLE_KEY environment variable set
 *
 * Usage:
 *   node scripts/backfill-embeddings.mjs [--batch-size=50] [--start-offset=0]
 */

import { createClient } from '@supabase/supabase-js';

// Support both VITE_ prefixed (from correction-ui .env) and non-prefixed env vars
const OPENAI_API_KEY = process.env.OPENAI_API_KEY || process.env.VITE_OPENAI_API_KEY;
const SUPABASE_URL = process.env.SUPABASE_URL || process.env.VITE_SUPABASE_URL || 'https://xmziovusqlmgygcrgyqt.supabase.co';
const SUPABASE_SERVICE_ROLE_KEY = process.env.SUPABASE_SERVICE_ROLE_KEY || process.env.SUPABASE_SERVICE_KEY || process.env.VITE_SUPABASE_SERVICE_KEY;

if (!OPENAI_API_KEY) {
  console.error('Error: OPENAI_API_KEY environment variable not set');
  process.exit(1);
}

if (!SUPABASE_SERVICE_ROLE_KEY) {
  console.error('Error: SUPABASE_SERVICE_ROLE_KEY environment variable not set');
  process.exit(1);
}

const supabase = createClient(SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY);

async function generateEmbedding(text) {
  const response = await fetch('https://api.openai.com/v1/embeddings', {
    method: 'POST',
    headers: {
      'Authorization': `Bearer ${OPENAI_API_KEY}`,
      'Content-Type': 'application/json'
    },
    body: JSON.stringify({
      model: 'text-embedding-ada-002',
      input: text
    })
  });

  if (!response.ok) {
    const errorText = await response.text();
    throw new Error(`OpenAI API error: ${response.status} - ${errorText}`);
  }

  const data = await response.json();
  return data.data[0].embedding;
}

async function backfillEmbeddings(batchSize = 50, startOffset = 0) {
  console.log(`Starting backfill with batch size ${batchSize}, starting at offset ${startOffset}`);

  // First, get total count
  const { count } = await supabase
    .from('classifications')
    .select('*', { count: 'exact', head: true })
    .not('corrected_timestamp', 'is', null);

  console.log(`Total corrected classifications: ${count}`);

  let offset = startOffset;
  let totalProcessed = 0;
  let totalErrors = 0;

  while (true) {
    // Get batch of corrected classifications with their emails
    const { data: classifications, error: classError } = await supabase
      .from('classifications')
      .select(`
        id,
        email_id,
        category,
        urgency,
        action,
        action_v2,
        confidence_score,
        summary,
        emails!inner(id, sender, subject, body)
      `)
      .not('corrected_timestamp', 'is', null)
      .range(offset, offset + batchSize - 1);

    if (classError) {
      console.error('Database error:', classError);
      break;
    }

    if (!classifications || classifications.length === 0) {
      console.log('No more records to process');
      break;
    }

    console.log(`\nProcessing batch at offset ${offset} (${classifications.length} records)...`);

    for (const c of classifications) {
      try {
        const email = c.emails;

        // Create document text
        const documentText = `Email from: ${email.sender || 'Unknown'}
Subject: ${email.subject || 'No Subject'}

Classification:
- Category: ${c.category}
- Urgency: ${c.urgency}
- Action: ${c.action || 'NONE'}
- Confidence: ${c.confidence_score || 0}

Summary: ${c.summary || 'No summary'}

Email body preview:
${(email.body || '').slice(0, 1500)}`;

        // Generate embedding
        const embedding = await generateEmbedding(documentText);

        // Check if embedding already exists for this email
        const { data: existing } = await supabase
          .from('email_embeddings')
          .select('id')
          .eq('metadata->>email_id', email.id.toString())
          .limit(1);

        if (existing && existing.length > 0) {
          // Update existing
          const { error: updateError } = await supabase
            .from('email_embeddings')
            .update({
              content: documentText,
              embedding: embedding,
              metadata: {
                email_id: email.id,
                category: c.category,
                urgency: c.urgency,
                action: c.action || 'NONE',
                action_v2: c.action_v2 || 'NONE',
                confidence_score: c.confidence_score,
                sender: email.sender,
                subject: email.subject
              }
            })
            .eq('id', existing[0].id);

          if (updateError) throw updateError;
          process.stdout.write('U');
        } else {
          // Insert new
          const { error: insertError } = await supabase
            .from('email_embeddings')
            .insert({
              content: documentText,
              embedding: embedding,
              metadata: {
                email_id: email.id,
                category: c.category,
                urgency: c.urgency,
                action: c.action || 'NONE',
                action_v2: c.action_v2 || 'NONE',
                confidence_score: c.confidence_score,
                sender: email.sender,
                subject: email.subject
              }
            });

          if (insertError) throw insertError;
          process.stdout.write('.');
        }

        totalProcessed++;

        // Rate limit: 50ms between requests to stay under OpenAI limits
        await new Promise(resolve => setTimeout(resolve, 50));
      } catch (e) {
        process.stdout.write('X');
        console.error(`\nError processing email ${c.email_id}: ${e.message}`);
        totalErrors++;
      }
    }

    offset += batchSize;
    console.log(`\n  Processed so far: ${totalProcessed}, Errors: ${totalErrors}`);

    // Small delay between batches
    await new Promise(resolve => setTimeout(resolve, 500));
  }

  console.log(`\n\nBackfill complete!`);
  console.log(`Total processed: ${totalProcessed}`);
  console.log(`Total errors: ${totalErrors}`);
}

// Parse command line arguments
const args = process.argv.slice(2);
let batchSize = 50;
let startOffset = 0;

for (const arg of args) {
  if (arg.startsWith('--batch-size=')) {
    batchSize = parseInt(arg.split('=')[1], 10);
  } else if (arg.startsWith('--start-offset=')) {
    startOffset = parseInt(arg.split('=')[1], 10);
  }
}

backfillEmbeddings(batchSize, startOffset);
