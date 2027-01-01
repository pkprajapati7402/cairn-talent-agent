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

export interface ClientScoredJob {
  id: string;
  title: string;
  company: string;
  location: string;
  jobType?: string;
  skills: string[];
  description: string;
  url: string;
  postedAt?: string;
  sourceTool: "search_jobs_by_keyword" | "search_jobs_by_resume";
  score: number;
  matchedSkills: string[];
  missingSkills: string[];
  experienceFit: "strong" | "good" | "stretch";
  explanation: string;
}

export interface ClientResumeProfile {
  skills: string[];
  yearsExperience: number | null;
  experienceLevel: "fresher" | "early" | "mid" | "senior";
  roles: string[];
  education: string[];
  domains: string[];
  summary: string;
  isSample?: boolean;
}

export interface ClientAttachment {
  name: string;
  format: "pdf" | "docx";
  sizeBytes: number;
  isSample?: boolean;
}

export interface ClientMessage {
  id: string;
  conversationId: string;
  role: "user" | "assistant" | "system";
  content: string;
  status: ClientMessageStatus;
  routeTaken?: string | null;
  sources?: ClientSourceCitation[] | null;
  jobs?: ClientScoredJob[] | null;
  attachment?: ClientAttachment | null;
  verifierStatus?: "pass" | "fail" | "skipped" | null;
  verifierNotes?: string | null;
  tokensUsed?: {
    inputTokens: number;
    outputTokens: number;
    thoughtsTokens: number;
    totalTokens: number;
  } | null;
  latencyMs?: number | null;
  feedbackValue?: "happy" | "neutral" | "not_happy" | null;
  feedbackThumb?: "up" | "down" | null;
  feedbackRating?: number | null;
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
