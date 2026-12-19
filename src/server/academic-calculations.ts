export interface WeightedAssessment {
  id: string;
  maxScore: number;
  weight: number;
}

export interface StudentAssessmentGrade {
  assessmentId: string;
  score: number;
}

/**
 * Calculates a student's term average on a 0–100 scale.
 * Scores are normalized by each assessment's maximum score before weighting.
 */
export function calculateWeightedAverage(
  assessments: WeightedAssessment[],
  studentGrades: StudentAssessmentGrade[],
): number {
  if (assessments.length === 0) {
    throw new Error('At least one assessment is required.');
  }

  const gradesByAssessment = new Map(studentGrades.map((grade) => [grade.assessmentId, grade.score]));
  let weightedTotal = 0;
  let totalWeight = 0;

  for (const assessment of assessments) {
    if (!Number.isFinite(assessment.maxScore) || assessment.maxScore <= 0) {
      throw new Error('Assessment maximum score must be positive.');
    }
    if (!Number.isFinite(assessment.weight) || assessment.weight <= 0) {
      throw new Error('Assessment weight must be positive.');
    }

    const score = gradesByAssessment.get(assessment.id);
    if (score === undefined) {
      throw new Error(`Missing grade for assessment ${assessment.id}.`);
    }
    if (!Number.isFinite(score) || score < 0 || score > assessment.maxScore) {
      throw new Error(`Invalid score for assessment ${assessment.id}.`);
    }

    weightedTotal += (score / assessment.maxScore) * 100 * assessment.weight;
    totalWeight += assessment.weight;
  }

  if (totalWeight <= 0) {
    throw new Error('Total assessment weight must be positive.');
  }

  return Math.round((weightedTotal / totalWeight) * 100) / 100;
}
