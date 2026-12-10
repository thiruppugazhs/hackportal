import {z} from 'zod';
import {adminClient} from '@/lib/supabase';

const purgeResult = z.union([
  z.object({done: z.literal(true)}),
  z.object({files: z.array(z.object({bucket_id: z.string(), name: z.string()})).min(1)}),
]);

export async function permanentlyRemovePortalRecords(id: string, deleteAccount: boolean) {
  const service = adminClient();
  let previousFiles: string | undefined;

  for (;;) {
    const {data, error} = await service.rpc('purge_portal_records', {target_id: id, delete_account: deleteAccount});
    if (error) throw error;
    const result = purgeResult.parse(data);
    if ('done' in result) return;
    const currentFiles = JSON.stringify(result.files);
    if (currentFiles === previousFiles) throw new Error('Storage removal made no progress');
    previousFiles = currentFiles;

    const byBucket = new Map<string, string[]>();
    for (const file of result.files) {
      const names = byBucket.get(file.bucket_id) ?? [];
      names.push(file.name);
      byBucket.set(file.bucket_id, names);
    }
    for (const [bucket, names] of byBucket) {
      const {error} = await service.storage.from(bucket).remove(names);
      if (error) throw error;
    }
  }
}
