import { IsIn, IsOptional } from 'class-validator';
import { ReportsSummaryQueryDto } from './reports-summary-query.dto';
import {
  REPORT_SERIES_GRANULARITIES,
  type ReportSeriesGranularity,
} from '../reports-series';

/**
 * Query de la serie en baldes. Mismo `from`/`to`/`memberId` que `summary`,
 * más `granularity` (default `month`).
 */
export class ReportsSeriesQueryDto extends ReportsSummaryQueryDto {
  @IsOptional()
  @IsIn(REPORT_SERIES_GRANULARITIES, {
    message: `granularity must be ${REPORT_SERIES_GRANULARITIES.join('|')}`,
  })
  granularity?: ReportSeriesGranularity;
}
