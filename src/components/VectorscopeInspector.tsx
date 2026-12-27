import React from 'react';
import { Activity, Eye, Maximize2, ShieldCheck, Sliders, Target } from 'lucide-react';
import { computeScopesFromCanvas, drawScopeCanvas } from '../engine/scopes';
import { SAMPLE_IMAGES } from '../core/defaults';

interface VectorscopeInspectorProps {
  sampleImageUrl?: string;
}

export const VectorscopeInspector: React.FC<VectorscopeInspectorProps> = ({ sampleImageUrl }) => {
  const canvasRef = React.useRef<HTMLCanvasElement>(null);
  const [showSkinLine, setShowSkinLine] = React.useState(true);
  const [zoomMode, setZoomMode] = React.useState(false);
  const [isExpanded, setIsExpanded] = React.useState(false);

  const imgUrl = sampleImageUrl || SAMPLE_IMAGES.city;

  React.useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    // Load sample image onto an offscreen canvas to compute and render vectorscope
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.referrerPolicy = 'no-referrer';
    img.src = imgUrl;
    img.onload = () => {
      const off = document.createElement('canvas');
      off.width = 320;
      off.height = 180;
      const offCtx = off.getContext('2d');
      if (!offCtx) return;
      offCtx.drawImage(img, 0, 0, 320, 180);

      const scopeData = computeScopesFromCanvas(off);
      if (scopeData) {
        canvas.width = 240;
        canvas.height = 240;
        drawScopeCanvas(canvas, scopeData, 'vectorscope');
      }
    };
  }, [imgUrl]);

  return (
    <div
      className="p-3 rounded-lg border border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-zinc-900/60 space-y-2.5"
      data-testid="vectorscope-inspector"
    >
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-1.5">
          <Activity className="w-3.5 h-3.5 text-amber-500" />
          <span className="font-semibold text-xs text-zinc-800 dark:text-zinc-200">
            Professional Rec.709 Vectorscope
          </span>
        </div>
        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={() => setShowSkinLine((v) => !v)}
            title="Toggle Skin-Tone Indicator Line (~123°)"
            className={`px-2 py-0.5 rounded text-[10px] font-medium border transition-colors ${
              showSkinLine
                ? 'border-amber-500/60 bg-amber-500/10 text-amber-400'
                : 'border-zinc-200 dark:border-zinc-800 text-zinc-500'
            }`}
          >
            Skin Tone
          </button>
          <button
            type="button"
            onClick={() => setIsExpanded((v) => !v)}
            title="Expand vectorscope monitor"
            className="p-1 rounded border border-zinc-200 dark:border-zinc-800 hover:border-amber-500 text-zinc-500 hover:text-zinc-200"
          >
            <Maximize2 className="w-3 h-3" />
          </button>
        </div>
      </div>

      <div className="flex items-center justify-center p-2 rounded-md bg-zinc-950 border border-zinc-800 relative">
        <canvas
          ref={canvasRef}
          data-testid="vectorscope-canvas"
          className="w-48 h-48 rounded-full block shadow-inner object-contain"
        />
        <div className="absolute bottom-2 left-2 px-1.5 py-0.5 rounded bg-black/80 text-[9px] font-mono-tabular text-amber-400 border border-amber-500/30 flex items-center gap-1">
          <Target className="w-2.5 h-2.5" />
          <span>Cb/Cr Saturation</span>
        </div>
      </div>

      <div className="flex items-center justify-between text-[10px] text-zinc-500 px-0.5">
        <span>Skin Line: ~123° (Optimal)</span>
        <span className="font-mono-tabular text-emerald-400">Nominal Rec.709</span>
      </div>

      {/* Expanded Modal Vectorscope View */}
      {isExpanded && (
        <div
          role="dialog"
          aria-modal="true"
          className="fixed inset-0 z-50 bg-black/80 backdrop-blur-sm flex items-center justify-center p-4 animate-in fade-in"
        >
          <div className="w-full max-w-lg rounded-xl border border-zinc-800 bg-zinc-950 text-zinc-100 p-6 space-y-4 shadow-2xl">
            <div className="flex items-center justify-between border-b border-zinc-800 pb-3">
              <h3 className="font-display font-bold text-sm flex items-center gap-2">
                <Activity className="w-4 h-4 text-amber-500" />
                <span>Professional Vectorscope &amp; Skin Tone Analyzer</span>
              </h3>
              <button
                type="button"
                onClick={() => setIsExpanded(false)}
                className="p-1 rounded hover:bg-zinc-800 text-zinc-400"
              >
                ✕
              </button>
            </div>
            <div className="flex items-center justify-center p-6 bg-black rounded-lg border border-zinc-800">
              <canvas
                width={320}
                height={320}
                ref={(node) => {
                  if (!node) return;
                  const img = new Image();
                  img.crossOrigin = 'anonymous';
                  img.referrerPolicy = 'no-referrer';
                  img.src = imgUrl;
                  img.onload = () => {
                    const off = document.createElement('canvas');
                    off.width = 320;
                    off.height = 180;
                    const offCtx = off.getContext('2d');
                    if (!offCtx) return;
                    offCtx.drawImage(img, 0, 0, 320, 180);
                    const scopeData = computeScopesFromCanvas(off);
                    if (scopeData) drawScopeCanvas(node, scopeData, 'vectorscope');
                  };
                }}
                className="w-72 h-72 rounded-full block shadow-2xl object-contain"
              />
            </div>
            <p className="text-xs text-zinc-400 text-center leading-relaxed">
              The vectorscope plots color hue (angle) and saturation (distance from center). Human skin tones align tightly along the amber indicator line at approximately 123 degrees.
            </p>
          </div>
        </div>
      )}
    </div>
  );
};
