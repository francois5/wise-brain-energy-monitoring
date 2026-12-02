import pg from 'pg';

// Un « pool » garde quelques connexions ouvertes vers PostgreSQL et les prête à chaque requête,
// au lieu d'en ouvrir une nouvelle à chaque fois.
export function createPool(databaseUrl: string) {
  return new pg.Pool({ connectionString: databaseUrl });
}
