export type QuestionCategory =
  | "programs_and_fees"
  | "curriculum_and_schedule"
  | "founder_and_company"
  | "talent_hunt"
  | "projects_and_outcomes"
  | "career_advice"
  | "resume_and_jobs"
  | "small_talk"
  | "other";

export function classifyQuestionCategory(text: string): QuestionCategory {
  const q = text.toLowerCase();
  if (/^(hi|hello|hey|namaste|good\s+(morning|afternoon|evening)|thanks?|thank\s+you|ok|okay|bye)[!.?\s]*$/.test(q)) {
    return "small_talk";
  }
  if (/\b(resume|cv|job|jobs|opening|mcp|apply|hiring|career\s+match)\b/.test(q)) {
    return "resume_and_jobs";
  }
  if (/\b(fee|fees|cost|price|pricing|gst|₹|rs\.?|rupees|plan|standard|placement\s+support|mentorship|20,060|25,000|1,25,000)\b/.test(q)) {
    return "programs_and_fees";
  }
  if (/\b(week\s*\d|curriculum|syllabus|schedule|timing|ist|saturday|orchard|capstone|cohort|duration|6\s*week|jan|feb)\b/.test(q)) {
    return "curriculum_and_schedule";
  }
  if (/\b(talent\s+hunt|hackathon|deadline|prize|prizes|internship|referral|deliverable|architecture\s+form)\b/.test(q)) {
    return "talent_hunt";
  }
  if (/\b(vijender|founder|ceo|alumnx|iit|sibm|hyderabad|kondapur|address|contact|email|phone|whatsapp)\b/.test(q)) {
    return "founder_and_company";
  }
  if (/\b(project|projects|alumni|success\s+stor|placed|deepanshu|sravan|santhosh|sowjanya|naveen|vamsi|vishal|ramu|saathvik|drone|capacitor|vet|trading|agrigpt)\b/.test(q)) {
    return "projects_and_outcomes";
  }
  if (/\b(fde|forward\s+deployed|career|interview|roadmap|mistake|fresher|senior|manager|rag\s+vs|fine-tuning)\b/.test(q)) {
    return "career_advice";
  }
  return "other";
}

export function matchSmallTalkReply(text: string): string | null {
  const normalized = text.trim().toLowerCase().replace(/[!?.]+$/, "");

  if (/^(hi|hello|hey|hii|helo|namaste|good morning|good afternoon|good evening)$/.test(normalized)) {
    return "Hello! I'm the Alumnx AI Assistant. Ask me about Alumnx AI Labs, Vijender Pochampally, the AI FDE Accelerator, Personalised AI Mentorship, the FDE Talent Hunt, or upload a resume (coming next in Phase 3) to explore relevant jobs.";
  }

  if (/^(thanks|thank you|thx|ty|appreciated)$/.test(normalized)) {
    return "You're welcome! Let me know if you have any more questions about Alumnx programs, curriculum, or the FDE Talent Hunt.";
  }

  if (/^(who are you|what can you do|help)$/.test(normalized)) {
    return "I'm Cairn, the Alumnx AI Labs assistant. I answer questions grounded strictly in the Alumnx Knowledge Base (programs, fees, curriculum, Vijender Pochampally, projects, career advice, and the FDE Talent Hunt).";
  }

  if (/^(bye|goodbye|see you)$/.test(normalized)) {
    return "Goodbye! Feel free to come back anytime with questions about Alumnx AI Labs.";
  }

  return null;
}
