import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

/** Source-level regression guards for review fixes on the Cycle branch. */
describe('cycle wiring', () => {
  it('the calendar clears an emptied day through the ungated clearCycleDay', () => {
    const source = readFileSync('src/components/cycle/cycle-calendar.tsx', 'utf-8');
    expect(source).toContain('clearCycleDay(');
  });

  it('the Cycle page passes whether the category is on to the calendar', () => {
    const source = readFileSync('src/app/(app)/cycle/page.tsx', 'utf-8');
    expect(source).toMatch(/enabled=\{/);
  });

  it('the migration refuses to drop cycle_logs if it holds rows', () => {
    const sql = readFileSync('supabase/migrations/20261231120000_cycle_days.sql', 'utf-8');
    const guard = sql.indexOf('raise exception');
    const drop = sql.indexOf('drop table if exists public.cycle_logs');
    expect(guard).toBeGreaterThan(-1);
    expect(guard).toBeLessThan(drop);
    expect(sql).toMatch(/exists \(select 1 from public\.cycle_logs\)/);
  });
});
