// Applies db/*.sql through node-pg, one statement at a time.
// Usage: node scripts/run-sql.mjs [schema|seed]
// Default (no argument) runs schema, then seed.
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import pg from "pg";
import dotenv from "dotenv";

dotenv.config({ path: resolve(process.cwd(), ".env"), quiet: true });

const schemaFile = resolve(process.cwd(), "db/01-schema.sql");
const seedFile = resolve(process.cwd(), "db/02-seed.sql");

const mode = process.argv[2];
const files =
  mode === "schema" ? [schemaFile] : mode === "seed" ? [seedFile] : [schemaFile, seedFile];

if (mode && mode !== "schema" && mode !== "seed") {
  console.error("Usage: node scripts/run-sql.mjs [schema|seed]");
  process.exit(1);
}

const client = new pg.Client({
  host: process.env.PG_HOST || "localhost",
  port: Number(process.env.PG_PORT || 5433),
  user: process.env.PG_USER || "support",
  password: process.env.PG_PASSWORD || "support123",
  database: process.env.PG_DATABASE || "support",
  connectionTimeoutMillis: 5000,
});

// Splits a script on semicolons that end a statement. Keeps dollar-quoted
// blocks (the seed DO $$ ... $$) and string literals intact.
function splitSql(sql) {
  const statements = [];
  let current = "";
  let i = 0;
  let dollarTag = null;

  while (i < sql.length) {
    if (dollarTag) {
      if (sql.startsWith(dollarTag, i)) {
        current += dollarTag;
        i += dollarTag.length;
        dollarTag = null;
      } else {
        current += sql[i++];
      }
      continue;
    }

    if (sql[i] === "-" && sql[i + 1] === "-") {
      const nl = sql.indexOf("\n", i);
      i = nl === -1 ? sql.length : nl + 1;
      continue;
    }

    if (sql[i] === "'") {
      current += sql[i++];
      while (i < sql.length) {
        current += sql[i];
        if (sql[i] === "'") {
          i++;
          if (sql[i] === "'") {
            current += sql[i++];
            continue;
          }
          break;
        }
        i++;
      }
      continue;
    }

    if (sql[i] === "$") {
      const match = /^\$[A-Za-z0-9_]*\$/.exec(sql.slice(i));
      if (match) {
        dollarTag = match[0];
        current += dollarTag;
        i += dollarTag.length;
        continue;
      }
    }

    if (sql[i] === ";") {
      const statement = current.trim();
      if (statement) statements.push(statement);
      current = "";
      i++;
      continue;
    }

    current += sql[i++];
  }

  const tail = current.trim();
  if (tail) statements.push(tail);
  return statements;
}

function preview(statement) {
  return statement.replace(/\s+/g, " ").slice(0, 90);
}

try {
  await client.connect();
  console.log(
    `Connected to ${client.database} at ${client.host}:${client.port} as ${client.user}`,
  );

  for (const file of files) {
    const statements = splitSql(readFileSync(file, "utf8"));
    const label = file.endsWith("01-schema.sql") ? "schema" : "seed";
    console.log(`\n${label}: ${statements.length} statements`);

    await client.query("BEGIN");
    try {
      for (let n = 0; n < statements.length; n++) {
        const statement = statements[n];
        console.log(`  ${n + 1}/${statements.length} ${preview(statement)}`);
        await client.query(statement);
      }
      await client.query("COMMIT");
    } catch (error) {
      await client.query("ROLLBACK");
      throw error;
    }
  }

  console.log("\nDone.");
} catch (error) {
  const details =
    error instanceof AggregateError
      ? error.errors.map((item) => item.message).filter(Boolean).join("; ")
      : error.message;
  console.error(`\n${details || error.code || "SQL script failed"}`);
  process.exitCode = 1;
} finally {
  await client.end().catch(() => {});
}
