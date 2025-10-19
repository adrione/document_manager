import { promises as fs } from 'fs';
import { join, dirname } from 'path';
import { createWriteStream, WriteStream } from 'fs';

// Types and Interfaces
export interface LogEntry {
  timestamp: string;
  level: 'info' | 'warn' | 'error';
  event: 'document_start' | 'document_completed' | 'search_query' | 'system_event' | 'batch_operation' | 'error';
  documentId?: string;
  message: string;
  data?: Record<string, unknown>;
  duration?: number;
  error?: {
    message: string;
    stack?: string;
    code?: string;
    context?: Record<string, unknown>;
  };
}

export interface Metrics {
  documents_processed: number;
  chunks_created: number;
  chunks_indexed: number;
  search_queries: number;
  errors: number;
  processing_time_ms: number;
  start_time: string;
  end_time?: string;
  avg_chunk_size: number;
  avg_processing_time_per_doc: number;
}

export interface LoggerConfig {
  logFilePath?: string;
  metricsDir?: string;
  enableConsole?: boolean;
  bufferSize?: number;
  flushInterval?: number;
}

// Logger Class
export class QdrantLogger {
  private static instance: QdrantLogger | null = null;
  private metrics: Metrics;
  private logFilePath: string;
  private metricsDir: string;
  private enableConsole: boolean;
  private writeBuffer: string[] = [];
  private bufferSize: number;
  private flushInterval: number;
  private flushTimer: NodeJS.Timeout | null = null;
  private isInitialized: boolean = false;
  private logStream: WriteStream | null = null;

  private constructor(config: LoggerConfig = {}) {
    this.logFilePath = config.logFilePath || join(process.cwd(), 'logs', 'ingestion.log');
    this.metricsDir = config.metricsDir || join(process.cwd(), 'logs');
    this.enableConsole = config.enableConsole ?? true;
    this.bufferSize = config.bufferSize || 100;
    this.flushInterval = config.flushInterval || 5000; // 5 seconds

    this.metrics = {
      documents_processed: 0,
      chunks_created: 0,
      chunks_indexed: 0,
      search_queries: 0,
      errors: 0,
      processing_time_ms: 0,
      start_time: new Date().toISOString(),
      avg_chunk_size: 0,
      avg_processing_time_per_doc: 0,
    };

    this.startFlushTimer();
  }

  public static getInstance(config?: LoggerConfig): QdrantLogger {
    if (!QdrantLogger.instance) {
      QdrantLogger.instance = new QdrantLogger(config);
    }
    return QdrantLogger.instance;
  }

  public async initialize(): Promise<void> {
    if (this.isInitialized) return;

    try {
      await this.createLogDirectory();
      await this.initializeLogStream();
      this.isInitialized = true;
      
      await this.logSystemEvent('logger_initialized', {
        logFilePath: this.logFilePath,
        metricsDir: this.metricsDir,
        bufferSize: this.bufferSize,
      });
    } catch (error) {
      console.error('Failed to initialize logger:', error);
      throw error;
    }
  }

  private async initializeLogStream(): Promise<void> {
    return new Promise((resolve, reject) => {
      this.logStream = createWriteStream(this.logFilePath, { flags: 'a' });
      
      this.logStream.on('ready', () => resolve());
      this.logStream.on('error', (error) => {
        console.error('Log stream error:', error);
        reject(error);
      });
    });
  }

  public async createLogDirectory(): Promise<void> {
    try {
      const logDir = dirname(this.logFilePath);
      await fs.mkdir(logDir, { recursive: true });
      await fs.mkdir(this.metricsDir, { recursive: true });
    } catch (error) {
      console.error('Failed to create log directory:', error);
      throw error;
    }
  }

  private startFlushTimer(): void {
    if (this.flushTimer) {
      clearInterval(this.flushTimer);
    }
    
    this.flushTimer = setInterval(async () => {
      await this.flushBuffer();
    }, this.flushInterval);
  }

  private async writeLog(entry: LogEntry): Promise<void> {
    const logLine = JSON.stringify(entry) + '\n';
    this.writeBuffer.push(logLine);

    if (this.enableConsole) {
      this.consoleLog(entry);
    }

    if (this.writeBuffer.length >= this.bufferSize) {
      await this.flushBuffer();
    }
  }

  private consoleLog(entry: LogEntry): void {
    const timestamp = new Date(entry.timestamp).toLocaleTimeString();
    const level = entry.level.toUpperCase().padEnd(5);
    const event = entry.event.toUpperCase().padEnd(18);
    
    let message = `[${timestamp}] ${level} ${event} ${entry.message}`;
    
    if (entry.documentId) {
      message += ` (Doc: ${entry.documentId})`;
    }
    
    if (entry.duration !== undefined) {
      message += ` (${entry.duration}ms)`;
    }

    switch (entry.level) {
      case 'error':
        console.error(message);
        if (entry.error?.stack) {
          console.error(entry.error.stack);
        }
        break;
      case 'warn':
        console.warn(message);
        break;
      default:
        console.log(message);
    }
  }

  private async flushBuffer(): Promise<void> {
    if (this.writeBuffer.length === 0 || !this.logStream) return;

    try {
      const bufferContent = this.writeBuffer.join('');
      this.writeBuffer = [];
      
      return new Promise((resolve, reject) => {
        this.logStream!.write(bufferContent, (error) => {
          if (error) {
            console.error('Failed to write to log file:', error);
            reject(error);
          } else {
            resolve();
          }
        });
      });
    } catch (error) {
      console.error('Error flushing buffer:', error);
      throw error;
    }
  }

  // Public Logging Methods
  public async logDocumentStart(documentId: string, filename: string): Promise<void> {
    if (!this.isInitialized) await this.initialize();
    
    const entry: LogEntry = {
      timestamp: new Date().toISOString(),
      level: 'info',
      event: 'document_start',
      documentId,
      message: `Starting document processing: ${filename}`,
      data: { filename },
    };

    await this.writeLog(entry);
  }

  public async logDocumentCompleted(
    documentId: string,
    chunksCreated: number,
    processingTime: number
  ): Promise<void> {
    if (!this.isInitialized) await this.initialize();

    this.updateMetrics('documents_processed', this.metrics.documents_processed + 1);
    this.updateMetrics('chunks_created', this.metrics.chunks_created + chunksCreated);
    this.updateMetrics('chunks_indexed', this.metrics.chunks_indexed + chunksCreated);
    this.updateMetrics('processing_time_ms', this.metrics.processing_time_ms + processingTime);

    // Calculate averages
    const totalChunks = this.metrics.chunks_created;
    const totalDocs = this.metrics.documents_processed;
    this.updateMetrics('avg_chunk_size', totalChunks / totalDocs);
    this.updateMetrics('avg_processing_time_per_doc', this.metrics.processing_time_ms / totalDocs);

    const entry: LogEntry = {
      timestamp: new Date().toISOString(),
      level: 'info',
      event: 'document_completed',
      documentId,
      message: `Document processing completed: ${chunksCreated} chunks created`,
      data: { chunksCreated, processingTime },
      duration: processingTime,
    };

    await this.writeLog(entry);
  }

  public async logDocumentError(
    documentId: string,
    error: Error,
    context?: Record<string, unknown>
  ): Promise<void> {
    if (!this.isInitialized) await this.initialize();

    this.updateMetrics('errors', this.metrics.errors + 1);

    const entry: LogEntry = {
      timestamp: new Date().toISOString(),
      level: 'error',
      event: 'error',
      documentId,
      message: `Document processing failed: ${error.message}`,
      error: {
        message: error.message,
        stack: error.stack,
        code: (error as unknown as Record<string, unknown>)?.code as string | undefined,
        context,
      },
      data: context,
    };

    await this.writeLog(entry);
  }

  public async logSearchQuery(query: string, resultCount: number, latency: number): Promise<void> {
    if (!this.isInitialized) await this.initialize();

    this.updateMetrics('search_queries', this.metrics.search_queries + 1);

    const entry: LogEntry = {
      timestamp: new Date().toISOString(),
      level: 'info',
      event: 'search_query',
      message: `Search query executed: "${query.substring(0, 100)}${query.length > 100 ? '...' : ''}"`,
      data: { 
        query: query.substring(0, 500), // Truncate long queries
        resultCount,
        latency 
      },
      duration: latency,
    };

    await this.writeLog(entry);
  }

  public async logSystemEvent(event: string, details?: Record<string, unknown>): Promise<void> {
    if (!this.isInitialized && event !== 'logger_initialized') {
      await this.initialize();
    }

    const entry: LogEntry = {
      timestamp: new Date().toISOString(),
      level: 'info',
      event: 'system_event',
      message: `System event: ${event}`,
      data: { event, ...details },
    };

    await this.writeLog(entry);
  }

  public async logBatchOperation(
    operation: string,
    batchSize: number,
    duration: number
  ): Promise<void> {
    if (!this.isInitialized) await this.initialize();

    const entry: LogEntry = {
      timestamp: new Date().toISOString(),
      level: 'info',
      event: 'batch_operation',
      message: `Batch operation completed: ${operation} (${batchSize} items)`,
      data: { operation, batchSize },
      duration,
    };

    await this.writeLog(entry);
  }

  public updateMetrics(key: keyof Metrics, value: number): void {
    if (typeof this.metrics[key] === 'number') {
      (this.metrics as unknown as Record<string, unknown>)[key] = value;
    }
  }

  public getMetrics(): Metrics {
    return { ...this.metrics };
  }

  public async saveMetrics(): Promise<string> {
    if (!this.isInitialized) await this.initialize();

    this.metrics.end_time = new Date().toISOString();
    
    const timestamp = new Date().toISOString().replace(/[:.]/g, '-');
    const metricsPath = join(this.metricsDir, `metrics_${timestamp}.json`);
    
    try {
      await fs.writeFile(metricsPath, JSON.stringify(this.metrics, null, 2));
      await this.logSystemEvent('metrics_saved', { metricsPath });
      return metricsPath;
    } catch (error) {
      console.error('Failed to save metrics:', error);
      throw error;
    }
  }

  public async shutdown(): Promise<void> {
    if (this.flushTimer) {
      clearInterval(this.flushTimer);
      this.flushTimer = null;
    }

    await this.flushBuffer();
    
    if (this.logStream) {
      return new Promise((resolve) => {
        this.logStream!.end(() => {
          this.logStream = null;
          resolve();
        });
      });
    }
  }

  public async reset(): Promise<void> {
    this.metrics = {
      documents_processed: 0,
      chunks_created: 0,
      chunks_indexed: 0,
      search_queries: 0,
      errors: 0,
      processing_time_ms: 0,
      start_time: new Date().toISOString(),
      avg_chunk_size: 0,
      avg_processing_time_per_doc: 0,
    };

    await this.logSystemEvent('metrics_reset');
  }
}

// Export singleton instance and convenience functions
export const logger = QdrantLogger.getInstance();

// Convenience functions for easier usage
export const logDocumentStart = (documentId: string, filename: string) =>
  logger.logDocumentStart(documentId, filename);

export const logDocumentCompleted = (documentId: string, chunksCreated: number, processingTime: number) =>
  logger.logDocumentCompleted(documentId, chunksCreated, processingTime);

export const logDocumentError = (documentId: string, error: Error, context?: Record<string, unknown>) =>
  logger.logDocumentError(documentId, error, context);

export const logSearchQuery = (query: string, resultCount: number, latency: number) =>
  logger.logSearchQuery(query, resultCount, latency);

export const logSystemEvent = (event: string, details?: Record<string, unknown>) =>
  logger.logSystemEvent(event, details);

export const logBatchOperation = (operation: string, batchSize: number, duration: number) =>
  logger.logBatchOperation(operation, batchSize, duration);

export const updateMetrics = (key: keyof Metrics, value: number) =>
  logger.updateMetrics(key, value);

export const getMetrics = () => logger.getMetrics();

export const saveMetrics = () => logger.saveMetrics();

export const createLogDirectory = () => logger.createLogDirectory();

// Process cleanup handlers
process.on('SIGINT', async () => {
  console.log('\nShutting down logger...');
  await logger.shutdown();
  process.exit(0);
});

process.on('SIGTERM', async () => {
  console.log('\nShutting down logger...');
  await logger.shutdown();
  process.exit(0);
});