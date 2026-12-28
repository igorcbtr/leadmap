import { cpSync, existsSync, mkdtempSync, readdirSync, rmSync } from 'node:fs';
import { createServer, type AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { afterEach, describe, expect, it } from 'vitest';
import { openDatabase } from '@/lib/db/index.ts';
import { createRepo } from '@/lib/db/repo.ts';
import { resetPassword } from '@/lib/db/reset-password.ts';

const dirs: string[] = [];
const temp = () => dirs[dirs.push(mkdtempSync(path.join(tmpdir(), 'leadmap-reset-'))) - 1];
afterEach(() => dirs.splice(0).forEach((dir) => rmSync(dir, { recursive: true, force: true })));

/** Порт, на котором сейчас никто не слушает. */
async function freePort() {
  const server = createServer();
  await new Promise<void>((done) => server.listen(0, '127.0.0.1', done));
  const { port } = server.address() as AddressInfo;
  await new Promise((done) => server.close(done));
  return port;
}

const rows = (file: string, table: string) => {
  const db = new DatabaseSync(file);
  const all = db.prepare(`SELECT * FROM ${table} ORDER BY 1`).all();
  db.close();
  return all;
};

function filled() {
  const dir = temp();
  const db = openDatabase(path.join(dir, 'leadmap.db'));
  db.exec(`
    INSERT INTO meta VALUES ('password', 'scrypt$a$b'), ('login_attempts', '{"count":5,"until":1}'), ('settings', '{"aiLimitUsd":1}');
    INSERT INTO sessions VALUES ('hash', 9999999999999);
    INSERT INTO clients VALUES ('c1', '{}', '2026-12-28'), ('c2', '{}', '2026-12-28');
    INSERT INTO suppressed VALUES ('s');
  `);
  return { dir, db, file: path.join(dir, 'leadmap.db') };
}

describe('сброс пароля', () => {
  it('стирает только пароль, попытки и входы, а копия хранит прежнее состояние', async () => {
    const { dir, db, file } = filled();
    db.close();
    const before = { clients: rows(file, 'clients'), suppressed: rows(file, 'suppressed') };
    const result = await resetPassword(dir, await freePort());
    expect(result).toMatchObject({ ok: true, clients: 2 });
    expect(rows(file, 'meta')).toEqual([{ key: 'settings', value: '{"aiLimitUsd":1}' }]);
    expect(rows(file, 'sessions')).toEqual([]);
    expect({ clients: rows(file, 'clients'), suppressed: rows(file, 'suppressed') }).toEqual(before);
    const { copy } = result as { copy: string };
    expect(path.dirname(copy)).toBe(dir);
    expect(rows(copy, 'meta')).toHaveLength(3);
    expect(rows(copy, 'clients')).toHaveLength(2);
  });
  it('копия включает записи, которые ещё только в журнале WAL', async () => {
    const { dir, db, file } = filled();
    // Копия файлов при открытой базе: так выглядит папка после аварийной остановки, данные в -wal.
    const crashed = temp();
    cpSync(dir, crashed, { recursive: true });
    db.close();
    expect(existsSync(path.join(crashed, path.basename(file) + '-wal'))).toBe(true);
    const result = await resetPassword(crashed, await freePort());
    expect(rows((result as { copy: string }).copy, 'clients')).toHaveLength(2);
  });
  it('отказывается, пока базу держит приложение или занят порт, и ничего не меняет', async () => {
    const { dir, db } = filled();
    const repo = createRepo(db);
    expect(repo.getMeta('password')).not.toBeNull();
    expect(await resetPassword(dir, await freePort())).toEqual({ ok: false, reason: 'running' });
    expect(repo.getMeta('password')).not.toBeNull();
    db.close();

    const server = createServer();
    await new Promise<void>((done) => server.listen(0, '127.0.0.1', done));
    expect(await resetPassword(dir, (server.address() as AddressInfo).port)).toEqual({ ok: false, reason: 'running' });
    server.close();
    expect(readdirSync(dir).filter((f) => f.includes('before-reset'))).toEqual([]);
  });
  it('без базы ничего не создаёт', async () => {
    const dir = path.join(temp(), 'data');
    expect(await resetPassword(dir, await freePort())).toEqual({ ok: false, reason: 'noDatabase' });
    expect(existsSync(dir)).toBe(false);
  });
});
