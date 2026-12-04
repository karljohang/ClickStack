import { mineEventPatterns } from '@/components/Patterns/mineEventPatterns';
import { reconstructTemplate } from '@/components/Patterns/reconstructTemplate';

describe('mineEventPatterns', () => {
  it('leaves dates unmasked so the displayed pattern lines up with the log', () => {
    const logs = [
      '2026-11-19T10:00:01Z INFO user 42 logged in from 10.0.0.1',
      '2026-11-18T11:22:33Z INFO user 7 logged in from 10.0.0.2',
    ];
    const { patterns } = mineEventPatterns(logs);
    expect(reconstructTemplate(logs[1], patterns[1].templateMined)).toBe(
      '2026-11-<*>:<*>:<*> INFO user <*> logged in from 10.0.0.<*>',
    );
  });
});
