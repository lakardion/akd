import type { Client } from 'pg';

const STUDENT_ID = '00000000-0000-4000-8000-000000000001';

/** Inserts one payment of 1 h in a transaction and returns the hours after it. */
export async function insertPayment(
  client: Client,
  { fail }: { fail: boolean }
): Promise<number> {
  await client.query('begin');
  try {
    await client.query(
      'select id from trial.student where id = $1 for update',
      [STUDENT_ID]
    );
    const { rows } = await client.query<{ hours: string }>(
      'select coalesce(sum(hours), 0) as hours from trial.payment where student_id = $1',
      [STUDENT_ID]
    );
    await client.query(
      'insert into trial.payment (student_id, hours) values ($1, $2)',
      [STUDENT_ID, 1]
    );
    if (fail) throw new Error('forced error');
    await client.query('commit');
    return Number(rows[0]?.hours) + 1;
  } catch (error) {
    await client.query('rollback').catch(() => {});
    throw error;
  }
}
