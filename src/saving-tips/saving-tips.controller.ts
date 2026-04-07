import {
  Controller,
  Get,
  Post,
  Param,
  UseGuards,
  Request,
} from '@nestjs/common';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { SavingTipsService } from './saving-tips.service';

@Controller('saving-tips')
@UseGuards(JwtAuthGuard)
export class SavingTipsController {
  constructor(private readonly savingTipsService: SavingTipsService) {}

  @Get()
  findAll(@Request() req) {
    return this.savingTipsService.findAll(req.user.id);
  }

  @Get('summary')
  getSummary(@Request() req) {
    return this.savingTipsService.getSummary(req.user.id);
  }

  @Post(':id/apply')
  markApplied(@Param('id') id: string, @Request() req) {
    return this.savingTipsService.markApplied(id, req.user.id);
  }

  @Post(':id/dismiss')
  dismiss(@Param('id') id: string, @Request() req) {
    return this.savingTipsService.dismiss(id, req.user.id);
  }
}
