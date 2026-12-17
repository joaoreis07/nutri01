import pg from 'pg';

const { Pool } = pg;
let pool;

export function getPool() {
  if (pool) return pool;
  const connectionString = process.env.DATABASE_URL;
  if (!connectionString) throw new Error('DATABASE_URL is not configured');
  const parsed = new URL(connectionString);
  if (parsed.protocol !== 'postgres:' && parsed.protocol !== 'postgresql:') {
    throw new Error('DATABASE_URL must use PostgreSQL');
  }
  pool = new Pool({
    connectionString,
    ssl: { rejectUnauthorized: true },
    max: Number(process.env.PG_POOL_MAX || 1),
    idleTimeoutMillis: 10_000,
    connectionTimeoutMillis: 5_000,
    keepAlive: true,
    application_name: 'nutri01-netlify',
  });
  pool.on('error', () => {
    // Never log driver messages: they can include host or query details.
    console.error('Unexpected idle PostgreSQL client error');
  });
  return pool;
}

export async function query(text, values = []) {
  return getPool().query(text, values);
}

export async function closePoolForTests() {
  if (!pool) return;
  const current = pool;
  pool = undefined;
  await current.end();
}
