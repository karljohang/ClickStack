import {
  ASCII_PUNCTUATION,
  type PatternRegexOptions,
} from '@hyperdx/common-utils/dist/drain';

// Python's string.punctuation, the extra delimiters of the app's miner.
// Anything that splits bodies or templates the way the miner did (the denoise
// matcher, pattern filters) must use the same list.
export const DRAIN_EXTRA_DELIMITERS = ASCII_PUNCTUATION.split('');

export const PATTERN_REGEX_OPTIONS: PatternRegexOptions = {
  extraDelimiters: DRAIN_EXTRA_DELIMITERS,
};

// For reading back filters saved under drain3, which split on str.split()
export const LEGACY_PATTERN_REGEX_OPTIONS: PatternRegexOptions = {
  extraDelimiters: DRAIN_EXTRA_DELIMITERS,
  whitespace: 'python',
};
