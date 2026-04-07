import { Controller, Get, Put, Body, UseGuards, Request } from '@nestjs/common';
import { AuthGuard } from '@nestjs/passport';
import { UsersService } from './users.service';

interface UpdateProfileDto {
  firstName?: string;
  lastName?: string;
  phone?: string;
}

interface UpdatePreferencesDto {
  darkMode?: boolean;
  budgetAlerts?: boolean;
  emailAlerts?: boolean;
  monthlyReports?: boolean;
}

@Controller('users')
@UseGuards(AuthGuard('jwt'))
export class UsersController {
  constructor(private readonly usersService: UsersService) {}

  @Get('me')
  async getProfile(@Request() req) {
    return this.usersService.findById(req.user.id);
  }

  @Put('profile')
  async updateProfile(@Request() req, @Body() data: UpdateProfileDto) {
    return this.usersService.update(req.user.id, {
      firstName: data.firstName,
      lastName: data.lastName,
      phone: data.phone,
    });
  }

  @Put('preferences')
  async updatePreferences(@Request() req, @Body() data: UpdatePreferencesDto) {
    return this.usersService.update(req.user.id, {
      darkMode: data.darkMode,
      budgetAlerts: data.budgetAlerts,
      emailAlerts: data.emailAlerts,
      monthlyReports: data.monthlyReports,
    });
  }
}
