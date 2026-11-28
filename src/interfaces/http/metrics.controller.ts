import { Controller, Get, Header } from '@nestjs/common';
import { ApiOkResponse, ApiOperation, ApiTags } from '@nestjs/swagger';
import { Public } from '../../shared/jwt-auth';
import { OutboxMetricsService } from '../../infrastructure/metrics/outbox-metrics.service';
import { metricsRegistry } from '../../infrastructure/metrics/registry';

@ApiTags('metrics')
@Controller()
export class MetricsController {
  constructor(private readonly outboxMetrics: OutboxMetricsService) {}

  @Public()
  @Get('metrics')
  @ApiOperation({ summary: 'Prometheus metrics' })
  @ApiOkResponse({ description: 'Text exposition format' })
  @Header('Content-Type', metricsRegistry.contentType)
  async metrics(): Promise<string> {
    await this.outboxMetrics.refresh();
    return metricsRegistry.metrics();
  }
}
