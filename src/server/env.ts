import { z } from "zod";

const PLACEHOLDER_PREFIX = "PLACEHOLDER_";

function isNonPlaceholderString(value: string): boolean {
  const trimmed = value.trim();
  return trimmed.length > 0 && !trimmed.startsWith(PLACEHOLDER_PREFIX);
}

const serverEnvSchema = z.object({
  GEMINI_FDE_TALENT_HUNT_KEY: z
    .string()
    .min(1, "GEMINI_FDE_TALENT_HUNT_KEY is required")
    .refine(isNonPlaceholderString, "GEMINI_FDE_TALENT_HUNT_KEY is still a placeholder"),
  GEMINI_BASE_URL: z
    .url("GEMINI_BASE_URL must be a valid URL")
    .default("https://fde-talent-hunt-geminikeys.onrender.com"),
  GEMINI_MODEL: z.string().min(1).default("gemini-3.5-flash-lite"),
  GEMINI_EMBEDDING_MODEL: z.string().min(1).default("gemini-embedding-001"),
  ALUMNX_MCP_URL: z
    .string()
    .optional()
    .default("")
    .transform((v) => v.trim()),
  DATABASE_URL: z
    .string()
    .min(1, "DATABASE_URL is required")
    .refine(isNonPlaceholderString, "DATABASE_URL is still a placeholder")
    .refine(
      (v) => v.startsWith("postgres://") || v.startsWith("postgresql://"),
      "DATABASE_URL must be a postgres:// or postgresql:// connection string",
    ),
  SESSION_SECRET: z
    .string()
    .min(32, "SESSION_SECRET must be at least 32 characters")
    .refine(isNonPlaceholderString, "SESSION_SECRET is still a placeholder"),
  ADMIN_PASSWORD: z
    .string()
    .min(8, "ADMIN_PASSWORD must be at least 8 characters")
    .refine(isNonPlaceholderString, "ADMIN_PASSWORD is still a placeholder"),
  DAILY_BUDGET_USD: z.coerce
    .number()
    .finite()
    .positive("DAILY_BUDGET_USD must be positive")
    .max(0.55, "DAILY_BUDGET_USD cannot exceed the monthly relay cap of $0.55")
    .default(0.1),
});

export type ServerEnv = z.infer<typeof serverEnvSchema>;

export interface EnvReadiness {
  llmConfigured: boolean;
  databaseConfigured: boolean;
  mcpConfigured: boolean;
  sessionConfigured: boolean;
  adminConfigured: boolean;
  geminiBaseUrl: string;
  geminiModel: string;
  geminiEmbeddingModel: string;
  dailyBudgetUsd: number;
}

export function parseEnv(raw: Record<string, string | undefined>): ServerEnv {
  return serverEnvSchema.parse(raw);
}

export function isConfiguredValue(value: string | undefined): value is string {
  return typeof value === "string" && isNonPlaceholderString(value);
}

export function getEnvReadiness(
  raw: Record<string, string | undefined> = process.env,
): EnvReadiness {
  const budgetParsed = Number(raw.DAILY_BUDGET_USD ?? "0.10");
  return {
    llmConfigured: isConfiguredValue(raw.GEMINI_FDE_TALENT_HUNT_KEY),
    databaseConfigured:
      isConfiguredValue(raw.DATABASE_URL) &&
      (raw.DATABASE_URL.startsWith("postgres://") ||
        raw.DATABASE_URL.startsWith("postgresql://")),
    mcpConfigured:
      isConfiguredValue(raw.ALUMNX_MCP_URL) &&
      /^https?:\/\//i.test(raw.ALUMNX_MCP_URL.trim()),
    sessionConfigured:
      isConfiguredValue(raw.SESSION_SECRET) && raw.SESSION_SECRET.length >= 32,
    adminConfigured:
      isConfiguredValue(raw.ADMIN_PASSWORD) && raw.ADMIN_PASSWORD.length >= 8,
    geminiBaseUrl:
      raw.GEMINI_BASE_URL?.trim() || "https://fde-talent-hunt-geminikeys.onrender.com",
    geminiModel: raw.GEMINI_MODEL?.trim() || "gemini-3.5-flash-lite",
    geminiEmbeddingModel:
      raw.GEMINI_EMBEDDING_MODEL?.trim() || "gemini-embedding-001",
    dailyBudgetUsd:
      Number.isFinite(budgetParsed) && budgetParsed > 0 ? budgetParsed : 0.1,
  };
}

let cachedEnv: ServerEnv | null = null;

export function getEnv(): ServerEnv {
  if (cachedEnv) {
    return cachedEnv;
  }
  cachedEnv = parseEnv(process.env);
  return cachedEnv;
}

export function getLlmEnv(): Pick<
  ServerEnv,
  | "GEMINI_FDE_TALENT_HUNT_KEY"
  | "GEMINI_BASE_URL"
  | "GEMINI_MODEL"
  | "GEMINI_EMBEDDING_MODEL"
  | "DAILY_BUDGET_USD"
> {
  const llmSchema = serverEnvSchema.pick({
    GEMINI_FDE_TALENT_HUNT_KEY: true,
    GEMINI_BASE_URL: true,
    GEMINI_MODEL: true,
    GEMINI_EMBEDDING_MODEL: true,
    DAILY_BUDGET_USD: true,
  });
  return llmSchema.parse(process.env);
}

export function getDatabaseEnv(): Pick<ServerEnv, "DATABASE_URL"> {
  return serverEnvSchema.pick({ DATABASE_URL: true }).parse(process.env);
}

export function resetEnvCacheForTests(): void {
  cachedEnv = null;
}
