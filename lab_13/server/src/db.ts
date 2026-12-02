import pg from "pg";
import { env } from "./env.js";

// NUMERIC comes back as a string by default; money values here fit in a JS number.
pg.types.setTypeParser(pg.types.builtins.NUMERIC, (v) => Number(v));
// Keep DATE as "YYYY-MM-DD". As a JS Date it becomes local midnight and can shift a day in JSON.
pg.types.setTypeParser(pg.types.builtins.DATE, (v) => v);

export const pool = new pg.Pool({
  host: env.PG_HOST,
  port: env.PG_PORT,
  user: env.PG_USER,
  password: env.PG_PASSWORD,
  database: env.PG_DATABASE,
});

export const connectionString =
  `postgresql://${encodeURIComponent(env.PG_USER)}:${encodeURIComponent(env.PG_PASSWORD)}` +
  `@${env.PG_HOST}:${env.PG_PORT}/${env.PG_DATABASE}`;
