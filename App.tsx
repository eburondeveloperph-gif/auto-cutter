import React, { useState, useRef, useEffect } from 'react';
import { Mic, StopCircle, Upload, Scissors, AudioWaveform, Loader2, PlayCircle, Layers, Settings, Youtube, X, Edit2, Check } from 'lucide-react';
import Visualizer from './components/Visualizer';
import AudioPlayer from './components/AudioPlayer';
import { analyzeAudio } from './services/geminiService';
import { blobToBase64, decodeAudio, extractAndMergeSegments, audioBufferToWav } from './utils/audio';
import { AppState, ProcessedTrack, Segment, AnalysisConfig } from './types';

const App: React.FC = () => {
  const [appState, setAppState] = useState<AppState>(AppState.IDLE);
  const [stream, setStream] = useState<MediaStream | null>(null);
  const [recordedBlob, setRecordedBlob] = useState<Blob | null>(null);
  const [segments, setSegments] = useState<Segment[]>([]);
  const [processedTracks, setProcessedTracks] = useState<ProcessedTrack[]>([]);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [youtubeUrl, setYoutubeUrl] = useState('');
  
  // Settings State
  const [showSettings, setShowSettings] = useState(false);
  const [config, setConfig] = useState<AnalysisConfig>({
    noiseReduction: true,
    removeFillers: true,
    minSegmentDuration: 0.5, // seconds
    maxPauseDuration: 1.0, // seconds
  });

  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const chunksRef = useRef<Blob[]>([]);

  // --- Handlers ---

  const startRecording = async () => {
    try {
      setErrorMsg(null);
      const audioStream = await navigator.mediaDevices.getUserMedia({ audio: true });
      setStream(audioStream);
      
      const mediaRecorder = new MediaRecorder(audioStream);
      mediaRecorderRef.current = mediaRecorder;
      chunksRef.current = [];

      mediaRecorder.ondataavailable = (e) => {
        if (e.data.size > 0) chunksRef.current.push(e.data);
      };

      mediaRecorder.onstop = () => {
        const blob = new Blob(chunksRef.current, { type: 'audio/webm' });
        setRecordedBlob(blob);
        handleAnalysis(blob);
      };

      mediaRecorder.start();
      setAppState(AppState.RECORDING);
    } catch (err) {
      console.error(err);
      setErrorMsg("Failed to access microphone. Please check permissions.");
    }
  };

  const stopRecording = () => {
    if (mediaRecorderRef.current && mediaRecorderRef.current.state === 'recording') {
      mediaRecorderRef.current.stop();
      if (stream) {
        stream.getTracks().forEach(track => track.stop());
        setStream(null);
      }
    }
  };

  const handleFileUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setRecordedBlob(file);
    handleAnalysis(file);
  };

  const handleYoutubeSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!youtubeUrl) return;

    // Simulation for YouTube (since we don't have backend)
    // In a real app, this would send URL to backend to download audio
    setErrorMsg("Note: YouTube processing requires a backend server. This is a frontend demo. Please upload a file instead.");
    // setAppState(AppState.ANALYZING);
    // setTimeout(() => { ... }, 2000);
  };

  const handleAnalysis = async (blob: Blob) => {
    setAppState(AppState.ANALYZING);
    try {
      const base64 = await blobToBase64(blob);
      const mimeType = blob.type || 'audio/webm';

      // 1. Analyze with Gemini
      const result = await analyzeAudio(base64, mimeType, config);
      
      // Filter segments by min duration
      const filteredSegments = result.segments.filter(s => (s.end - s.start) >= config.minSegmentDuration);
      setSegments(filteredSegments);

      setAppState(AppState.PROCESSING_AUDIO);

      // 2. Process Audio Splitting
      await processAudioCuts(blob, filteredSegments);

      setAppState(AppState.COMPLETED);
    } catch (err) {
      console.error(err);
      setErrorMsg("Failed to analyze or process audio. Please try again.");
      setAppState(AppState.ERROR);
    }
  };

  const processAudioCuts = async (sourceBlob: Blob, segments: Segment[]) => {
    const originalBuffer = await decodeAudio(sourceBlob);
    
    // Group segments by speaker
    const speakerMap = new Map<string, { start: number; end: number }[]>();
    
    segments.forEach(seg => {
      const ranges = speakerMap.get(seg.speaker) || [];
      ranges.push({ start: seg.start, end: seg.end });
      speakerMap.set(seg.speaker, ranges);
    });

    const tracks: ProcessedTrack[] = [];

    for (const [speaker, ranges] of speakerMap.entries()) {
      ranges.sort((a, b) => a.start - b.start);

      // Merge Logic based on maxPauseDuration
      // If the gap between ranges is less than maxPauseDuration, merge them to keep the "silence" natural
      const mergedRanges: { start: number; end: number }[] = [];
      if (ranges.length > 0) {
        let currentStart = ranges[0].start;
        let currentEnd = ranges[0].end;

        for (let i = 1; i < ranges.length; i++) {
          const nextRange = ranges[i];
          const gap = nextRange.start - currentEnd;

          if (gap <= config.maxPauseDuration) {
            // Keep the silence by extending the current block
            currentEnd = nextRange.end;
          } else {
            // Cut happened
            mergedRanges.push({ start: currentStart, end: currentEnd });
            currentStart = nextRange.start;
            currentEnd = nextRange.end;
          }
        }
        mergedRanges.push({ start: currentStart, end: currentEnd });
      }

      const mergedBuffer = await extractAndMergeSegments(originalBuffer, mergedRanges);
      
      if (mergedBuffer) {
        const wavBlob = audioBufferToWav(mergedBuffer);
        const url = URL.createObjectURL(wavBlob);
        
        tracks.push({
          id: Math.random().toString(36).substring(7),
          speaker: speaker,
          audioBlob: wavBlob,
          duration: mergedBuffer.duration,
          url: url,
          segmentCount: ranges.length // Original segment count
        });
      }
    }

    setProcessedTracks(tracks);
  };

  const handleRenameSpeaker = (trackId: string, newName: string) => {
    setProcessedTracks(prev => prev.map(t => t.id === trackId ? { ...t, speaker: newName } : t));
    // Also update segments for the transcript view if we want consistency
    // Note: This is a bit complex since segments map to speakers by string. 
    // For simplicity in this demo, we update the track name.
    // If we wanted to update transcript, we'd need to map processedTrack ID back to segment speaker name.
  };

  const resetApp = () => {
    setAppState(AppState.IDLE);
    setRecordedBlob(null);
    setSegments([]);
    setProcessedTracks([]);
    setErrorMsg(null);
  };

  // --- Render Helpers ---

  const renderSettingsModal = () => (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 backdrop-blur-sm animate-in fade-in duration-200">
      <div className="bg-slate-800 border border-slate-700 rounded-2xl p-6 w-full max-w-md shadow-2xl">
        <div className="flex justify-between items-center mb-6">
          <h3 className="text-xl font-bold text-white flex items-center gap-2">
            <Settings className="text-brand-400" size={20} />
            AutoCut Settings
          </h3>
          <button onClick={() => setShowSettings(false)} className="text-slate-400 hover:text-white">
            <X size={24} />
          </button>
        </div>
        
        <div className="space-y-6">
          <div className="flex items-center justify-between">
            <div className="flex flex-col">
              <span className="text-sm font-medium text-slate-200">Noise Reduction</span>
              <span className="text-xs text-slate-500">Filter background noise and static</span>
            </div>
            <button 
              onClick={() => setConfig({...config, noiseReduction: !config.noiseReduction})}
              className={`w-12 h-6 rounded-full transition-colors relative ${config.noiseReduction ? 'bg-brand-500' : 'bg-slate-600'}`}
            >
              <div className={`absolute top-1 w-4 h-4 bg-white rounded-full transition-transform ${config.noiseReduction ? 'left-7' : 'left-1'}`} />
            </button>
          </div>

          <div className="flex items-center justify-between">
            <div className="flex flex-col">
              <span className="text-sm font-medium text-slate-200">Remove Filler Words</span>
              <span className="text-xs text-slate-500">Cut "um", "uh", "err"</span>
            </div>
            <button 
              onClick={() => setConfig({...config, removeFillers: !config.removeFillers})}
              className={`w-12 h-6 rounded-full transition-colors relative ${config.removeFillers ? 'bg-brand-500' : 'bg-slate-600'}`}
            >
              <div className={`absolute top-1 w-4 h-4 bg-white rounded-full transition-transform ${config.removeFillers ? 'left-7' : 'left-1'}`} />
            </button>
          </div>

          <div className="space-y-2">
             <div className="flex justify-between text-sm">
                <span className="text-slate-200">Min Segment Duration</span>
                <span className="text-brand-400 font-mono">{config.minSegmentDuration}s</span>
             </div>
             <input 
               type="range" min="0.1" max="2.0" step="0.1"
               value={config.minSegmentDuration}
               onChange={(e) => setConfig({...config, minSegmentDuration: parseFloat(e.target.value)})}
               className="w-full accent-brand-500 h-1 bg-slate-600 rounded-lg appearance-none cursor-pointer"
             />
             <p className="text-xs text-slate-500">Segments shorter than this will be discarded.</p>
          </div>

          <div className="space-y-2">
             <div className="flex justify-between text-sm">
                <span className="text-slate-200">Max Pause Duration</span>
                <span className="text-brand-400 font-mono">{config.maxPauseDuration}s</span>
             </div>
             <input 
               type="range" min="0" max="5.0" step="0.1"
               value={config.maxPauseDuration}
               onChange={(e) => setConfig({...config, maxPauseDuration: parseFloat(e.target.value)})}
               className="w-full accent-brand-500 h-1 bg-slate-600 rounded-lg appearance-none cursor-pointer"
             />
             <p className="text-xs text-slate-500">Pauses shorter than this will be kept in the output.</p>
          </div>
        </div>

        <button 
          onClick={() => setShowSettings(false)}
          className="w-full mt-8 py-3 bg-brand-600 hover:bg-brand-500 rounded-lg font-medium text-white transition-colors"
        >
          Save Configuration
        </button>
      </div>
    </div>
  );

  const renderHero = () => (
    <div className="flex flex-col items-center justify-center min-h-[60vh] text-center space-y-8 animate-in fade-in zoom-in duration-500">
      <div className="relative">
        <div className="absolute -inset-4 bg-brand-500/20 blur-3xl rounded-full"></div>
        <div className="relative bg-slate-800 p-6 rounded-2xl border border-slate-700 shadow-2xl">
          <Scissors className="w-16 h-16 text-brand-400" />
        </div>
      </div>
      
      <div className="space-y-4 max-w-lg">
        <h1 className="text-5xl font-bold tracking-tight bg-gradient-to-r from-white via-slate-200 to-slate-400 bg-clip-text text-transparent">
          AutoCut
        </h1>
        <p className="text-lg text-slate-400">
          Intelligent audio diarization and segmentation. Record, upload, or paste a link.
        </p>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-3 gap-4 w-full max-w-2xl px-4">
        <button
          onClick={startRecording}
          className="group relative flex flex-col items-center justify-center gap-3 p-6 bg-slate-800 hover:bg-slate-750 border border-slate-700 hover:border-brand-500/50 rounded-2xl transition-all duration-200"
        >
          <div className="p-3 rounded-full bg-brand-500/10 text-brand-400 group-hover:bg-brand-500 group-hover:text-white transition-colors">
            <Mic className="w-6 h-6" />
          </div>
          <span className="font-medium text-slate-200">Record Audio</span>
        </button>

        <label className="cursor-pointer group relative flex flex-col items-center justify-center gap-3 p-6 bg-slate-800 hover:bg-slate-750 border border-slate-700 hover:border-brand-500/50 rounded-2xl transition-all duration-200">
          <div className="p-3 rounded-full bg-indigo-500/10 text-indigo-400 group-hover:bg-indigo-500 group-hover:text-white transition-colors">
            <Upload className="w-6 h-6" />
          </div>
          <span className="font-medium text-slate-200">Upload File</span>
          <input type="file" className="hidden" accept="audio/*" onChange={handleFileUpload} />
        </label>

        <div className="group relative flex flex-col items-center justify-center gap-3 p-6 bg-slate-800 border border-slate-700 rounded-2xl transition-all duration-200">
           <div className="w-full flex flex-col gap-2">
             <div className="flex items-center justify-center gap-2 mb-1">
               <Youtube className="w-5 h-5 text-red-500" />
               <span className="font-medium text-slate-200">YouTube URL</span>
             </div>
             <form onSubmit={handleYoutubeSubmit} className="flex gap-2">
                <input 
                  type="text" 
                  placeholder="Paste URL..." 
                  className="w-full bg-slate-900 border border-slate-700 rounded-lg px-2 py-1 text-sm focus:outline-none focus:border-brand-500"
                  value={youtubeUrl}
                  onChange={(e) => setYoutubeUrl(e.target.value)}
                />
                <button type="submit" className="bg-slate-700 hover:bg-slate-600 px-3 rounded-lg text-xs font-bold text-white">GO</button>
             </form>
           </div>
        </div>
      </div>
    </div>
  );

  const renderRecording = () => (
    <div className="flex flex-col items-center justify-center min-h-[50vh] space-y-8 animate-in fade-in duration-300">
      <div className="w-full max-w-2xl px-6">
        <div className="flex justify-between items-center mb-4">
          <div className="flex items-center gap-2">
            <span className="relative flex h-3 w-3">
              <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-red-400 opacity-75"></span>
              <span className="relative inline-flex rounded-full h-3 w-3 bg-red-500"></span>
            </span>
            <span className="text-slate-300 font-medium tracking-wide">Recording...</span>
          </div>
          <span className="text-xs text-slate-500 uppercase tracking-widest font-bold">Live Input</span>
        </div>
        
        <Visualizer stream={stream} isRecording={appState === AppState.RECORDING} />
        
        <div className="mt-8 flex justify-center">
          <button
            onClick={stopRecording}
            className="group flex flex-col items-center gap-3 text-slate-300 hover:text-white transition-colors"
          >
            <div className="p-4 bg-red-500/10 hover:bg-red-500/20 border border-red-500/50 rounded-full transition-all duration-200 group-hover:scale-110">
              <StopCircle className="w-10 h-10 text-red-500" />
            </div>
            <span className="text-sm font-medium">Stop & Process</span>
          </button>
        </div>
      </div>
    </div>
  );

  const renderProcessing = () => (
    <div className="flex flex-col items-center justify-center min-h-[50vh] space-y-6 text-center animate-in fade-in zoom-in duration-300">
      <div className="relative">
        <div className="absolute inset-0 bg-brand-500/20 blur-xl rounded-full animate-pulse"></div>
        <Loader2 className="w-16 h-16 text-brand-400 animate-spin relative z-10" />
      </div>
      <div>
        <h2 className="text-2xl font-bold text-white mb-2">
          {appState === AppState.ANALYZING ? "Identifying & Filtering..." : "Auto-Cutting Audio..."}
        </h2>
        <p className="text-slate-400 max-w-sm mx-auto">
          {appState === AppState.ANALYZING 
            ? "Gemini is separating voices, removing noise, and filtering fillers." 
            : "We are stitching the audio segments together based on your settings."}
        </p>
      </div>
    </div>
  );

  const renderResults = () => (
    <div className="container mx-auto px-4 py-8 animate-in slide-in-from-bottom-8 duration-500">
      <div className="flex justify-between items-center mb-8 border-b border-slate-700 pb-6">
        <div>
          <h2 className="text-3xl font-bold text-white flex items-center gap-3">
            <Layers className="text-brand-400" />
            Processing Complete
          </h2>
          <p className="text-slate-400 mt-1">
            Found {processedTracks.length} speakers.
          </p>
        </div>
        <button 
          onClick={resetApp}
          className="px-4 py-2 text-sm font-medium text-slate-400 hover:text-white bg-slate-800 hover:bg-slate-700 rounded-lg transition-colors"
        >
          Start New Recording
        </button>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-8">
        {/* Left Column: Isolated Tracks */}
        <div className="space-y-6">
          <div className="flex items-center gap-2 mb-4">
            <AudioWaveform className="text-brand-400" size={20} />
            <h3 className="text-xl font-semibold text-white">Isolated Tracks</h3>
          </div>
          
          <div className="space-y-4">
            {processedTracks.map((track) => (
              <TrackItem key={track.id} track={track} onRename={handleRenameSpeaker} />
            ))}
          </div>

          {processedTracks.length === 0 && (
             <div className="p-8 text-center border border-dashed border-slate-700 rounded-xl text-slate-500">
               No distinct speakers identified or all segments were filtered out.
             </div>
          )}
        </div>

        {/* Right Column: Transcript */}
        <div className="flex flex-col h-[600px]">
          <div className="flex items-center gap-2 mb-4">
             <PlayCircle className="text-brand-400" size={20} />
             <h3 className="text-xl font-semibold text-white">Transcript Timeline</h3>
          </div>
          
          <div className="flex-1 overflow-y-auto pr-2 space-y-4 custom-scrollbar bg-slate-800/30 rounded-xl p-4 border border-slate-700/30">
            {segments.length === 0 ? (
                <p className="text-slate-500 text-center mt-10">No transcript available.</p>
            ) : (
                segments.map((seg, idx) => (
                  <div key={idx} className="flex gap-4 group">
                    <div className="flex-shrink-0 w-16 text-right">
                      <span className="text-xs font-mono text-slate-500">{Math.floor(seg.start / 60)}:{Math.floor(seg.start % 60).toString().padStart(2, '0')}</span>
                    </div>
                    <div className="flex-1 pb-4 border-b border-slate-800 last:border-0">
                      <div className="flex items-baseline gap-2 mb-1">
                        <span className="text-sm font-bold text-brand-300">{seg.speaker}</span>
                        <span className="text-xs text-slate-600">to {Math.floor(seg.end / 60)}:{Math.floor(seg.end % 60).toString().padStart(2, '0')}</span>
                      </div>
                      <p className="text-slate-300 leading-relaxed text-sm">{seg.text}</p>
                    </div>
                  </div>
                ))
            )}
          </div>
        </div>
      </div>
    </div>
  );

  return (
    <div className="min-h-screen bg-slate-900 text-slate-50 selection:bg-brand-500/30">
      {/* Background decoration */}
      <div className="fixed inset-0 pointer-events-none overflow-hidden">
        <div className="absolute top-0 left-1/4 w-96 h-96 bg-brand-600/10 rounded-full blur-[100px]"></div>
        <div className="absolute bottom-0 right-1/4 w-96 h-96 bg-indigo-600/10 rounded-full blur-[100px]"></div>
      </div>

      <main className="relative z-10">
        <nav className="p-6 flex justify-between items-center max-w-7xl mx-auto">
          <div className="flex items-center gap-2 font-bold text-xl tracking-tight cursor-pointer" onClick={resetApp}>
            <div className="w-8 h-8 bg-brand-600 rounded-lg flex items-center justify-center text-white">
              <Scissors size={18} />
            </div>
            <span>AutoCut</span>
          </div>
          <div className="flex items-center gap-4">
             <button 
               onClick={() => setShowSettings(true)}
               className="p-2 rounded-full hover:bg-slate-800 text-slate-400 hover:text-white transition-colors"
               title="Settings"
             >
               <Settings size={20} />
             </button>
             <div className="text-sm font-medium text-slate-500 hidden sm:block">
                Powered by <span className="text-slate-300">Gemini 3 Flash</span>
             </div>
          </div>
        </nav>

        {showSettings && renderSettingsModal()}

        {errorMsg && (
          <div className="max-w-md mx-auto mb-8 p-4 bg-red-900/50 border border-red-500/50 rounded-lg text-red-200 text-center animate-in fade-in slide-in-from-top-4">
            {errorMsg}
            <button onClick={() => setErrorMsg(null)} className="block w-full mt-2 text-xs font-bold uppercase tracking-wider hover:text-white">Dismiss</button>
          </div>
        )}

        {appState === AppState.IDLE && renderHero()}
        {appState === AppState.RECORDING && renderRecording()}
        {(appState === AppState.ANALYZING || appState === AppState.PROCESSING_AUDIO) && renderProcessing()}
        {appState === AppState.COMPLETED && renderResults()}
        
      </main>
    </div>
  );
};

// Sub-component for Track Item to handle editing state cleanly
const TrackItem: React.FC<{ track: ProcessedTrack, onRename: (id: string, name: string) => void }> = ({ track, onRename }) => {
  const [isEditing, setIsEditing] = useState(false);
  const [name, setName] = useState(track.speaker);

  const handleSave = () => {
    onRename(track.id, name);
    setIsEditing(false);
  };

  return (
    <div className="bg-slate-800/50 rounded-xl p-1 border border-slate-700/50">
        <div className="px-4 py-2 flex justify-between items-center">
          {isEditing ? (
            <div className="flex items-center gap-2">
              <input 
                value={name}
                onChange={(e) => setName(e.target.value)}
                className="bg-slate-900 border border-slate-700 rounded px-2 py-0.5 text-xs text-white focus:border-brand-500 outline-none"
                autoFocus
              />
              <button onClick={handleSave} className="text-green-400 hover:text-green-300"><Check size={14}/></button>
            </div>
          ) : (
            <div className="flex items-center gap-2 group cursor-pointer" onClick={() => setIsEditing(true)}>
              <span className="text-xs uppercase tracking-wider font-bold text-brand-400">{track.speaker}</span>
              <Edit2 size={10} className="text-slate-600 opacity-0 group-hover:opacity-100 transition-opacity"/>
            </div>
          )}
          <span className="text-xs text-slate-500">{track.segmentCount} segments merged</span>
        </div>
        <AudioPlayer 
          src={track.url} 
          label={`Merged Audio - ${track.speaker}`} 
          duration={track.duration} 
        />
    </div>
  );
};

export default App;