import React, { useRef, useState } from 'react';
import { Upload, X, AlertCircle, Sparkles, Cpu, Database, ChevronDown } from 'lucide-react';
import { EngineStrength } from '../types/chess';

interface PgnUploadFormProps {
  defaultDepth: number;
  defaultStrength: EngineStrength;
  defaultUseCloudDb: boolean;
  onAnalyzePgn: (
    pgn: string,
    depth: number,
    strength: EngineStrength,
    useCloudDb: boolean
  ) => void;
  compact?: boolean;
}

export const PgnUploadForm: React.FC<PgnUploadFormProps> = ({
  defaultDepth,
  defaultStrength,
  defaultUseCloudDb,
  onAnalyzePgn,
  compact = false,
}) => {
  const [showOptions, setShowOptions] = useState(false);
  const [pgnText, setPgnText] = useState('');
  const [depth, setDepth] = useState(defaultDepth);
  const [strength, setStrength] = useState<EngineStrength>(defaultStrength);
  const [useCloudDb, setUseCloudDb] = useState<boolean>(defaultUseCloudDb);
  const [error, setError] = useState<string | null>(null);
  const [isDragging, setIsDragging] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const submitPgn = (
    text: string,
    chosenDepth = depth,
    chosenStrength = strength,
    chosenCloud = useCloudDb
  ) => {
    if (!text.trim()) {
      setError('Upload a .pgn file or paste your PGN below.');
      return;
    }
    try {
      setError(null);
      onAnalyzePgn(text, chosenDepth, chosenStrength, chosenCloud);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Invalid PGN format.');
    }
  };

  const handleFile = (file: File) => {
    setError(null);
    const reader = new FileReader();
    reader.onload = () => {
      const content = typeof reader.result === 'string' ? reader.result : '';
      if (!content.trim()) {
        setError('That file appears to be empty.');
        return;
      }
      setPgnText(content);
      submitPgn(content, depth, strength, useCloudDb);
    };
    reader.onerror = () => setError('Could not read the selected file.');
    reader.readAsText(file);
  };

  const handleDrop = (e: React.DragEvent) => {
    e.preventDefault();
    setIsDragging(false);
    const file = e.dataTransfer.files?.[0];
    if (file) handleFile(file);
  };

  return (
    <div className="flex flex-col gap-4">
      <div
        onDragOver={(e) => {
          e.preventDefault();
          setIsDragging(true);
        }}
        onDragLeave={() => setIsDragging(false)}
        onDrop={handleDrop}
        onClick={() => fileInputRef.current?.click()}
        className={`border-2 border-dashed rounded-[20px] px-4 ${
          compact ? 'py-5' : 'py-7'
        } text-center cursor-pointer transition ${
          isDragging
            ? 'border-[#3559D6] bg-[#DDE8FF]'
            : 'border-[#DCCDB7] hover:border-[#3559D6] bg-[#FBF7F1]'
        }`}
      >
        <input
          ref={fileInputRef}
          type="file"
          accept=".pgn,.txt"
          className="hidden"
          onChange={(e) => {
            const f = e.target.files?.[0];
            if (f) handleFile(f);
            e.target.value = '';
          }}
        />
        <div className="w-11 h-11 mx-auto mb-2.5 rounded-[14px] bg-[#3559D6] flex items-center justify-center text-white">
          <Upload className="w-5 h-5" />
        </div>
        <div className="text-[16px] font-bold text-[#221C18]">
          Drop a PGN file or click to browse
        </div>
      </div>

      <div>
        <div className="flex items-center justify-between mb-1.5">
          <label className="text-[15px] font-extrabold text-[#6B5F56]">Or paste the moves</label>
          {pgnText && (
            <button
              onClick={() => setPgnText('')}
              className="text-[14px] font-bold text-[#6B5F56] hover:text-[#221C18] cursor-pointer"
            >
              Clear
            </button>
          )}
        </div>
        <textarea
          value={pgnText}
          onChange={(e) => {
            setPgnText(e.target.value);
            if (error) setError(null);
          }}
          rows={compact ? 4 : 5}
          placeholder="1. e4 e5 2. Nf3 Nc6 3. Bb5 a6 ..."
          className="w-full rounded-[14px] bg-white border-2 border-[#EADFCF] focus:border-[#221C18] focus:outline-none p-3.5 text-[15px] font-mono text-[#221C18] placeholder:text-[#C4B8AB] resize-none"
        />
      </div>

      {error && (
        <div className="flex items-center gap-2 text-[15px] font-semibold text-[#A32626] bg-[#FDDCDC] rounded-[14px] px-3.5 py-3">
          <AlertCircle className="w-4 h-4 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      {/* Engine options: tucked away, sensible defaults */}
      <div>
        <button
          type="button"
          onClick={() => setShowOptions((v) => !v)}
          className="flex items-center gap-1.5 text-[15px] font-extrabold text-[#6B5F56] hover:text-[#221C18] cursor-pointer"
        >
          <ChevronDown className={`w-4 h-4 transition-transform ${showOptions ? '' : '-rotate-90'}`} />
          Engine options
        </button>
        {showOptions && (
          <div className="mt-2.5 space-y-2.5">
          {/* Engine Strength selector */}
          <div className="flex items-center justify-between gap-2">
            <span className="text-[15px] font-semibold text-[#4A4039] flex items-center gap-1.5">
                        Engine
            </span>
            <div className="inline-flex items-center bg-white border-2 border-[#EADFCF] rounded-[12px] p-1 gap-0.5">
              {[
                { id: 'full' as const, label: 'Full NNUE' },
                { id: 'lite' as const, label: 'Lite Fast' },
              ].map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => setStrength(opt.id)}
                  className={`px-2.5 py-1 rounded-md text-[14px] font-bold transition cursor-pointer ${
                    strength === opt.id
                      ? 'bg-[#221C18] text-white'
                      : 'text-neutral-400 hover:text-[#221C18]'
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>
          </div>

          {/* Depth selector */}
          <div className="flex items-center justify-between gap-2">
            <span className="text-[15px] font-semibold text-[#4A4039]">Engine depth</span>
            <div className="inline-flex items-center bg-white border-2 border-[#EADFCF] rounded-[12px] p-1 gap-0.5">
              {[
                { label: 'Fast', val: 12 },
                { label: 'Balanced', val: 15 },
                { label: 'Deep', val: 18 },
                { label: 'Max', val: 20 },
              ].map((opt) => (
                <button
                  key={opt.val}
                  type="button"
                  onClick={() => setDepth(opt.val)}
                  className={`px-2 py-1 rounded-md text-[14px] font-bold transition cursor-pointer ${
                    depth === opt.val
                      ? 'bg-[#221C18] text-white'
                      : 'text-neutral-400 hover:text-[#221C18]'
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>
          </div>

          {/* Cloud Eval + Syzygy Tablebase toggle */}
          <div className="flex items-center justify-between gap-2">
            <span className="text-[15px] font-semibold text-[#4A4039] flex items-center gap-1.5">
                        Cloud Eval &amp; Syzygy DB
            </span>
            <button
              type="button"
              onClick={() => setUseCloudDb((v) => !v)}
              className={`px-2.5 py-1 rounded-lg text-[14px] font-bold border-2 transition cursor-pointer ${
                useCloudDb
                  ? 'bg-[#221C18] border-[#221C18] text-white'
                  : 'bg-[#FBF7F1] border-[#EADFCF] text-neutral-400 hover:text-[#221C18]'
              }`}
            >
              {useCloudDb ? 'On' : 'Offline only'}
            </button>
          </div>
          </div>
        )}
      </div>

      <button
        type="button"
        onClick={() => submitPgn(pgnText, depth, strength, useCloudDb)}
        className="btn-tempo btn-cobalt w-full min-h-[64px] text-[22px] flex items-center justify-center"
      >
        <span>Review this game</span>
      </button>
    </div>
  );
};

interface ImportPgnModalProps {
  isOpen: boolean;
  onClose: () => void;
  onAnalyzePgn: (
    pgn: string,
    depth: number,
    strength: EngineStrength,
    useCloudDb: boolean
  ) => void;
  defaultDepth: number;
  defaultStrength: EngineStrength;
  defaultUseCloudDb: boolean;
}

export const ImportPgnModal: React.FC<ImportPgnModalProps> = ({
  isOpen,
  onClose,
  onAnalyzePgn,
  defaultDepth,
  defaultStrength,
  defaultUseCloudDb,
}) => {
  if (!isOpen) return null;

  return (
    <div
      onClick={onClose}
      className="fixed inset-0 z-50 bg-[#221C18]/45 backdrop-blur-xs flex items-center justify-center p-4"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-lg t-card shadow-2xl overflow-hidden animate-modal"
      >
        <div className="flex items-center justify-between px-[26px] pt-[26px]">
          <h2 className="font-display text-[30px] leading-none text-[#221C18]">Review a game</h2>
          <button
            onClick={onClose}
            className="btn-outline w-11 h-11 flex items-center justify-center"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="p-[26px]">
          <PgnUploadForm
            defaultDepth={defaultDepth}
            defaultStrength={defaultStrength}
            defaultUseCloudDb={defaultUseCloudDb}
            compact={true}
            onAnalyzePgn={(pgn, depth, strength, useCloudDb) => {
              onAnalyzePgn(pgn, depth, strength, useCloudDb);
              onClose();
            }}
          />
        </div>
      </div>
    </div>
  );
};
