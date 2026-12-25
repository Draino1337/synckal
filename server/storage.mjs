import fs from 'node:fs/promises';
import path from 'node:path';
import pg from 'pg';

// Один процесс обслуживает комнаты. Один ключ на комнату, включая отметку о роспуске.
export async function fileStore(dir) {
  await fs.mkdir(dir, { recursive: true, mode: 0o700 });
  return {
    async load() {
      const files = (await fs.readdir(dir)).filter((f) => /^[a-z0-9-]{3,32}\.json$/.test(f));
      const rooms = await Promise.all(
        files.map(async (f) => {
          const text = await fs.readFile(path.join(dir, f), 'utf8');
          try {
            return JSON.parse(text);
          } catch {
            console.error('Повреждён файл комнаты, пропускаем', f); // одна комната не должна мешать запуску остальных
          }
        }),
      );
      return rooms.filter(Boolean);
    },
    async put(id, data) {
      const file = path.join(dir, id + '.json');
      if (!data) return fs.rm(file, { force: true });
      await fs.writeFile(file + '.tmp', JSON.stringify(data), { mode: 0o600 });
      await fs.rename(file + '.tmp', file);
    },
  };
}

export async function postgresStore(db) {
  await db.query('CREATE TABLE IF NOT EXISTS synckal_rooms (id text PRIMARY KEY, state jsonb NOT NULL)');
  return {
    async load() {
      return (await db.query('SELECT state FROM synckal_rooms')).rows.map((r) => r.state);
    },
    async put(id, data) {
      if (!data) return db.query('DELETE FROM synckal_rooms WHERE id = $1', [id]);
      await db.query('INSERT INTO synckal_rooms (id, state) VALUES ($1, $2) ON CONFLICT (id) DO UPDATE SET state = EXCLUDED.state', [
        id,
        JSON.stringify(data),
      ]);
    },
    close: () => db.end(),
  };
}

export async function openStore() {
  if (!process.env.DATABASE_URL) {
    if (process.env.RENDER_EXTERNAL_URL) console.warn('DATABASE_URL не задан. Render может удалить локальные комнаты при перезапуске.');
    return fileStore(process.env.ROOM_DIR || '.synckal');
  }
  const pool = new pg.Pool({ connectionString: process.env.DATABASE_URL, connectionTimeoutMillis: 5000, query_timeout: 10000 });
  pool.on('error', (e) => console.error('PostgreSQL', e.code));
  return postgresStore(pool);
}

// Сохраняем по порядку. При медленной записи объединяем изменения одной комнаты.
export function writer(store, snapshot) {
  const dirty = new Set();
  let running;
  let failed = false;
  async function drain() {
    try {
      // Перед первой записью даём вызывающему коду установить running.
      await Promise.resolve();
      for (const id of dirty) {
        dirty.delete(id);
        try {
          await store.put(id, snapshot(id));
        } catch (e) {
          dirty.add(id);
          failed = true;
          console.error('Не удалось сохранить комнаты', e.code);
          return false;
        }
      }
      failed = false;
      return true;
    } finally {
      running = null;
    }
  }
  function flush() {
    return (running ??= drain());
  }
  return {
    save(id) {
      dirty.add(id);
      return flush();
    },
    flush,
    healthy: () => !failed,
  };
}
