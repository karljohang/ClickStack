import { useMemo } from 'react';
import stripAnsi from 'strip-ansi';
import { convertDateRangeToGranularityString } from '@hyperdx/common-utils/dist/core/utils';
import { BuilderChartConfigWithDateRange } from '@hyperdx/common-utils/dist/types';
import { useQuery } from '@tanstack/react-query';

import { timeBucketByGranularity, toStartOfInterval } from '@/ChartUtils';
import { useConfigWithAdditionalSelect } from '@/components/DBRowTable';
import { mineEventPatterns } from '@/components/Patterns/mineEventPatterns';
import { reconstructTemplate } from '@/components/Patterns/reconstructTemplate';
import { useQueriedChartConfig } from '@/hooks/useChartConfig';
import { getFirstTimestampValueExpression } from '@/source';

export const PATTERN_COLUMN_ALIAS = '__hdx_pattern_field';
export const TIMESTAMP_COLUMN_ALIAS = '__hdx_timestamp';
export const SERVICE_NAME_COLUMN_ALIAS = '__hdx_service_name';
// The source's level column: severity text for logs, status code for traces.
export const LEVEL_COLUMN_ALIAS = '__hdx_level';

type SampleLog = {
  [PATTERN_COLUMN_ALIAS]: string;
  [TIMESTAMP_COLUMN_ALIAS]: string;
  [key: string]: any;
};

export type Pattern = {
  id: string;
  pattern: string;
  /**
   * The cluster's Drain template, which `pattern` reconstructs for display.
   * Missing when the miner returned none for the cluster.
   */
  template?: string;
  count: number;
  samples: SampleLog[];
};

function usePatterns({
  config,
  samples,
  bodyValueExpression,
  levelExpression,
  serviceNameExpression,
  enabled = true,
}: {
  config: BuilderChartConfigWithDateRange;
  samples: number;
  bodyValueExpression: string;
  levelExpression?: string;
  serviceNameExpression?: string;
  enabled?: boolean;
}) {
  const configWithPrimaryAndPartitionKey = useConfigWithAdditionalSelect({
    ...config,
    // TODO: User-configurable pattern columns and non-pattern/group by columns
    select: [
      `${bodyValueExpression} as ${PATTERN_COLUMN_ALIAS}`,
      `${getFirstTimestampValueExpression(config.timestampValueExpression)} as ${TIMESTAMP_COLUMN_ALIAS}`,
      ...(levelExpression
        ? [`${levelExpression} as ${LEVEL_COLUMN_ALIAS}`]
        : []),
      ...(serviceNameExpression
        ? [`${serviceNameExpression} as ${SERVICE_NAME_COLUMN_ALIAS}`]
        : []),
    ].join(','),
    // TODO: Proper sampling
    orderBy: [{ ordering: 'DESC', valueExpression: 'rand()' }],
    limit: { limit: samples },
  });

  const {
    data: sampleRows,
    isLoading: isSampleLoading,
    error: sampleError,
  } = useQueriedChartConfig(
    configWithPrimaryAndPartitionKey ?? config, // `config` satisfying type, never used due to `enabled` check
    { enabled: configWithPrimaryAndPartitionKey != null && enabled },
  );

  const query = useQuery({
    queryKey: ['patterns', config, bodyValueExpression],
    queryFn: () => {
      if (configWithPrimaryAndPartitionKey == null) {
        throw new Error('Unexpected configWithPrimaryAndPartitionKey is null');
      }

      const logs =
        sampleRows?.data.map(row => {
          return stripAnsi(row[PATTERN_COLUMN_ALIAS] as string);
        }) ?? [];

      // patternId -> count, {bucket:count}, pattern
      const response = mineEventPatterns(logs);
      const rowsWithPatternId = [];
      const result = response.patterns;
      for (let i = 0; i < result.length; i++) {
        const r = result[i];
        const row = sampleRows?.data[i];
        rowsWithPatternId.push({
          ...row,
          __hdx_patternId: r.clusterId,
          __hdx_pattern: r.templateMined,
        });
      }

      return {
        ...sampleRows,
        data: rowsWithPatternId,
        additionalKeysLength:
          configWithPrimaryAndPartitionKey.additionalKeysLength,
        clusterTemplates: response.templates,
      };
    },
    refetchOnWindowFocus: false,
    enabled: sampleRows != null && enabled,
  });

  return {
    ...query,
    error: sampleError || query.error,
    isLoading: query.isLoading || isSampleLoading,
    patternQueryConfig: configWithPrimaryAndPartitionKey,
  };
}

export function useGroupedPatterns({
  config,
  samples,
  bodyValueExpression,
  levelExpression,
  serviceNameExpression,
  totalCount,
  enabled = true,
}: {
  config: BuilderChartConfigWithDateRange;
  samples: number;
  bodyValueExpression: string;
  levelExpression?: string;
  serviceNameExpression?: string;
  totalCount?: number;
  enabled?: boolean;
}) {
  const {
    data: results,
    isLoading,
    error,
    patternQueryConfig,
  } = usePatterns({
    config,
    samples,
    bodyValueExpression,
    levelExpression,
    serviceNameExpression,
    enabled,
  });

  const sampledRowCount = results?.data.length;
  const sampleMultiplier = useMemo(() => {
    return totalCount && sampledRowCount ? totalCount / sampledRowCount : 1;
  }, [totalCount, sampledRowCount]);

  const granularity = convertDateRangeToGranularityString(config.dateRange, 24);
  const timeRangeBuckets = timeBucketByGranularity(
    config.dateRange[0],
    config.dateRange[1],
    granularity,
  );

  // TODO: Group by pattern and other select attributes
  const groupedResults = useMemo(() => {
    const patternGroups = results?.data.reduce<Record<string, any[]>>(
      (acc, row) => {
        const key = `${row.__hdx_patternId}`;
        acc[key] = acc[key] || [];
        acc[key].push(row);
        return acc;
      },
      {} as Record<string, any[]>,
    );

    const fullPatternGroups: Record<string, any> = {};
    // bucket count by timestamp
    Object.entries(patternGroups ?? {}).forEach(([patternId, rows]) => {
      const initBucketCount: Record<string, number> = timeRangeBuckets.reduce(
        (acc, bucket) => {
          acc[bucket.getTime()] = 0;
          return acc;
        },
        {} as Record<string, number>,
      );

      const bucketCounts = rows.reduce<Record<string, number>>((acc, row) => {
        const ts = row[TIMESTAMP_COLUMN_ALIAS];
        const bucket = toStartOfInterval(new Date(ts), granularity).getTime();
        acc[bucket] = (acc[bucket] || 0) + 1;
        return acc;
      }, initBucketCount);

      // return at least 1
      const count = Math.max(Math.round(rows.length * sampleMultiplier), 1);
      const lastRow = rows.at(-1);
      const reconstructedPattern = lastRow
        ? reconstructTemplate(
            stripAnsi((lastRow[PATTERN_COLUMN_ALIAS] ?? '') as string),
            (lastRow.__hdx_pattern ?? '') as string,
          )
        : undefined;

      fullPatternGroups[patternId] = {
        id: patternId,
        pattern: reconstructedPattern, // last pattern is usually the most up to date templated pattern
        template:
          results?.clusterTemplates?.[patternId] ?? lastRow?.__hdx_pattern,
        count,
        countStr: `~${count}`,
        level: lastRow?.[LEVEL_COLUMN_ALIAS], // last level is usually representative of the entire pattern set
        samples: rows,
        __hdx_pattern_trend: {
          data: Object.entries(bucketCounts).map(([bucket, count]) => ({
            bucket: Number.parseInt(bucket) / 1000, // recharts expects unix timestamp
            count: Math.round(count * sampleMultiplier),
          })),
          granularity,
          dateRange: config.dateRange,
        },
      };
    });

    return fullPatternGroups;
  }, [
    results,
    granularity,
    sampleMultiplier,
    timeRangeBuckets,
    config.dateRange,
  ]);

  return {
    data: groupedResults,
    isLoading,
    error,
    clusterTemplates: results?.clusterTemplates,
    sampledRowCount,
    patternQueryConfig,
  };
}
