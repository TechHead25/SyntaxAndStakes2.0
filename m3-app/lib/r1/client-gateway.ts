import { createClient } from "@/lib/supabase/client";
import { isSupabaseConfigured } from "@/lib/supabase/config";
import { createMockQuestionBankService } from "./mock-question-bank";
import { createSupabaseQuestionBankService } from "./question-bank.service";
import {
  getSupabaseSessionInfo,
  signInWithEmailPassword,
  signOutSession,
} from "./session.service";
import type { QuestionBankService, SessionInfo } from "./types";

export interface QuestionBankGateway {
  service: QuestionBankService;
  getSessionInfo: () => Promise<SessionInfo>;
  signIn: (email: string, password: string) => Promise<void>;
  signOut: () => Promise<void>;
}

const MOCK_SESSION: SessionInfo = {
  mode: "mock",
  authenticated: true,
  email: "demo-admin@local",
  role: "admin",
  displayName: "Local Demo Admin",
};

let cachedGateway: QuestionBankGateway | null = null;

/**
 * Provides the active Question Bank service and session helpers without
 * exposing Supabase internals to UI components.
 */
export function getQuestionBankGateway(): QuestionBankGateway {
  if (cachedGateway) {
    return cachedGateway;
  }

  if (isSupabaseConfigured()) {
    const supabase = createClient();
    if (supabase) {
      cachedGateway = {
        service: createSupabaseQuestionBankService(supabase),
        getSessionInfo: () => getSupabaseSessionInfo(supabase),
        signIn: (email, password) =>
          signInWithEmailPassword(supabase, email, password),
        signOut: () => signOutSession(supabase),
      };
      return cachedGateway;
    }
  }

  cachedGateway = {
    service: createMockQuestionBankService(),
    getSessionInfo: async () => MOCK_SESSION,
    signIn: async () => undefined,
    signOut: async () => undefined,
  };
  return cachedGateway;
}
