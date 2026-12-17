import { IsString, Matches } from 'class-validator';

const ISO_TIMESTAMP =
  /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d+)?(?:Z|[+-]\d{2}:\d{2})$/i;

export class AgentUsageQueryDto {
  @IsString()
  @Matches(ISO_TIMESTAMP)
  from!: string;

  @IsString()
  @Matches(ISO_TIMESTAMP)
  to!: string;
}
