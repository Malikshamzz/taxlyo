export type InformationReturnRecipient = 'primary' | 'spouse';
export type InformationReturnReportingStatus = 'original' | 'corrected_replacement' | 'duplicate_disputed';

export interface CorrectableInformationReturnInput {
  readonly id: string;
  readonly recipient: InformationReturnRecipient;
  readonly reportingStatus: InformationReturnReportingStatus;
  readonly correctsFormId?: string;
}

/**
 * Selects the latest unambiguous version of a set of same-type information
 * returns. A replacement can supersede an earlier replacement, but every
 * link must resolve inside this business and form type. Invalid correction
 * graphs fail closed for the affected form type instead of silently adding
 * or suppressing an amount.
 */
export function resolve1099Forms<T extends CorrectableInformationReturnInput>(
  forms: readonly T[],
  formLabel: 'Form 1099-NEC' | 'Form 1099-K' | 'Form 1099-MISC',
  blockers: string[],
  warnings: string[],
): readonly T[] {
  const byId = new Map<string, T>();
  let isUnambiguous = true;

  for (const form of forms) {
    if (typeof form.id !== 'string' || form.id.trim().length === 0) {
      blockers.push(`${formLabel} record has no stable form ID; its correction relationship cannot be reconciled.`);
      isUnambiguous = false;
      continue;
    }
    if (byId.has(form.id)) {
      blockers.push(`${formLabel} ${form.id} appears more than once in the supplied business facts.`);
      isUnambiguous = false;
      continue;
    }
    byId.set(form.id, form);

    if (form.recipient !== 'primary' && form.recipient !== 'spouse') {
      blockers.push(`${formLabel} ${form.id} has an invalid return recipient; its correction relationship cannot be reconciled.`);
      isUnambiguous = false;
    }
    if (form.reportingStatus === 'duplicate_disputed') {
      warnings.push(`${formLabel} ${form.id} is marked as duplicate/disputed and excluded from gross receipts.`);
    } else if (form.reportingStatus !== 'original' && form.reportingStatus !== 'corrected_replacement') {
      blockers.push(`${formLabel} ${form.id} has an unknown reporting status; the affected form set cannot be reconciled.`);
      isUnambiguous = false;
    }

    if (form.reportingStatus !== 'corrected_replacement' && form.correctsFormId !== undefined) {
      blockers.push(`${formLabel} ${form.id} is not a corrected replacement but names a form it corrects.`);
      isUnambiguous = false;
    }
  }

  const replacedTargets = new Set<string>();
  const replacementCounts = new Map<string, number>();
  const replacementTargetById = new Map<string, string>();

  for (const form of forms) {
    if (form.reportingStatus !== 'corrected_replacement') continue;

    const targetId = form.correctsFormId;
    if (typeof targetId !== 'string' || targetId.trim().length === 0) {
      blockers.push(`${formLabel} ${form.id} is a corrected replacement but is missing correctsFormId.`);
      isUnambiguous = false;
      continue;
    }
    if (targetId === form.id) {
      blockers.push(`${formLabel} ${form.id} cannot correct itself.`);
      isUnambiguous = false;
      continue;
    }

    const target = byId.get(targetId);
    if (!target) {
      blockers.push(`${formLabel} ${form.id} corrects ${targetId}, which is absent from this business and form-type record set.`);
      isUnambiguous = false;
      continue;
    }
    if (target.reportingStatus === 'duplicate_disputed') {
      blockers.push(`${formLabel} ${form.id} cannot replace ${targetId} while the target is marked duplicate/disputed.`);
      isUnambiguous = false;
      continue;
    }
    if (target.recipient !== form.recipient) {
      blockers.push(`${formLabel} ${form.id} and corrected form ${targetId} have different return recipients.`);
      isUnambiguous = false;
      continue;
    }

    replacementTargetById.set(form.id, targetId);
    replacedTargets.add(targetId);
    replacementCounts.set(targetId, (replacementCounts.get(targetId) ?? 0) + 1);
  }

  for (const [targetId, count] of replacementCounts) {
    if (count > 1) {
      blockers.push(`${formLabel} ${targetId} has multiple corrected replacements with no single unambiguous current version.`);
      isUnambiguous = false;
    }
  }

  const visiting = new Set<string>();
  const visited = new Set<string>();
  const hasCorrectionCycle = (formId: string): boolean => {
    if (visiting.has(formId)) return true;
    if (visited.has(formId)) return false;
    visiting.add(formId);
    const targetId = replacementTargetById.get(formId);
    const hasCycle = targetId !== undefined && hasCorrectionCycle(targetId);
    visiting.delete(formId);
    visited.add(formId);
    return hasCycle;
  };

  for (const formId of replacementTargetById.keys()) {
    if (hasCorrectionCycle(formId)) {
      blockers.push(`${formLabel} correction records contain a cycle; the affected form set cannot be reconciled.`);
      isUnambiguous = false;
      break;
    }
  }

  if (!isUnambiguous) return [];
  return forms.filter((form) =>
    form.reportingStatus !== 'duplicate_disputed' && !replacedTargets.has(form.id),
  );
}
