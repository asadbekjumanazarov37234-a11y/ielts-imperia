import { Response } from 'express';
import { z } from 'zod';
import { AuthRequest, SubmitAnswer } from '../types';
import { joinTest, advanceSection, confirmSectionStart, recordTabSwitch, updateActiveAnswers } from '../services/sessionService';
import { submitTest } from '../services/resultService';
import prisma from '../config/database';
import { getIO } from '../socket/socketHandler';

const joinSchema = z.object({ pin: z.string().length(4).regex(/^\d{4}$/) });

const answerItemSchema = z.object({
  questionId: z.string(),
  questionType: z.string().transform(v => v.toUpperCase()).pipe(z.enum(['VOCABULARY', 'GRAMMAR'])),
  selectedAnswer: z.string(),
  questionText: z.string().optional().default(''),
});

const submitSchema = z.object({
  answers: z.array(answerItemSchema).default([]),
});

const advanceSchema = z.object({
  testSessionId: z.string().min(1),
  answers: z.array(answerItemSchema).optional().default([]),
  currentSectionOrder: z.number().int().min(1).optional(),
});

const saveAnswersSchema = z.object({
  testSessionId: z.string().min(1),
  answers: z.array(answerItemSchema),
});

const confirmSectionSchema = z.object({
  testSessionId: z.string().min(1),
});

const tabSwitchSchema = z.object({
  testSessionId: z.string().min(1),
  violationType: z.string().optional(),
  isFatal: z.boolean().optional(),
});

export async function handleJoinTest(req: AuthRequest, res: Response): Promise<void> {
  try {
    const parsed = joinSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ success: false, message: 'Invalid PIN format (must be 4 digits)' });
      return;
    }
    const data = await joinTest(req.user!.userId, parsed.data.pin);

    // Notify admin via socket only when joining/resuming an active test
    if (!('autoSubmitted' in data && data.autoSubmitted)) {
      try {
        const io = getIO();
        io.to(`admin_room`).emit('student_joined', {
          studentId: req.user!.userId,
          username: req.user!.username,
          testSessionId: data.testSessionId,
          pinCode: parsed.data.pin,
        });
      } catch (socketErr) {
        console.warn('[Join] Socket notify failed (non-fatal):', socketErr);
      }
    }

    res.json({ success: true, data });
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : 'Failed to join test';
    res.status(400).json({ success: false, message });
  }
}

export async function handleAdvanceSection(req: AuthRequest, res: Response): Promise<void> {
  try {
    const parsed = advanceSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ success: false, message: 'Invalid advance payload' });
      return;
    }
    const nextSection = await advanceSection(
      req.user!.userId,
      parsed.data.testSessionId,
      parsed.data.answers as SubmitAnswer[],
      parsed.data.currentSectionOrder
    );
    res.json({ success: true, data: nextSection });
  } catch (err: unknown) {
    console.error('[Advance] Error:', err);
    const message = err instanceof Error ? err.message : 'Bo\'limga o\'tishda xatolik';
    res.status(500).json({ success: false, message });
  }
}

export async function handleConfirmSection(req: AuthRequest, res: Response): Promise<void> {
  try {
    const parsed = confirmSectionSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ success: false, message: 'testSessionId required' });
      return;
    }
    const timing = await confirmSectionStart(req.user!.userId, parsed.data.testSessionId);
    res.json({ success: true, data: timing });
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : 'Failed to confirm section start';
    res.status(400).json({ success: false, message });
  }
}

export async function handleSubmitAnswers(req: AuthRequest, res: Response): Promise<void> {
  try {
    const parsed = saveAnswersSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ success: false, message: 'testSessionId and valid answers required' });
      return;
    }
    await updateActiveAnswers(
      req.user!.userId,
      parsed.data.testSessionId,
      parsed.data.answers as SubmitAnswer[]
    );
    res.json({ success: true });
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : 'Failed to save answers';
    res.status(500).json({ success: false, message });
  }
}

export async function handleSubmitTest(req: AuthRequest, res: Response): Promise<void> {
  try {
    const { testSessionId } = req.params;
    const parsed = submitSchema.safeParse(req.body);
    if (!parsed.success) {
      console.error('[Submit] Validation failed:', JSON.stringify(parsed.error.errors));
      res.status(400).json({ success: false, message: 'Javoblar formati noto\'g\'ri', details: parsed.error.errors });
      return;
    }

    const result = await submitTest(req.user!.userId, testSessionId, parsed.data.answers as SubmitAnswer[]);

    // Notify admin
    try {
      const io = getIO();
      io.to(`admin_room`).emit('student_submitted', {
        studentId: req.user!.userId,
        username: req.user!.username,
        testSessionId,
        totalScore: result.totalScore,
      });
    } catch (socketErr) {
      console.warn('[Submit] Socket notify failed (non-fatal):', socketErr);
    }

    res.json({ success: true, data: result });
  } catch (err: unknown) {
    console.error('[Submit] Error:', err);
    const message = err instanceof Error ? err.message : 'Test yakunlashda xatolik yuz berdi';
    res.status(500).json({ success: false, message });
  }
}

export async function handleTabSwitch(req: AuthRequest, res: Response): Promise<void> {
  try {
    const parsed = tabSwitchSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ success: false, message: 'testSessionId required' });
      return;
    }
    const { testSessionId, violationType, isFatal } = parsed.data;

    const count = await recordTabSwitch(req.user!.userId, testSessionId);

    try {
      const io = getIO();
      io.to(`admin_room`).emit('student_violation', {
        studentId: req.user!.userId,
        username: req.user!.username,
        testSessionId,
        violationType: violationType || 'tab-switch',
        strikeCount: count,
        isFatal: isFatal ?? count >= 3,
        timestamp: new Date(),
      });
    } catch (socketErr) {
      console.warn('[TabSwitch] Socket notify failed (non-fatal):', socketErr);
    }

    res.json({ success: true, data: { tabSwitchCount: count } });
  } catch {
    res.status(500).json({ success: false, message: 'Failed to record tab switch' });
  }
}

export async function handleGetActiveSession(req: AuthRequest, res: Response): Promise<void> {
  try {
    const session = await prisma.activeSession.findFirst({
      where: { studentId: req.user!.userId, isActive: true },
      include: { testSession: { include: { sections: { orderBy: { sectionOrder: 'asc' } } } } },
    });
    res.json({ success: true, data: session });
  } catch {
    res.status(500).json({ success: false, message: 'Failed to fetch session' });
  }
}

export async function handleGetStudentDashboard(req: AuthRequest, res: Response): Promise<void> {
  try {
    const studentId = req.user!.userId;
    const [totalTests, recentResults] = await Promise.all([
      prisma.result.count({ where: { studentId } }),
      prisma.result.findMany({
        where: { studentId },
        take: 5,
        orderBy: { submittedAt: 'desc' },
        include: { testSession: { select: { title: true, pinCode: true } } },
      }),
    ]);

    res.json({ success: true, data: { totalTests, recentResults } });
  } catch {
    res.status(500).json({ success: false, message: 'Failed to fetch dashboard' });
  }
}
