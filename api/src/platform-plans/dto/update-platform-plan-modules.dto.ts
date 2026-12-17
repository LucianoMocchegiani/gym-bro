import {
  ArrayMaxSize,
  ArrayMinSize,
  ArrayUnique,
  IsArray,
  IsInt,
  IsOptional,
  IsString,
  Matches,
  Max,
  Min,
} from 'class-validator';

export class UpdatePlatformPlanModulesDto {
  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(32)
  @ArrayUnique()
  @IsString({ each: true })
  @Matches(/^[a-z][a-z0-9-]{0,39}$/, { each: true })
  modules!: string[];

  @IsOptional()
  @IsInt()
  @Min(0)
  @Max(2_147_483_647)
  aiQuotaTokenLimit?: number | null;
}
