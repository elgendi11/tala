import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import { IsBoolean, IsInt, IsNotEmpty, IsOptional, IsString, IsUUID, Max, MaxLength, Min } from 'class-validator';

export class ListChatMessagesQueryDto {
  @ApiPropertyOptional({ description: 'Omit for Team group chat; pass user UUID for private 1-to-1 chat' })
  @IsOptional()
  @IsUUID()
  peerId?: string;

  @ApiPropertyOptional({ default: 60 })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(150)
  limit?: number = 60;
}

export class SendChatMessageDto {
  @ApiProperty()
  @IsString()
  @IsNotEmpty()
  @MaxLength(2000)
  body!: string;

  @ApiPropertyOptional({ description: 'Omit for Team group chat; pass user UUID for private 1-to-1 message' })
  @IsOptional()
  @IsUUID()
  recipientId?: string;
}

export class MarkChatReadDto {
  @ApiProperty()
  @IsUUID()
  peerId!: string;
}

export class ChatTypingDto {
  @ApiPropertyOptional()
  @IsOptional()
  @IsUUID()
  recipientId?: string;

  @ApiProperty()
  @IsBoolean()
  isTyping!: boolean;
}
