import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { after, before, test } from 'node:test';
import pg from 'pg';
import { insertPayment } from '../src/write.ts';

const url = process.env.TEST_DATABASE_URL;
const STUDENT_ID = '00000000-0000-4000-8000-000000000001';

const connect = async () => {
  const client = new pg.Client({ connectionString: url });
  await client.connect();
  return client;
};
const count = async (client: pg.Client) =>
  Number(
    (await client.query('select count(*) as n from trial.payment')).rows[0].n
  );

let main: pg.Client;
let other: pg.Client;

before(async () => {
  if (!url) return;
  main = await connect();
  other = await connect();
  await main.query(
    await readFile(new URL('../trial.sql', import.meta.url), 'utf8')
  );
});

after(async () => {
  if (!url) return;
  await main.query('drop schema trial cascade');
  await main.end();
  await other.end();
});

test(
  'one write adds one payment, seen from a second connection',
  { skip: !url },
  async () => {
    const before = await count(other);
    assert.equal(await insertPayment(main, { fail: false }), before + 1);
    assert.equal(await count(other), before + 1);
  }
);

test(
  'a forced error leaves no payment on the same client',
  { skip: !url },
  async () => {
    const before = await count(main);
    await assert.rejects(insertPayment(main, { fail: true }), /forced error/);
    assert.equal(await count(main), before);
  }
);

test(
  'the write waits for a lock on the student row',
  { skip: !url },
  async () => {
    await other.query('begin');
    await other.query(
      'select id from trial.student where id = $1 for no key update',
      [STUDENT_ID]
    );
    let finished = false;
    const write = insertPayment(main, { fail: false }).then(() => {
      finished = true;
    });
    await new Promise((resolve) => setTimeout(resolve, 500));
    assert.equal(finished, false);
    await other.query('commit');
    await write;
    assert.equal(finished, true);
  }
);
