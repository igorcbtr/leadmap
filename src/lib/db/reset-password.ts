// Сброс забытого пароля: стирает только пароль, счётчик попыток и входы. Клиенты и настройки остаются.
import { chmodSync, existsSync } from 'node:fs';
import { connect } from 'node:net';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';

export type ResetResult =
  | { ok: true; clients: number; copy: string }
  | { ok: false; reason: 'running' | 'noDatabase' };

const listening = (port: number) =>
  new Promise<boolean>((resolve) => {
    const socket = connect({ port, host: '127.0.0.1' });
    const done = (result: boolean) => {
      socket.destroy();
      resolve(result);
    };
    socket.once('connect', () => done(true)).once('error', () => done(false));
    socket.setTimeout(2000, () => done(true));
  });

/** SQLITE_BUSY и SQLITE_LOCKED: базу держит открытой кто-то ещё. */
const isBusy = (error: unknown) => [5, 6].includes(((error as { errcode?: number }).errcode ?? 0) & 0xff);

export async function resetPassword(dataDir: string, port: number, now = new Date()): Promise<ResetResult> {
  const file = path.join(dataDir, 'leadmap.db');
  if (!existsSync(file)) return { ok: false, reason: 'noDatabase' };
  if (await listening(port)) return { ok: false, reason: 'running' };

  const db = new DatabaseSync(file);
  try {
    // Монопольный режим не получить, пока приложение держит базу открытой, на каком бы порту оно ни работало.
    db.exec('PRAGMA locking_mode = EXCLUSIVE; PRAGMA secure_delete = ON; BEGIN EXCLUSIVE; COMMIT;');
    const copy = path.join(dataDir, `leadmap-before-reset-${now.toISOString().replace(/[:.]/g, '-')}.db`);
    // VACUUM INTO берёт и то, что ещё лежит в журнале WAL.
    db.prepare('VACUUM INTO ?').run(copy);
    chmodSync(copy, 0o600);
    db.exec("BEGIN; DELETE FROM meta WHERE key IN ('password', 'login_attempts'); DELETE FROM sessions; COMMIT;");
    const { n } = db.prepare('SELECT count(*) AS n FROM clients').get() as { n: number };
    return { ok: true, clients: n, copy };
  } catch (error) {
    if (isBusy(error)) return { ok: false, reason: 'running' };
    throw error;
  } finally {
    db.close();
  }
}
