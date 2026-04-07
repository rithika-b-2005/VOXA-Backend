import { Controller, Get, Post, Body, Patch, Param, Delete, UseGuards, Request } from '@nestjs/common';
import { AuthGuard } from '@nestjs/passport';
import { ClaimsService } from './claims.service';

@Controller('claims')
@UseGuards(AuthGuard('jwt'))
export class ClaimsController {
  constructor(private readonly claimsService: ClaimsService) {}

  @Post()
  create(@Request() req, @Body() data: { title: string; description?: string; totalAmount: number }) {
    return this.claimsService.create(req.user.id, data);
  }

  @Get()
  findAll(@Request() req) {
    return this.claimsService.findAll(req.user.id);
  }

  @Get(':id')
  findOne(@Param('id') id: string, @Request() req) {
    return this.claimsService.findOne(id, req.user.id);
  }

  @Patch(':id')
  update(@Param('id') id: string, @Request() req, @Body() data: any) {
    return this.claimsService.update(id, req.user.id, data);
  }

  @Post(':id/submit')
  submit(@Param('id') id: string, @Request() req) {
    return this.claimsService.submit(id, req.user.id);
  }

  @Delete(':id')
  remove(@Param('id') id: string, @Request() req) {
    return this.claimsService.remove(id, req.user.id);
  }
}
