import postgres from 'postgres';

/** The database `name` on the Postgres server of `TEST_DATABASE_URL`. */
export const databaseUrl = (serverUrl: string, name: string) => {
  const url = new URL(serverUrl);
  url.pathname = `/${name}`;
  return url.toString();
};

/** One statement on that server, over a connection of its own. */
export async function runStatement(serverUrl: string, statement: string) {
  const client = postgres(serverUrl, { max: 1, onnotice: () => {} });
  try {
    await client.unsafe(statement);
  } finally {
    await client.end();
  }
}
