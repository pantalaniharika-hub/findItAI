/**
 * Optional CLI Seed Script — FindIt AI
 * Inserts realistic Lost & Found reports THROUGH THE REAL PIPELINE
 * (Vision Agent -> Item Analysis Agent + pgvector embedding -> Matching Agent -> Notification Agent).
 *
 * Usage:
 *   npm run seed
 *
 * Requires NEXT_PUBLIC_SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY, and GEMINI_API_KEY in .env.local.
 */
import { createAdminSupabaseClient } from '../lib/supabase/admin';
import { runReportIngestionPipeline } from '../lib/agents/pipeline';
import { generateReportCode } from '../lib/sanitize';

async function ensureUser(
  email: string,
  fullName: string,
  role: 'user' | 'admin' = 'user',
): Promise<string> {
  const admin = createAdminSupabaseClient();
  const { data: list } = await admin.auth.admin.listUsers();
  const existing = list.users.find((u) => u.email === email);
  if (existing) return existing.id;

  const { data, error } = await admin.auth.admin.createUser({
    email,
    email_confirm: true,
    user_metadata: { full_name: fullName },
  });
  if (error || !data.user) {
    throw new Error(`Failed to create seed user ${email}: ${error?.message}`);
  }
  await admin.from('profiles').update({ role }).eq('id', data.user.id);
  return data.user.id;
}

async function seed(): Promise<void> {
  process.stdout.write('Seeding FindIt AI via REAL AI pipeline...\n');
  const ownerId = await ensureUser('aarav.demo@campus.edu', 'Aarav Mehta');
  const finderId = await ensureUser('maya.demo@campus.edu', 'Maya Lin');
  await ensureUser('staff.demo@campus.edu', 'Campus Security Staff', 'admin');

  const admin = createAdminSupabaseClient();
  const lostTime = new Date(Date.now() - 4 * 3600 * 1000).toISOString();
  const foundTime = new Date(Date.now() - 2 * 3600 * 1000).toISOString();

  const { data: lostItem, error: lErr } = await admin
    .from('items')
    .insert({
      report_code: generateReportCode('lost'),
      type: 'lost',
      category: 'Electronics',
      title: 'Sony WH-1000XM5 Midnight Blue Headphones',
      description:
        'Noise-cancelling over-ear headphones inside a charcoal zippered hard case with USB-C cable.',
      location_text: 'Central Library, 3rd Floor Quiet Zone',
      event_time: lostTime,
      owner_id: ownerId,
    })
    .select('id, report_code')
    .single();

  if (lErr || !lostItem) throw new Error(lErr?.message ?? 'Failed to insert lost item');

  await admin.from('item_private_details').insert({
    item_id: lostItem.id,
    owner_id: ownerId,
    details:
      'Copper 0.73mm Dunlop guitar pick tucked inside the case mesh pocket and serial suffix 7742.',
  });

  process.stdout.write(`Running real pipeline for Lost item ${lostItem.report_code}...\n`);
  await runReportIngestionPipeline(lostItem.id as string);

  const { data: foundItem, error: fErr } = await admin
    .from('items')
    .insert({
      report_code: generateReportCode('found'),
      type: 'found',
      category: 'Electronics',
      title: 'Sony Over-Ear Headphones in Dark Carrying Case',
      description:
        'Dark navy wireless Sony headphones in a gray zip case left under study carrel 3B.',
      location_text: 'Central Library, 3rd Floor Carrel 3B',
      kept_location: 'Central Library Front Security Desk',
      event_time: foundTime,
      owner_id: finderId,
    })
    .select('id, report_code')
    .single();

  if (fErr || !foundItem) throw new Error(fErr?.message ?? 'Failed to insert found item');

  process.stdout.write(`Running real pipeline for Found item ${foundItem.report_code}...\n`);
  const result = await runReportIngestionPipeline(foundItem.id as string);
  process.stdout.write(`Seed completed cleanly: ${JSON.stringify(result.matchResult)}\n`);
}

seed().catch((err) => {
  process.stderr.write(`Seed failed: ${err instanceof Error ? err.message : String(err)}\n`);
  process.exit(1);
});
