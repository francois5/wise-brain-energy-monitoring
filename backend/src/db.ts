import pg from 'pg';

// Un « pool » garde quelques connexions ouvertes vers PostgreSQL et les prête à chaque requête,
// au lieu d'en ouvrir une nouvelle à chaque fois.
export function createPool(databaseUrl: string) {
  return new pg.Pool({ connectionString: databaseUrl });
}

// Exécute `work` dans une transaction : tout est enregistré, ou rien (en cas d'erreur).
// TS : `(client: pg.PoolClient) => Promise<void>` décrit le paramètre `work` : une fonction
// asynchrone qui reçoit une connexion et ne renvoie rien.
export async function withTransaction(pool: pg.Pool, work: (client: pg.PoolClient) => Promise<void>) {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    await work(client);
    await client.query('COMMIT');
  } catch (error) {
    await client.query('ROLLBACK');
    throw error;
  } finally {
    client.release(); // rend la connexion au pool
  }
}
