export const TODAY = '2027-01-11';
export const SERVICE_TARGETS: Record<string, number> = { POLICE_CERT: 10, APOSTILLE: 7, FINGERPRINT: 3 };
export const STAGES = ['RECEIVED', 'DOCS_CHECKED', 'SUBMITTED', 'ISSUED', 'DELIVERED'] as const;
export const STAGE_LABELS: Record<string, string> = {
  RECEIVED: 'Received', DOCS_CHECKED: 'Documents checked', SUBMITTED: 'Submitted', ISSUED: 'Issued', DELIVERED: 'Delivered', ON_HOLD: 'On hold'
};
const utc = (s: string | Date) => typeof s === 'string' ? new Date(`${s.slice(0, 10)}T00:00:00.000Z`) : new Date(Date.UTC(s.getUTCFullYear(), s.getUTCMonth(), s.getUTCDate()));
const iso = (d: Date) => d.toISOString().slice(0, 10);
export function addWorkingDays(start: string | Date, count: number): string {
  const d = utc(start); let added = 0;
  while (added < count) { d.setUTCDate(d.getUTCDate() + 1); const day = d.getUTCDay(); if (day !== 0 && day !== 6) added++; }
  return iso(d);
}
export function workingDaysUntil(from: string | Date, to: string | Date): number {
  const a = utc(from), b = utc(to); if (iso(a) === iso(b)) return 0;
  const direction = a < b ? 1 : -1; let count = 0;
  while (iso(a) !== iso(b)) { a.setUTCDate(a.getUTCDate() + direction); const day = a.getUTCDay(); if (day !== 0 && day !== 6) count += direction; }
  return count;
}
export function getDueDate(order: { receivedOn: string | Date; service: string }): string {
  const target = SERVICE_TARGETS[order.service]; if (!target) throw new Error(`Unknown service: ${order.service}`);
  return addWorkingDays(order.receivedOn, target);
}
export function getOrderStatus(order: { receivedOn: string | Date; service: string; stage: string }, today = TODAY) {
  const dueDate = getDueDate(order); const remaining = workingDaysUntil(today, dueDate);
  const late = order.stage !== 'DELIVERED' && remaining < 0;
  const atRisk = order.stage !== 'DELIVERED' && remaining >= 0 && remaining <= 2;
  return { dueDate, late, atRisk, remainingWorkingDays: remaining, status: late ? 'LATE' : atRisk ? 'AT_RISK' : order.stage === 'DELIVERED' ? 'DELIVERED' : 'ON_TRACK' };
}
export function nextStage(stage: string): string {
  if (stage === 'ON_HOLD') throw new Error('Resume the order before moving it forward.');
  const index = STAGES.indexOf(stage as typeof STAGES[number]);
  if (index < 0 || index === STAGES.length - 1) throw new Error('Delivered orders cannot move to another stage.');
  return STAGES[index + 1];
}
export function recommendOrders<T extends { reference: string; stage: string; receivedOn: string | Date; service: string; neededBy?: string | Date | null }>(orders: T[], today = TODAY) {
  return orders.filter(o => o.stage !== 'DELIVERED' && o.stage !== 'ON_HOLD').map(order => {
    const status = getOrderStatus(order, today);
    const neededDays = order.neededBy ? workingDaysUntil(today, order.neededBy) : 999;
    const progressBonus = ({ ISSUED: 12, SUBMITTED: 8, DOCS_CHECKED: 4 } as Record<string, number>)[order.stage] ?? 0;
    const score = status.late ? 1000 + Math.abs(status.remainingWorkingDays) * 100 : status.atRisk ? 500 - status.remainingWorkingDays * 50 : 100;
    const neededByBonus = neededDays >= 0 && neededDays <= 5 ? 30 - neededDays * 3 : 0;
    const priorityScore = score + neededByBonus + progressBonus;
    const dayLabel = (days: number) => `${days} working day${days === 1 ? '' : 's'}`;
    const priorityReason = status.late
      ? `${dayLabel(Math.abs(status.remainingWorkingDays))} overdue`
      : status.atRisk
        ? `Due ${status.remainingWorkingDays === 0 ? 'today' : `in ${dayLabel(status.remainingWorkingDays)}`}`
        : progressBonus ? 'Near completion; potential quick win' : 'Within target window';
    return { ...order, ...status, priorityScore, priorityReason };
  }).sort((a, b) => b.priorityScore - a.priorityScore || a.dueDate.localeCompare(b.dueDate) || a.reference.localeCompare(b.reference));
}
