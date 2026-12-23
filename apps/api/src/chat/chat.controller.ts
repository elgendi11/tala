import { Body, Controller, Get, Header, MessageEvent, Post, Query, Sse } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { SkipThrottle } from '@nestjs/throttler';
import { Observable } from 'rxjs';
import { AuthenticatedUser, CurrentUser } from '../auth/decorators/current-user.decorator';
import { ChatService } from './chat.service';
import { ChatTypingDto, ListChatMessagesQueryDto, MarkChatReadDto, SendChatMessageDto } from './dto/chat.dto';

@ApiTags('Team Chat')
@ApiBearerAuth()
@Controller('v1/chat')
export class ChatController {
  constructor(private readonly chatService: ChatService) {}

  @Get('contacts')
  @ApiOperation({ summary: 'List active store team members and unread DM counts' })
  listContacts(@CurrentUser() actor: AuthenticatedUser) {
    return this.chatService.listContacts(actor);
  }

  @Get('messages')
  @ApiOperation({ summary: 'List Team group chat or private 1-to-1 messages' })
  listMessages(
    @CurrentUser() actor: AuthenticatedUser,
    @Query() query: ListChatMessagesQueryDto
  ) {
    return this.chatService.listMessages(actor, query);
  }

  @Post('messages')
  @ApiOperation({ summary: 'Send a Team or Private chat message' })
  sendMessage(@CurrentUser() actor: AuthenticatedUser, @Body() dto: SendChatMessageDto) {
    return this.chatService.sendMessage(actor, dto);
  }

  @Post('messages/read')
  @ApiOperation({ summary: 'Mark private messages from a colleague as read' })
  markRead(@CurrentUser() actor: AuthenticatedUser, @Body() dto: MarkChatReadDto) {
    return this.chatService.markRead(actor, dto.peerId);
  }

  @Post('typing')
  @SkipThrottle()
  @ApiOperation({ summary: 'Broadcast real-time typing indicator' })
  sendTyping(@CurrentUser() actor: AuthenticatedUser, @Body() dto: ChatTypingDto) {
    return this.chatService.sendTyping(actor, dto);
  }

  @Sse('stream')
  @SkipThrottle()
  @Header('Cache-Control', 'no-cache, no-transform')
  @Header('X-Accel-Buffering', 'no')
  @ApiOperation({ summary: 'Real-time SSE stream for Team and Private chat messages' })
  stream(@CurrentUser() actor: AuthenticatedUser): Observable<MessageEvent> {
    return this.chatService.getChatSseStream(actor);
  }
}
