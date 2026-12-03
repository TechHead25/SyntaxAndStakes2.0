import { isDevMockEnabled } from '@/lib/mock';
import { createClient } from '@/lib/supabase/client';
import { createSupabaseDecoyService } from './decoys.service';
import { createSupabaseGridGenerationService } from './grid-generation.service';
import { createMockR1Services } from './mock-r1.service';
import { createSupabaseQuestionBankService } from './question-bank.service';
import type {
  DecoyService,
  GridGenerationService,
  QuestionBankService,
} from './types';

export interface R1AdminGateway {
  mode: 'supabase' | 'mock';
  questions: QuestionBankService;
  decoys: DecoyService;
  grids: GridGenerationService;
}

let cachedGateway: R1AdminGateway | null = null;

/**
 * Resolves the Round 1 data services using M2's Supabase browser client,
 * or M3's explicit development mock when NEXT_PUBLIC_USE_MOCKS=true in dev.
 * Never activates a silent mock fallback.
 */
export function getR1AdminGateway(): R1AdminGateway {
  if (cachedGateway) {
    return cachedGateway;
  }

  if (isDevMockEnabled()) {
    const mocks = createMockR1Services();
    cachedGateway = {
      mode: 'mock',
      questions: mocks.questions,
      decoys: mocks.decoys,
      grids: mocks.grids,
    };
    return cachedGateway;
  }

  const supabase = createClient();
  cachedGateway = {
    mode: 'supabase',
    questions: createSupabaseQuestionBankService(supabase),
    decoys: createSupabaseDecoyService(supabase),
    grids: createSupabaseGridGenerationService(supabase),
  };
  return cachedGateway;
}
