import {
  TemplateMiner,
  TemplateMinerConfig,
} from '@hyperdx/common-utils/dist/drain';

import { DRAIN_EXTRA_DELIMITERS } from '@/components/Patterns/drainDelimiters';

export function mineEventPatterns(logs: string[]) {
  const config = new TemplateMinerConfig();
  config.drainExtraDelimiters = DRAIN_EXTRA_DELIMITERS;
  // Masked dates wouldn't line up word for word with the log
  config.maskingInstructions = [];
  const miner = new TemplateMiner(config);
  const patterns = logs.map(log => miner.addLogMessage(log));
  const templates: Record<string, string> = {};
  for (const p of patterns) templates[p.clusterId] = p.templateMined;
  return { patterns, templates };
}
