import React, { useRef, useState, useEffect } from 'react';
import { Play, Pause, Download } from 'lucide-react';

interface AudioPlayerProps {
  src: string;
  label: string;
  duration?: number;
}

const AudioPlayer: React.FC<AudioPlayerProps> = ({ src, label, duration }) => {
  const audioRef = useRef<HTMLAudioElement>(null);
  const [isPlaying, setIsPlaying] = useState(false);
  const [currentTime, setCurrentTime] = useState(0);

  useEffect(() => {
    const audio = audioRef.current;
    if (!audio) return;

    const updateTime = () => setCurrentTime(audio.currentTime);
    const onEnded = () => setIsPlaying(false);

    audio.addEventListener('timeupdate', updateTime);
    audio.addEventListener('ended', onEnded);

    return () => {
      audio.removeEventListener('timeupdate', updateTime);
      audio.removeEventListener('ended', onEnded);
    };
  }, []);

  const togglePlay = () => {
    if (!audioRef.current) return;
    if (isPlaying) {
      audioRef.current.pause();
    } else {
      audioRef.current.play();
    }
    setIsPlaying(!isPlaying);
  };

  const formatTime = (time: number) => {
    if (isNaN(time)) return "0:00";
    const minutes = Math.floor(time / 60);
    const seconds = Math.floor(time % 60);
    return `${minutes}:${seconds.toString().padStart(2, '0')}`;
  };

  return (
    <div className="bg-slate-800 rounded-lg p-4 flex items-center gap-4 border border-slate-700 shadow-sm transition-all hover:border-slate-600">
      <button
        onClick={togglePlay}
        className="flex-shrink-0 w-10 h-10 rounded-full bg-brand-600 hover:bg-brand-500 flex items-center justify-center text-white transition-colors"
      >
        {isPlaying ? <Pause size={18} /> : <Play size={18} />}
      </button>

      <div className="flex-1 min-w-0">
        <h4 className="text-sm font-semibold text-white truncate">{label}</h4>
        <div className="flex items-center gap-2 mt-1">
          <span className="text-xs text-slate-400 font-mono">{formatTime(currentTime)}</span>
          <div className="flex-1 h-1.5 bg-slate-700 rounded-full overflow-hidden">
            <div 
              className="h-full bg-brand-500 rounded-full transition-all duration-100"
              style={{ width: `${Math.min(100, (currentTime / (audioRef.current?.duration || 1)) * 100)}%` }}
            />
          </div>
          <span className="text-xs text-slate-400 font-mono">
            {formatTime(audioRef.current?.duration || duration || 0)}
          </span>
        </div>
      </div>

      <a
        href={src}
        download={`${label.replace(/\s+/g, '_').toLowerCase()}.wav`}
        className="flex-shrink-0 p-2 text-slate-400 hover:text-white hover:bg-slate-700 rounded-full transition-colors"
        title="Download Track"
      >
        <Download size={18} />
      </a>

      <audio ref={audioRef} src={src} className="hidden" />
    </div>
  );
};

export default AudioPlayer;