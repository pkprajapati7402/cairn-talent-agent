export type ClientMessageStatus =
  | "sending"
  | "sent"
  | "processing"
  | "answered"
  | "error";

export interface ClientSourceCitation {
  chunkId: string;
  section: string;
  title: string;
  quote: string;
  score: number;
}

export interface ClientMessage {
  id: string;
  conversationId: string;
  role: "user" | "assistant" | "system";
  content: string;
  status: ClientMessageStatus;
  routeTaken?: string | null;
  sources?: ClientSourceCitation[] | null;
  verifierStatus?: "pass" | "fail" | "skipped" | null;
  verifierNotes?: string | null;
  tokensUsed?: {
    inputTokens: number;
    outputTokens: number;
    thoughtsTokens: number;
    totalTokens: number;
  } | null;
  latencyMs?: number | null;
  createdAt: string;
}

export interface ClientConversation {
  id: string;
  title: string;
  questionCategory?: string | null;
  lastMessagePreview?: string | null;
  createdAt: string;
  updatedAt: string;
}
