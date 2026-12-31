import fs from "node:fs";
import path from "node:path";
import { getSql, type SqlClient } from "./index";

export function loadSchemaStatements(): string[] {
  const schemaPath = path.resolve(process.cwd(), "src/server/db/schema.sql");
  const raw = fs.readFileSync(schemaPath, "utf8");
  const withoutComments = raw
    .split(/\r?\n/)
    .filter((line) => !line.trim().startsWith("--"))
    .join("\n");

  return withoutComments
    .split(";")
    .map((stmt) => stmt.trim())
    .filter((stmt) => stmt.length > 0);
}

export async function ensureSchema(sqlClient: SqlClient = getSql()): Promise<number> {
  const statements = loadSchemaStatements();
  for (const statement of statements) {
    await sqlClient.query(statement);
  }
  return statements.length;
}
