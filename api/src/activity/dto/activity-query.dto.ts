import { IsOptional, Matches } from 'class-validator';

/** Rango de días BA para la lectura de actividad. Default: últimos 30 días. */
export class ActivityQueryDto {
  @IsOptional()
  @Matches(/^\d{4}-\d{2}-\d{2}$/, { message: 'from must be YYYY-MM-DD' })
  from?: string;

  @IsOptional()
  @Matches(/^\d{4}-\d{2}-\d{2}$/, { message: 'to must be YYYY-MM-DD' })
  to?: string;
}
