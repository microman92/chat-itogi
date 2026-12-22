import { AppError } from '../core/privacy';
import type {
  AnalysisFilters,
  AnalysisReport,
  ChatDescriptor,
  WorkerRequest,
  WorkerResponse,
} from '../types/telegram';

export interface LoadedSession {
  chats: ChatDescriptor[];
  defaultFilters: AnalysisFilters;
  report: AnalysisReport;
  sourceLabel: string;
  largeFileWarning: boolean;
}

interface PendingTask {
  onProgress?: (percent: number, stage: string, detail?: string) => void;
  resolve: (value: unknown) => void;
  reject: (err: Error) => void;
}

export class AnalyzerClient {
  private worker: Worker | null = null;
  private nextRequestId = 1;
  private pending = new Map<number, PendingTask>();

  private ensureWorker(): Worker {
    if (this.worker) {
      return this.worker;
    }

    const worker = new Worker(new URL('./analyzer.worker.ts', import.meta.url), {
      type: 'module',
    });

    worker.onmessage = (event: MessageEvent<WorkerResponse>) => {
      const msg = event.data;
      const task = this.pending.get(msg.requestId);
      if (!task) {
        return;
      }

      if (msg.type === 'progress') {
        task.onProgress?.(msg.percent, msg.stage, msg.detail);
        return;
      }

      this.pending.delete(msg.requestId);
      if (msg.type === 'error') {
        task.reject(new AppError(msg.code));
        return;
      }
      if (msg.type === 'loaded') {
        task.resolve({
          chats: msg.chats,
          defaultFilters: msg.defaultFilters,
          report: msg.report,
          sourceLabel: msg.sourceLabel,
          largeFileWarning: msg.largeFileWarning,
        } satisfies LoadedSession);
        return;
      }
      if (msg.type === 'report') {
        task.resolve(msg.report);
      }
    };

    worker.onerror = () => {
      for (const task of this.pending.values()) {
        task.reject(new AppError('WORKER_ERROR'));
      }
      this.pending.clear();
    };

    this.worker = worker;
    return worker;
  }

  private send<T>(
    buildPayload: (requestId: number) => WorkerRequest,
    onProgress?: (percent: number, stage: string, detail?: string) => void,
  ): Promise<T> {
    const worker = this.ensureWorker();
    const requestId = this.nextRequestId++;

    return new Promise<T>((resolve, reject) => {
      this.pending.set(requestId, {
        onProgress,
        resolve: resolve as (value: unknown) => void,
        reject,
      });
      worker.postMessage(buildPayload(requestId));
    });
  }

  public loadFile(
    file: File,
    onProgress: (percent: number, stage: string, detail?: string) => void,
  ): Promise<LoadedSession> {
    return this.send<LoadedSession>(
      (requestId) => ({ type: 'loadFile', requestId, file }),
      onProgress,
    );
  }

  public loadExport(
    rawExport: unknown,
    sourceLabel: string,
    onProgress: (percent: number, stage: string, detail?: string) => void,
    options?: {
      initialChatName?: string;
      initialStyle?: AnalysisFilters['nominationStyle'];
    },
  ): Promise<LoadedSession> {
    return this.send<LoadedSession>(
      (requestId) => ({
        type: 'loadExport',
        requestId,
        rawExport,
        sourceLabel,
        initialChatName: options?.initialChatName,
        initialStyle: options?.initialStyle,
      }),
      onProgress,
    );
  }

  public analyze(filters: AnalysisFilters): Promise<AnalysisReport> {
    return this.send<AnalysisReport>((requestId) => ({
      type: 'analyze',
      requestId,
      filters,
    }));
  }

  public reset(): void {
    for (const task of this.pending.values()) {
      task.reject(new DOMException('Отменено', 'AbortError'));
    }
    this.pending.clear();
    if (this.worker) {
      this.worker.postMessage({ type: 'reset' } satisfies WorkerRequest);
      this.worker.terminate();
      this.worker = null;
    }
  }
}
