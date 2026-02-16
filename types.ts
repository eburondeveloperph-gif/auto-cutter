export interface Segment {
  speaker: string;
  start: number;
  end: number;
  text: string;
}

export interface TranscriptionResult {
  segments: Segment[];
}

export interface ProcessedTrack {
  id: string;
  speaker: string;
  audioBlob: Blob;
  duration: number;
  url: string;
  segmentCount: number;
}

export interface AnalysisConfig {
  noiseReduction: boolean;
  removeFillers: boolean;
  minSegmentDuration: number; // in seconds
  maxPauseDuration: number; // in seconds - pauses shorter than this are kept
}

export enum AppState {
  IDLE = 'IDLE',
  RECORDING = 'RECORDING',
  ANALYZING = 'ANALYZING',
  PROCESSING_AUDIO = 'PROCESSING_AUDIO',
  COMPLETED = 'COMPLETED',
  ERROR = 'ERROR'
}