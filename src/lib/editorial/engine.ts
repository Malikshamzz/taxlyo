/**
 * Editorial Workflow Engine
 * Orchestrates the lifecycle of authority intelligence assets.
 */

export type ContentStatus = 'ideation' | 'draft' | 'legal_review' | 'qa' | 'published' | 'needs_update';

export interface EditorialJob {
  id: string;
  targetEntityId: string;
  status: ContentStatus;
  priorityScore: number;
  assignedExpertId?: string;
}

export class EditorialEngine {
  calculateTopicalPriority(searchVolume: number, difficulty: number, gapCount: number): number {
    return (searchVolume / difficulty) * gapCount;
  }

  moveToNextStage(job: EditorialJob): ContentStatus {
    const stages: ContentStatus[] = ['ideation', 'draft', 'legal_review', 'qa', 'published'];
    const currentIndex = stages.indexOf(job.status);
    return stages[currentIndex + 1] || 'published';
  }
}

export const editorialEngine = new EditorialEngine();
