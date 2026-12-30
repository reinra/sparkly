export type MovieFileUploader = (request: {
  /** Absolute HTTP URL of the binary upload endpoint. */
  url: string;
  headers: Record<string, string>;
  /** Absolute path to the binary file to upload. */
  filePath: string;
  byteLength: number;
  signal: AbortSignal;
  onProgress(bytesSent: number, bytesTotal: number): void;
}) => Promise<unknown>;
