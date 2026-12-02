import { Before, setDefaultTimeout } from '@cucumber/cucumber';
import { e2eConfig } from './config';

setDefaultTimeout(Math.max(e2eConfig.pollTimeoutMs + 60_000, 240_000));

Before({ tags: '@depende-apps' }, function () {
  if (!e2eConfig.appsReady) {
    return 'pending';
  }
});

Before({ tags: '@depende-ttl-curto' }, function () {
  if (!e2eConfig.appsReady || !e2eConfig.shortTtlReady) {
    return 'pending';
  }
  if (
    e2eConfig.accessTtlWaitSeconds <= 0 &&
    e2eConfig.idleTtlWaitSeconds <= 0 &&
    e2eConfig.absoluteTtlWaitSeconds <= 0
  ) {
    return 'pending';
  }
});

Before({ tags: '@depende-worker-paralelo' }, function () {
  if (!e2eConfig.appsReady || !e2eConfig.workerParallelReady) {
    return 'pending';
  }
});
