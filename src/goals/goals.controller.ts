import {
  Controller,
  Get,
  Post,
  Put,
  Patch,
  Delete,
  Body,
  Param,
  UseGuards,
  Request,
} from '@nestjs/common';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { GoalsService } from './goals.service';
import { CreateGoalDto, UpdateGoalDto, ContributeGoalDto } from './dto/goals.dto';

@Controller('goals')
@UseGuards(JwtAuthGuard)
export class GoalsController {
  constructor(private readonly goalsService: GoalsService) {}

  @Get()
  findAll(@Request() req) {
    return this.goalsService.findAll(req.user.id);
  }

  @Get(':id')
  findOne(@Param('id') id: string, @Request() req) {
    return this.goalsService.findOne(id, req.user.id);
  }

  @Post()
  create(@Body() data: CreateGoalDto, @Request() req) {
    return this.goalsService.create(req.user.id, data);
  }

  @Put(':id')
  update(@Param('id') id: string, @Body() data: UpdateGoalDto, @Request() req) {
    return this.goalsService.update(id, req.user.id, data);
  }

  @Patch(':id')
  partialUpdate(@Param('id') id: string, @Body() data: UpdateGoalDto, @Request() req) {
    return this.goalsService.update(id, req.user.id, data);
  }

  @Delete(':id')
  delete(@Param('id') id: string, @Request() req) {
    return this.goalsService.delete(id, req.user.id);
  }

  @Post(':id/contribute')
  contribute(@Param('id') id: string, @Body() data: ContributeGoalDto, @Request() req) {
    return this.goalsService.contribute(id, req.user.id, data);
  }

  @Post(':id/complete')
  markComplete(@Param('id') id: string, @Request() req) {
    return this.goalsService.markComplete(id, req.user.id);
  }
}
