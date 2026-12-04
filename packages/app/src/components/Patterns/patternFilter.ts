import { escapeSqlString } from '@hyperdx/common-utils/dist/core/utils';
import {
  buildCompactPatternPredicate,
  parsePatternPredicate,
} from '@hyperdx/common-utils/dist/drain';
import type { ConditionFilter, Filter } from '@hyperdx/common-utils/dist/types';

import {
  LEGACY_PATTERN_REGEX_OPTIONS,
  PATTERN_REGEX_OPTIONS,
} from '@/components/Patterns/drainDelimiters';

export type PatternFilterAction = 'include' | 'exclude';

export type PatternFilter = {
  condition: string;
  valueExpression: string;
  template: string;
  action: PatternFilterAction;
};

const NOT = 'NOT ';

// The miner strips ANSI escape codes before mining (usePatterns), so the
// filter strips the ones logs carry first: CSI sequences such as colors.
const ANSI_CSI = '\\x{1B}\\[[0-?]*[ -/]*[@-~]';
const STRIP_ANSI_START = 'replaceRegexpAll(';
const STRIP_ANSI_END = `, '${escapeSqlString(ANSI_CSI)}', '')`;

/**
 * A search filter that keeps (include) or drops (exclude) every event whose
 * value fits the template, or null when the template is too long to filter on.
 */
export function buildPatternFilter(
  valueExpression: string,
  template: string,
  action: PatternFilterAction,
): ConditionFilter | null {
  // The compact form: filters live in the URL, and people stack many.
  const predicate = buildCompactPatternPredicate(
    `${STRIP_ANSI_START}${valueExpression}${STRIP_ANSI_END}`,
    template,
    PATTERN_REGEX_OPTIONS,
  );
  if (predicate == null) return null;
  return {
    type: 'sql',
    condition: action === 'exclude' ? `${NOT}${predicate}` : predicate,
  };
}

/** The pattern behind a filter built by buildPatternFilter, else null. */
export function parsePatternFilter(filter: Filter): PatternFilter | null {
  if (filter.type !== 'sql') return null;
  const excluded = filter.condition.startsWith(NOT);
  const predicate = excluded
    ? filter.condition.slice(NOT.length)
    : filter.condition;
  // Also read back filters saved under drain3
  const parsed =
    parsePatternPredicate(predicate, PATTERN_REGEX_OPTIONS) ??
    parsePatternPredicate(predicate, LEGACY_PATTERN_REGEX_OPTIONS);
  if (parsed == null) return null;
  const { valueExpression, template } = parsed;
  if (
    !valueExpression.startsWith(STRIP_ANSI_START) ||
    !valueExpression.endsWith(STRIP_ANSI_END)
  ) {
    return null;
  }
  return {
    condition: filter.condition,
    valueExpression: valueExpression.slice(
      STRIP_ANSI_START.length,
      -STRIP_ANSI_END.length,
    ),
    template,
    action: excluded ? 'exclude' : 'include',
  };
}

export function isPatternFilter(filter: Filter): boolean {
  return parsePatternFilter(filter) != null;
}

/**
 * `filters` with `added` appended. Any filter on the same pattern goes, so
 * flipping include and exclude doesn't leave both. An include also replaces
 * the other includes: filters are ANDed, so two would match nothing.
 * Excludes stack.
 */
export function withPatternFilter(
  filters: Filter[],
  added: ConditionFilter,
): Filter[] {
  const pattern = parsePatternFilter(added);
  if (pattern == null) return [...filters, added];
  return [
    ...filters.filter(filter => {
      const existing = parsePatternFilter(filter);
      if (existing == null) return true;
      const samePattern =
        existing.template === pattern.template &&
        existing.valueExpression === pattern.valueExpression;
      const otherInclude =
        pattern.action === 'include' && existing.action === 'include';
      return !samePattern && !otherInclude;
    }),
    added,
  ];
}
