import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import request from 'supertest';
import { eq } from 'drizzle-orm';
import { createExpressApp } from '../../server.ts';
import { db, initDatabase } from '../../src/db/index.ts';
import { organizations, users, sessions, auditLogs, academicYears, terms, classes, subjects, teachers, students, assessments, grades, studentRiskRules, studentRiskAlertCases, studentRiskAlertEvents, competencyFrameworks, competencyDomains, competencies, competencyMasteryLevels, competencyEvaluations, competencyEvidence, teacherAssignments } from '../../src/db/schema.ts';
import { createSession } from '../../src/server/auth.ts';

describe('Competency framework foundation (N03)', () => {
  let app: any;
  let tokenA: string;
  let assignedTeacherToken = '';
  let unassignedTeacherToken = '';
  const orgA = 'org_competency_n03_a';
  const orgB = 'org_competency_n03_b';
  const directionId = 'usr_competency_n03_dir';
  const csrf = 'csrf_competency_n03_test';

  beforeAll(async () => {
    await initDatabase();
    app = await createExpressApp();
    await db.insert(organizations).values([
      { id: orgA, name: 'Établissement compétences A', code: 'CMPA', status: 'ACTIVE' },
      { id: orgB, name: 'Établissement compétences B', code: 'CMPB', status: 'ACTIVE' },
    ]).onConflictDoNothing();
    await db.insert(users).values({
      id: directionId, organizationId: orgA, institutionalId: 'DIR-CMP-A',
      email: 'direction.competency.a@test.ht', passwordHash: 'test', role: 'DIRECTION',
      fullName: 'Direction compétences A', isActive: true,
    }).onConflictDoNothing();
    tokenA = await createSession({
      id: directionId, organizationId: orgA, institutionalId: 'DIR-CMP-A',
      email: 'direction.competency.a@test.ht', role: 'DIRECTION',
      fullName: 'Direction compétences A', phone: '', avatarUrl: '',
      isActive: true, createdAt: new Date().toISOString(),
    } as any);
  });

  afterAll(async () => {
    await db.delete(sessions).where(eq(sessions.userId, directionId));
    await db.delete(sessions).where(eq(sessions.userId, 'usr_competency_teacher_assigned'));
    await db.delete(sessions).where(eq(sessions.userId, 'usr_competency_teacher_unassigned'));
    await db.delete(teacherAssignments).where(eq(teacherAssignments.organizationId, orgA));
    await db.delete(studentRiskRules).where(eq(studentRiskRules.organizationId, orgA));
    await db.delete(studentRiskAlertEvents).where(eq(studentRiskAlertEvents.organizationId, orgA));
    await db.delete(studentRiskAlertCases).where(eq(studentRiskAlertCases.organizationId, orgA));
    await db.delete(grades).where(eq(grades.studentId, 'student_risk_enrolled'));
    await db.delete(grades).where(eq(grades.studentId, 'student_risk_suspended'));
    await db.delete(assessments).where(eq(assessments.organizationId, orgA));
    await db.delete(students).where(eq(students.organizationId, orgA));
    await db.delete(teachers).where(eq(teachers.organizationId, orgA));
    await db.delete(subjects).where(eq(subjects.organizationId, orgA));
    await db.delete(classes).where(eq(classes.organizationId, orgA));
    await db.delete(terms).where(eq(terms.academicYearId, 'academic_year_risk'));
    await db.delete(academicYears).where(eq(academicYears.id, 'academic_year_risk'));
    await db.delete(competencyFrameworks).where(eq(competencyFrameworks.id, 'cf_competency_other_tenant'));
    await db.delete(competencyEvidence).where(eq(competencyEvidence.organizationId, orgA));
    await db.delete(competencyEvaluations).where(eq(competencyEvaluations.organizationId, orgA));
    await db.delete(competencies).where(eq(competencies.organizationId, orgA));
    await db.delete(competencyMasteryLevels).where(eq(competencyMasteryLevels.organizationId, orgA));
    await db.delete(competencyDomains).where(eq(competencyDomains.organizationId, orgA));
    await db.delete(competencyFrameworks).where(eq(competencyFrameworks.organizationId, orgA));
    await db.delete(auditLogs).where(eq(auditLogs.organizationId, orgA));
    await db.delete(users).where(eq(users.organizationId, orgA));
    await db.delete(organizations).where(eq(organizations.id, orgA));
    await db.delete(organizations).where(eq(organizations.id, orgB));
  });

  const auth = () => {
    const applyAuth = (test: any) => test
      .set('Cookie', [`sh_session=${tokenA}`, `sh_csrf=${csrf}`])
      .set('x-csrf-token', csrf);
    return {
      get: (path: string) => applyAuth(request(app).get(path)),
      post: (path: string) => applyAuth(request(app).post(path)),
      patch: (path: string) => applyAuth(request(app).patch(path)),
      put: (path: string) => applyAuth(request(app).put(path)),
    };
  };

  it('excludes non-enrolled students from grade-decline early-warning signals', async () => {
    await db.insert(classes).values({ id: 'class_risk_n03', organizationId: orgA, name: 'Classe risque', level: 'Secondaire' });
    await db.insert(subjects).values({ id: 'subject_risk_n03', organizationId: orgA, name: 'Mathématiques', code: 'MATH-RISK' });
    await db.insert(teachers).values({ id: 'teacher_risk_n03', organizationId: orgA, matricule: 'T-RISK-N03' });
    await db.insert(academicYears).values({
      id: 'academic_year_risk', organizationId: orgA, name: '2026-2027',
      startDate: '2026-09-01', endDate: '2027-07-31', isCurrent: true,
    });
    await db.insert(terms).values({
      id: 'term_risk_n03', academicYearId: 'academic_year_risk', name: 'Trimestre 1',
      termNumber: 1, startDate: '2026-09-01', endDate: '2027-01-31',
    });
    await db.insert(students).values([
      { id: 'student_risk_enrolled', organizationId: orgA, matricule: 'S-RISK-1', firstName: 'Élève', lastName: 'Actif', gender: 'M', birthDate: '2010-01-01', classId: 'class_risk_n03', status: 'ENROLLED' },
      { id: 'student_risk_suspended', organizationId: orgA, matricule: 'S-RISK-2', firstName: 'Élève', lastName: 'Suspendu', gender: 'M', birthDate: '2010-01-02', classId: 'class_risk_n03', status: 'SUSPENDED' },
    ]);
    const now = new Date();
    const date = (offsetDays: number) => new Date(now.getTime() + offsetDays * 86400000).toISOString().slice(0, 10);
    await db.insert(assessments).values([
      { id: 'assessment_risk_previous', organizationId: orgA, classId: 'class_risk_n03', subjectId: 'subject_risk_n03', teacherId: 'teacher_risk_n03', termId: 'term_risk_n03', title: 'Évaluation précédente', maxScore: 100, weight: 1, date: date(-10), status: 'PUBLISHED' },
      { id: 'assessment_risk_current', organizationId: orgA, classId: 'class_risk_n03', subjectId: 'subject_risk_n03', teacherId: 'teacher_risk_n03', termId: 'term_risk_n03', title: 'Évaluation récente', maxScore: 100, weight: 1, date: date(0), status: 'PUBLISHED' },
    ]);
    await db.insert(grades).values([
      { id: 'grade_risk_enrolled_previous', assessmentId: 'assessment_risk_previous', studentId: 'student_risk_enrolled', score: 90 },
      { id: 'grade_risk_enrolled_current', assessmentId: 'assessment_risk_current', studentId: 'student_risk_enrolled', score: 40 },
      { id: 'grade_risk_suspended_previous', assessmentId: 'assessment_risk_previous', studentId: 'student_risk_suspended', score: 90 },
      { id: 'grade_risk_suspended_current', assessmentId: 'assessment_risk_current', studentId: 'student_risk_suspended', score: 40 },
    ]);
    await db.insert(studentRiskRules).values({
      id: 'risk_rule_grade_n03', organizationId: orgA, indicator: 'GRADE_DECLINE',
      threshold: 20, windowDays: 7, enabled: true, createdByUserId: directionId, updatedByUserId: directionId,
    });

    const response = await auth().get('/api/students/at-risk');
    expect(response.status).toBe(200);
    expect(response.body.students.map((student: any) => student.id)).toContain('student_risk_enrolled');
    expect(response.body.students.map((student: any) => student.id)).not.toContain('student_risk_suspended');
    expect(response.headers['cache-control']).toContain('no-store');

    const firstEvaluation = await auth().post('/api/students/at-risk/evaluate').send({});
    expect(firstEvaluation.status).toBe(200);
    expect(firstEvaluation.body.created).toBe(1);
    const secondEvaluation = await auth().post('/api/students/at-risk/evaluate').send({});
    expect(secondEvaluation.status).toBe(200);
    expect(secondEvaluation.body.created).toBe(0);
    expect(secondEvaluation.body.refreshed).toBe(1);
    const persistedCases = await auth().get('/api/students/at-risk/cases');
    expect(persistedCases.status).toBe(200);
    expect(persistedCases.body).toHaveLength(1);
    expect(persistedCases.body[0].occurrenceCount).toBe(2);


    const configuredRules = await auth().get('/api/students/risk-rules');
    expect(configuredRules.status).toBe(200);
    expect(configuredRules.body).toHaveLength(1);

    const updatedRule = await auth().put('/api/students/risk-rules/GRADE_DECLINE').send({
      threshold: 25, windowDays: 10, enabled: true,
    });
    expect(updatedRule.status).toBe(200);
    expect(Number(updatedRule.body.threshold)).toBe(25);
    expect(updatedRule.body.windowDays).toBe(10);

    const [ruleAudit] = await db.select().from(auditLogs)
      .where(eq(auditLogs.entityId, 'risk_rule_grade_n03'));
    expect(ruleAudit?.action).toBe('STUDENT_RISK_RULE_UPDATED');
    expect(ruleAudit?.organizationId).toBe(orgA);

    await auth().put('/api/students/risk-rules/GRADE_DECLINE').send({
      threshold: 1000, windowDays: 10, enabled: true,
    });
    const emptySignals = await auth().get('/api/students/at-risk');
    expect(emptySignals.status).toBe(200);
    expect(emptySignals.body.students).toEqual([]);
    expect(emptySignals.body.generatedAt).toBeTruthy();
    const zeroResultAudit = await db.select().from(auditLogs)
      .where(eq(auditLogs.action, 'STUDENT_EARLY_WARNING_VIEWED'));
    expect(zeroResultAudit.some(row => row.details?.includes('"studentsReturned":0'))).toBe(true);

    await auth().put('/api/students/risk-rules/GRADE_DECLINE').send({
      threshold: 20, windowDays: 7, enabled: false,
    });
    const unconfigured = await auth().get('/api/students/at-risk');
    expect(unconfigured.status).toBe(200);
    expect(unconfigured.body.configured).toBe(false);
    const noRulesAudit = await db.select().from(auditLogs)
      .where(eq(auditLogs.action, 'STUDENT_EARLY_WARNING_VIEWED'));
    expect(noRulesAudit.some(row => row.details?.includes('"configured":false'))).toBe(true);
  });

  it('manages persistent early-warning cases with tenant isolation and intervention history', async () => {
    const caseId = 'risk_case_n03_lifecycle';
    await db.insert(studentRiskAlertCases).values({
      id: caseId, organizationId: orgA, studentId: 'student_risk_enrolled',
      indicator: 'ABSENCES', observedValue: 32, threshold: 20, windowDays: 7,
      explanation: 'Baisse observée sur deux périodes publiées.',
      status: 'OPEN', firstDetectedAt: new Date(), lastDetectedAt: new Date(),
      occurrenceCount: 1,
    });
    const listed = await auth().get('/api/students/at-risk/cases');
    expect(listed.status).toBe(200);
    expect(listed.body.some((item: any) => item.id === caseId)).toBe(true);
    expect(listed.headers['cache-control']).toContain('no-store');

    const updated = await auth().patch(`/api/students/at-risk/cases/${caseId}`).send({
      status: 'IN_PROGRESS', assignedToUserId: directionId,
    });
    expect(updated.status).toBe(200);
    expect(updated.body.status).toBe('IN_PROGRESS');
    expect(updated.body.assignedToUserId).toBe(directionId);

    const note = await auth().post(`/api/students/at-risk/cases/${caseId}/events`).send({
      note: 'Entretien de suivi programmé avec la famille.',
    });
    expect(note.status).toBe(201);
    expect(note.body.eventType).toBe('NOTE_ADDED');

    const history = await auth().get(`/api/students/at-risk/cases/${caseId}/events`);
    expect(history.status).toBe(200);
    expect(history.body.map((event: any) => event.eventType)).toEqual(expect.arrayContaining([
      'STATUS_CHANGED', 'ASSIGNED', 'NOTE_ADDED',
    ]));

    const foreign = await auth().get('/api/students/at-risk/cases/case_from_other_tenant/events');
    expect(foreign.status).toBe(404);
    const closed = await auth().patch(`/api/students/at-risk/cases/${caseId}`).send({ status: 'RESOLVED', resolutionNote: 'Situation suivie et objectifs atteints.' });
    expect(closed.status).toBe(200);
    const rejectedNote = await auth().post(`/api/students/at-risk/cases/${caseId}/events`).send({ note: 'Après clôture' });
    expect(rejectedNote.status).toBe(409);
  });

  it('creates a tenant-scoped framework and prevents cross-tenant reads', async () => {
    const created = await auth().post('/api/competency-frameworks').send({
      name: 'Compétences fondamentales', description: 'Référentiel de test',
    });
    expect(created.status).toBe(201);
    expect(created.body.organizationId).toBe(orgA);
    const [creationAudit] = await db.select().from(auditLogs).where(eq(auditLogs.entityId, created.body.id));
    expect(creationAudit?.action).toBe('COMPETENCY_FRAMEWORK_CREATED');
    expect(creationAudit?.organizationId).toBe(orgA);

    const activated = await auth().patch(`/api/competency-frameworks/${created.body.id}/status`).send({ status: 'ACTIVE' });
    expect(activated.status).toBe(200);
    const domain = await auth().post(`/api/competency-frameworks/${created.body.id}/domains`).send({ name: 'Communication', orderIndex: 1 });
    expect(domain.status).toBe(201);
    const level = await auth().post(`/api/competency-frameworks/${created.body.id}/mastery-levels`).send({ code: 'ACQ', name: 'Acquis', rank: 1 });
    expect(level.status).toBe(201);
    const competency = await auth().post(`/api/competency-domains/${domain.body.id}/competencies`).send({ code: 'COM-01', title: 'Exprimer une idée' });
    expect(competency.status).toBe(201);

    const auditActions = await db.select({ action: auditLogs.action }).from(auditLogs)
      .where(eq(auditLogs.organizationId, orgA));
    expect(auditActions.map(row => row.action)).toEqual(expect.arrayContaining([
      'COMPETENCY_FRAMEWORK_CREATED',
      'COMPETENCY_FRAMEWORK_STATUS_UPDATED',
      'COMPETENCY_DOMAIN_CREATED',
      'COMPETENCY_MASTERY_LEVEL_CREATED',
      'COMPETENCY_CREATED',
    ]));

    const list = await auth().get('/api/competency-frameworks');
    expect(list.status).toBe(200);
    expect(list.body.some((item: any) => item.id === created.body.id)).toBe(true);

    await db.insert(competencyFrameworks).values({
      id: 'cf_competency_other_tenant', organizationId: orgB, name: 'Privé B',
      description: '', status: 'DRAFT', createdByUserId: directionId,
    });
    const inaccessible = await auth().get('/api/competency-frameworks/cf_competency_other_tenant');
    expect(inaccessible.status).toBe(404);
  });

  it('enforces teacher assignment and active-framework permissions for competency access, evaluation and evidence', async () => {
    const assignedUserId = 'usr_competency_teacher_assigned';
    const unassignedUserId = 'usr_competency_teacher_unassigned';
    await db.insert(users).values([
      { id: assignedUserId, organizationId: orgA, institutionalId: 'T-CMP-ASSIGNED', email: 'teacher.assigned.competency@test.ht', passwordHash: 'test', role: 'PROFESSEUR', fullName: 'Professeur affecté', isActive: true },
      { id: unassignedUserId, organizationId: orgA, institutionalId: 'T-CMP-UNASSIGNED', email: 'teacher.unassigned.competency@test.ht', passwordHash: 'test', role: 'PROFESSEUR', fullName: 'Professeur non affecté', isActive: true },
    ]).onConflictDoNothing();
    await db.insert(teachers).values([
      { id: 'teacher_competency_assigned', organizationId: orgA, userId: assignedUserId, matricule: 'T-CMP-ASSIGNED' },
      { id: 'teacher_competency_unassigned', organizationId: orgA, userId: unassignedUserId, matricule: 'T-CMP-UNASSIGNED' },
    ]).onConflictDoNothing();
    await db.insert(teacherAssignments).values({
      id: 'assignment_competency_assigned', organizationId: orgA,
      teacherId: 'teacher_competency_assigned', subjectId: 'subject_risk_n03', classId: 'class_risk_n03',
    }).onConflictDoNothing();

    assignedTeacherToken = await createSession({
      id: assignedUserId, organizationId: orgA, institutionalId: 'T-CMP-ASSIGNED',
      email: 'teacher.assigned.competency@test.ht', role: 'PROFESSEUR',
      fullName: 'Professeur affecté', phone: '', avatarUrl: '', isActive: true,
      createdAt: new Date().toISOString(),
    } as any);
    unassignedTeacherToken = await createSession({
      id: unassignedUserId, organizationId: orgA, institutionalId: 'T-CMP-UNASSIGNED',
      email: 'teacher.unassigned.competency@test.ht', role: 'PROFESSEUR',
      fullName: 'Professeur non affecté', phone: '', avatarUrl: '', isActive: true,
      createdAt: new Date().toISOString(),
    } as any);
    const teacherAuth = (token: string) => ({
      get: (path: string) => request(app).get(path).set('Cookie', [`sh_session=${token}`, `sh_csrf=${csrf}`]).set('x-csrf-token', csrf),
      post: (path: string) => request(app).post(path).set('Cookie', [`sh_session=${token}`, `sh_csrf=${csrf}`]).set('x-csrf-token', csrf),
    });

    const framework = await auth().post('/api/competency-frameworks').send({
      name: 'Référentiel professeur', subjectId: 'subject_risk_n03',
    });
    expect(framework.status).toBe(201);
    const frameworkId = framework.body.id;
    await auth().patch(`/api/competency-frameworks/${frameworkId}/status`).send({ status: 'ACTIVE' });
    const domain = await auth().post(`/api/competency-frameworks/${frameworkId}/domains`).send({ name: 'Expression' });
    const level = await auth().post(`/api/competency-frameworks/${frameworkId}/mastery-levels`).send({ code: 'ACQ', name: 'Acquis', rank: 1 });
    const competency = await auth().post(`/api/competency-domains/${domain.body.id}/competencies`).send({ code: 'EXPR-01', title: 'Exprimer une idée' });
    expect(domain.status).toBe(201);
    expect(level.status).toBe(201);
    expect(competency.status).toBe(201);

    const assignedList = await teacherAuth(assignedTeacherToken).get('/api/competency-frameworks');
    const unassignedList = await teacherAuth(unassignedTeacherToken).get('/api/competency-frameworks');
    expect(assignedList.body.some((row: any) => row.id === frameworkId)).toBe(true);
    expect(unassignedList.body.some((row: any) => row.id === frameworkId)).toBe(false);
    expect((await teacherAuth(assignedTeacherToken).get(`/api/competency-frameworks/${frameworkId}`)).status).toBe(200);
    expect((await teacherAuth(unassignedTeacherToken).get(`/api/competency-frameworks/${frameworkId}`)).status).toBe(403);

    const evaluationPayload = {
      frameworkId, competencyId: competency.body.id, studentId: 'student_risk_enrolled',
      termId: 'term_risk_n03', masteryLevelId: level.body.id,
    };
    const evaluation = await teacherAuth(assignedTeacherToken).post('/api/competency-evaluations').send(evaluationPayload);
    expect(evaluation.status).toBe(201);
    expect((await teacherAuth(unassignedTeacherToken).post('/api/competency-evaluations').send(evaluationPayload)).status).toBe(403);

    const evidencePayload = { title: 'Observation en classe', sourceType: 'OBSERVATION' };
    expect((await teacherAuth(unassignedTeacherToken).post(`/api/competency-evaluations/${evaluation.body.id}/evidence`).send(evidencePayload)).status).toBe(403);
    expect((await teacherAuth(assignedTeacherToken).post(`/api/competency-evaluations/${evaluation.body.id}/evidence`).send(evidencePayload)).status).toBe(201);

    const draft = await auth().post('/api/competency-frameworks').send({
      name: 'Référentiel brouillon', subjectId: 'subject_risk_n03',
    });
    expect(draft.status).toBe(201);
    expect((await teacherAuth(assignedTeacherToken).get(`/api/competency-frameworks/${draft.body.id}`)).status).toBe(403);
    expect((await teacherAuth(assignedTeacherToken).post('/api/competency-evaluations').send({
      ...evaluationPayload, frameworkId: draft.body.id,
    })).status).toBe(403);
  });

});
