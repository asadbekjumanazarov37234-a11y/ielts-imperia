import React, { createContext, useContext, useState, useCallback, useRef } from 'react';
import {
  JoinTestResponse, SectionConfig, CurrentSection, SubmitAnswer
} from '../types';

export const SS_PIN = 'ielts_active_pin';
export const SS_ANSWERS = 'ielts_test_answers';
export const SS_RULES_ACCEPTED = 'ielts_rules_accepted';

type TestPhase = 'idle' | 'join' | 'in-section' | 'section-transition' | 'completed';

interface StoredAnswersPayload {
  testSessionId: string;
  answers: Record<string, SubmitAnswer>;
}

interface TestContextType {
  phase: TestPhase;
  testSessionId: string | null;
  title: string;
  sections: SectionConfig[];
  currentSection: CurrentSection | null;
  /** ISO string from the server at the moment the current section was started/resumed.
   *  Used by the timer to correct for client clock drift. */
  serverTime: string | null;
  initialStrikes: number;
  answers: Record<string, SubmitAnswer>;
  setAnswer: (questionId: string, answer: SubmitAnswer) => void;
  initTest: (data: JoinTestResponse) => void;
  goToNextSection: (nextSection: CurrentSection | null) => void;
  updateSectionDeadline: (deadline: string, newServerTime: string) => void;
  completeTest: () => void;
  getAllAnswers: () => SubmitAnswer[];
  reset: () => void;
}

const TestContext = createContext<TestContextType | null>(null);

export function TestProvider({ children }: { children: React.ReactNode }) {
  const [phase, setPhase] = useState<TestPhase>('idle');
  const [testSessionId, setTestSessionId] = useState<string | null>(null);
  const testSessionIdRef = useRef<string | null>(null);
  const [title, setTitle] = useState('');
  const [sections, setSections] = useState<SectionConfig[]>([]);
  const [currentSection, setCurrentSection] = useState<CurrentSection | null>(null);
  const [serverTime, setServerTime] = useState<string | null>(null);
  const [initialStrikes, setInitialStrikes] = useState<number>(0);
  const [answers, setAnswers] = useState<Record<string, SubmitAnswer>>({});
  const answersRef = useRef<Record<string, SubmitAnswer>>({});

  const setAnswer = useCallback((questionId: string, answer: SubmitAnswer) => {
    setAnswers(prev => {
      const next = { ...prev, [questionId]: answer };
      answersRef.current = next;
      // Immediately persist scoped by testSessionId — refresh-safe, zero cross-test bleed
      try {
        if (testSessionIdRef.current) {
          const payload: StoredAnswersPayload = {
            testSessionId: testSessionIdRef.current,
            answers: next,
          };
          sessionStorage.setItem(SS_ANSWERS, JSON.stringify(payload));
        }
      } catch {}
      return next;
    });
  }, []);

  const initTest = useCallback((data: JoinTestResponse) => {
    testSessionIdRef.current = data.testSessionId;
    setTestSessionId(data.testSessionId);
    setTitle(data.title);
    setSections(data.sections);
    setCurrentSection(data.currentSection);
    // Store server time for timer drift correction
    setServerTime(data.serverTime ?? data.currentSection.serverTime ?? null);
    setInitialStrikes(data.tabSwitchCount ?? 0);

    // Start with server-saved answers (from resume)
    let restored: Record<string, SubmitAnswer> = {};
    if (data.currentSection?.answers) {
      data.currentSection.answers.forEach(a => {
        restored[a.questionId] = a;
      });
    }

    // Overlay with sessionStorage answers ONLY if they belong to this exact testSessionId
    try {
      const savedJson = sessionStorage.getItem(SS_ANSWERS);
      if (savedJson) {
        const parsed = JSON.parse(savedJson) as Partial<StoredAnswersPayload>;
        if (
          parsed &&
          typeof parsed === 'object' &&
          parsed.testSessionId === data.testSessionId &&
          parsed.answers &&
          typeof parsed.answers === 'object'
        ) {
          restored = { ...restored, ...parsed.answers };
        } else {
          // Clear stale answers from a different or legacy session
          sessionStorage.removeItem(SS_ANSWERS);
        }
      }
    } catch {}

    answersRef.current = restored;
    setAnswers(restored);
    setPhase('in-section');
  }, []);

  const goToNextSection = useCallback((nextSection: CurrentSection | null) => {
    if (!nextSection) {
      setPhase('completed');
      setCurrentSection(null);
      setServerTime(null);
    } else {
      setCurrentSection(nextSection);
      // advanceSection response includes serverTime at the top level of the section object
      setServerTime(nextSection.serverTime ?? null);
      setPhase('in-section');
    }
  }, []);

  const updateSectionDeadline = useCallback((deadline: string, newServerTime: string) => {
    setCurrentSection(prev => (prev ? { ...prev, deadline, serverTime: newServerTime } : prev));
    setServerTime(newServerTime);
  }, []);

  const completeTest = useCallback(() => {
    setPhase('completed');
  }, []);

  const getAllAnswers = useCallback(() => Object.values(answersRef.current), []);

  const reset = useCallback(() => {
    const oldSessionId = testSessionIdRef.current;
    testSessionIdRef.current = null;
    setPhase('idle');
    setTestSessionId(null);
    setTitle('');
    setSections([]);
    setCurrentSection(null);
    setServerTime(null);
    setInitialStrikes(0);
    answersRef.current = {};
    setAnswers({});
    try {
      sessionStorage.removeItem(SS_ANSWERS);
      sessionStorage.removeItem(SS_PIN);
      sessionStorage.removeItem(SS_RULES_ACCEPTED);
      if (oldSessionId) {
        sessionStorage.removeItem(`ielts_strikes_${oldSessionId}`);
      }
    } catch {}
  }, []);

  return (
    <TestContext.Provider value={{
      phase, testSessionId, title, sections, currentSection, serverTime, initialStrikes,
      answers, setAnswer, initTest, goToNextSection, updateSectionDeadline, completeTest, getAllAnswers, reset
    }}>
      {children}
    </TestContext.Provider>
  );
}

export function useTest() {
  const ctx = useContext(TestContext);
  if (!ctx) throw new Error('useTest must be inside TestProvider');
  return ctx;
}
