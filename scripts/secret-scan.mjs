import { execSync } from "node:child_process";
import fs from "node:fs";

const SECRET_PATTERNS = [
  { name: "Google API Key", regex: /AIza[0-9A-Za-z\-_]{35}/g },
  { name: "Private Key Header", regex: /-----BEGIN (?:RSA |EC |OPENSSH )?PRIVATE KEY-----/g },
  {
    name: "Postgres Credentials URI",
    regex: /postgres(?:ql)?:\/\/(?!user:pass@|username:password@|placeholder:placeholder@)[^:\s]+:[^@\s]+@[^\s"'`]+/g,
  },
  { name: "Hardcoded Alumnx MCP URL Token", regex: /https:\/\/api\.alumnx\.com\/mcp\/(?!sample\b|xxxx\b)[A-Za-z0-9_-]{8,}/g },
  { name: "Hardcoded Bearer Token", regex: /Authorization:\s*Bearer\s+(?!<key>|relay-secret)[A-Za-z0-9._-]{16,}/g },
];

const IGNORE_FILES = new Set(["scripts/secret-scan.mjs", "package-lock.json"]);

const trackedFiles = execSync("git ls-files", { encoding: "utf8" })
  .split(/\r?\n/)
  .map((f) => f.trim())
  .filter((f) => f.length > 0 && !IGNORE_FILES.has(f));

const findings = [];

for (const file of trackedFiles) {
  if (!fs.existsSync(file)) continue;
  const stat = fs.statSync(file);
  if (!stat.isFile() || stat.size > 2 * 1024 * 1024) continue;

  const content = fs.readFileSync(file, "utf8");
  for (const pattern of SECRET_PATTERNS) {
    pattern.regex.lastIndex = 0;
    const match = pattern.regex.exec(content);
    if (match) {
      findings.push({
        file,
        rule: pattern.name,
        sample: `${match[0].slice(0, 14)}...`,
      });
    }
  }
}

if (findings.length > 0) {
  console.error("Secret scan failed! Potential secrets found in tracked files:");
  for (const f of findings) {
    console.error(`- ${f.file}: ${f.rule} (${f.sample})`);
  }
  process.exit(1);
}

console.log(`Secret scan passed (${trackedFiles.length} tracked files checked, 0 secrets found).`);
