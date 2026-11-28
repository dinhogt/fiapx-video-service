import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';

export class CreateVideoBodyDto {
  @ApiProperty({ example: 'demo.mp4', maxLength: 255 })
  fileName!: string;

  @ApiProperty({ example: 1_048_576, minimum: 1, maximum: 524_288_000 })
  sizeBytes!: number;

  @ApiProperty({ example: 'video/mp4' })
  contentType!: string;

  @ApiPropertyOptional({ example: 1, minimum: 0.1, maximum: 5 })
  fps?: number;
}

export class PresignedUploadDto {
  @ApiProperty()
  url!: string;

  @ApiProperty({ enum: ['POST'] })
  method!: 'POST';

  @ApiProperty({ type: 'object', additionalProperties: { type: 'string' } })
  fields!: Record<string, string>;

  @ApiProperty({ format: 'date-time' })
  expiresAt!: string;
}

export class CreatedVideoDto {
  @ApiProperty({ format: 'uuid' })
  videoId!: string;

  @ApiProperty({ enum: ['PENDING_UPLOAD'] })
  status!: 'PENDING_UPLOAD';

  @ApiProperty({ type: PresignedUploadDto })
  upload!: PresignedUploadDto;
}

export class ConfirmVideoDto {
  @ApiProperty({ format: 'uuid' })
  videoId!: string;

  @ApiProperty({
    enum: ['QUEUED', 'PROCESSING', 'COMPLETED', 'FAILED', 'EXPIRED', 'PENDING_UPLOAD'],
  })
  status!: string;
}

export class VideoViewDto {
  @ApiProperty({ format: 'uuid' })
  videoId!: string;

  @ApiProperty()
  fileName!: string;

  @ApiProperty()
  status!: string;

  @ApiProperty()
  fps!: number;

  @ApiProperty()
  sizeBytes!: number;

  @ApiPropertyOptional()
  frameCount?: number | null;

  @ApiPropertyOptional()
  zipSizeBytes?: string | null;

  @ApiPropertyOptional()
  failureCode?: string | null;

  @ApiPropertyOptional()
  failureMessage?: string | null;

  @ApiProperty({ format: 'date-time' })
  createdAt!: string;

  @ApiProperty({ format: 'date-time' })
  updatedAt!: string;

  @ApiPropertyOptional({ format: 'date-time' })
  completedAt?: string | null;

  @ApiPropertyOptional({ format: 'date-time' })
  outputExpiresAt?: string | null;
}

export class VideoListDto {
  @ApiProperty({ type: [VideoViewDto] })
  items!: VideoViewDto[];

  @ApiPropertyOptional({ nullable: true })
  nextCursor!: string | null;
}

export class DownloadVideoDto {
  @ApiProperty()
  url!: string;

  @ApiProperty({ format: 'date-time' })
  expiresAt!: string;
}

export class ProblemDetailsDto {
  @ApiProperty({ example: 'about:blank' })
  type!: string;

  @ApiProperty()
  title!: string;

  @ApiProperty()
  status!: number;

  @ApiProperty()
  detail!: string;

  @ApiPropertyOptional()
  instance?: string;

  @ApiPropertyOptional({ format: 'uuid' })
  correlationId?: string;
}
