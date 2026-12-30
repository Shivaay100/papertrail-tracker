import { describe, expect, it } from 'vitest';
import { addWorkingDays, getDueDate, getOrderStatus, nextStage, recommendOrders } from '../src/rules';

describe('working-day due dates', () => {
  it('counts the first working day after receipt as day one', () => expect(addWorkingDays('2026-12-24', 10)).toBe('2027-01-07'));
  it('skips weekends', () => expect(addWorkingDays('2027-01-08', 3)).toBe('2027-01-13'));
  it('uses the service target', () => expect(getDueDate({ receivedOn:'2026-12-31', service:'APOSTILLE' })).toBe('2027-01-11'));
});
describe('order health', () => {
  it('marks an undelivered past-due order late', () => expect(getOrderStatus({receivedOn:'2026-12-24',service:'POLICE_CERT',stage:'SUBMITTED'}).late).toBe(true));
  it('does not mark delivered orders late', () => expect(getOrderStatus({receivedOn:'2026-12-24',service:'POLICE_CERT',stage:'DELIVERED'}).late).toBe(false));
  it('marks due today and within two working days at risk', () => {
    expect(getOrderStatus({receivedOn:'2026-12-31',service:'APOSTILLE',stage:'SUBMITTED'}).atRisk).toBe(true);
    expect(getOrderStatus({receivedOn:'2027-01-07',service:'FINGERPRINT',stage:'RECEIVED'}).atRisk).toBe(true);
  });
  it('includes the two-working-day boundary but not the third day', () => {
    expect(getOrderStatus({receivedOn:'2027-01-08',service:'FINGERPRINT',stage:'RECEIVED'}).atRisk).toBe(true);
    expect(getOrderStatus({receivedOn:'2027-01-05',service:'APOSTILLE',stage:'RECEIVED'}).atRisk).toBe(false);
  });
});
describe('workflow and recommendations', () => {
  it('moves one stage at a time and rejects held or delivered orders', () => {
    expect(nextStage('RECEIVED')).toBe('DOCS_CHECKED');
    expect(() => nextStage('ON_HOLD')).toThrow();
    expect(() => nextStage('DELIVERED')).toThrow();
  });
  it('excludes delivered and on-hold orders from actionable recommendations', () => {
    const result = recommendOrders([
      {reference:'PT-A',stage:'ON_HOLD',receivedOn:'2026-12-23',service:'POLICE_CERT'},
      {reference:'PT-B',stage:'DELIVERED',receivedOn:'2026-12-23',service:'POLICE_CERT'},
      {reference:'PT-C',stage:'SUBMITTED',receivedOn:'2026-12-23',service:'POLICE_CERT'}
    ]); expect(result.map(x=>x.reference)).toEqual(['PT-C']);
  });
  it('keeps every eligible candidate available so the team can customize its 10 picks', () => {
    const candidates = Array.from({ length: 14 }, (_, index) => ({
      reference: `PT-${index}`, stage: 'RECEIVED', receivedOn: '2027-01-08', service: 'POLICE_CERT'
    }));
    expect(recommendOrders(candidates)).toHaveLength(14);
  });
});
