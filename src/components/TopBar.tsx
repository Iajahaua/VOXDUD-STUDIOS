import React from "react";
import { PictureInPicture2, X } from "lucide-react";
import { AppTab } from "../types";

interface TopBarProps {
  activeTab: AppTab;
  onSelectTab: (tab: AppTab) => void;
  isFloating: boolean;
  onToggleFloating: () => void;
}

const NAV_ITEMS: Array<{ id: AppTab; label: string }> = [
  { id: "live", label: "Live Subtitles" },
  { id: "video", label: "Video Sync" },
  { id: "log", label: "Subtitle Log" },
];

export const TopBar: React.FC<TopBarProps> = ({
  activeTab,
  onSelectTab,
  isFloating,
  onToggleFloating,
}) => {
  return (
    <header className="sticky top-0 z-30 h-16 border-b border-white/[0.08] bg-[#0B0F17]/95 backdrop-blur-md">
      <div className="mx-auto flex h-full max-w-[1440px] items-center justify-between gap-8 px-6">
        {/* Zone 1: Single wordmark */}
        <button
          type="button"
          onClick={() => onSelectTab("live")}
          className="font-display text-lg font-bold tracking-tight text-white whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#3B82F6] rounded"
        >
          VoxDub Studio
        </button>

        {/* Zone 2: Clean single-line text nav */}
        <nav aria-label="Primary navigation" className="flex items-center gap-6 overflow-x-auto">
          {NAV_ITEMS.map((item) => {
            const active = activeTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => onSelectTab(item.id)}
                className={`relative py-2 text-sm font-medium transition-colors duration-150 whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#3B82F6] rounded ${
                  active ? "text-white" : "text-slate-400 hover:text-slate-100"
                }`}
              >
                {item.label}
                {active && (
                  <span className="absolute inset-x-0 -bottom-[13px] h-[2px] bg-[#3B82F6]" />
                )}
              </button>
            );
          })}
        </nav>

        {/* Zone 3: Single primary action — Always-On-Top Floating Subtitle Bar */}
        <div className="flex items-center shrink-0">
          <button
            type="button"
            onClick={onToggleFloating}
            className={`inline-flex items-center gap-2 rounded-lg px-4 py-2 text-sm font-medium transition-colors whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#3B82F6] ${
              isFloating
                ? "bg-emerald-600 text-white hover:bg-emerald-700"
                : "bg-[#3B82F6] text-white hover:bg-[#2563EB]"
            }`}
          >
            {isFloating ? (
              <>
                <X className="h-4 w-4" aria-hidden="true" />
                Close Floating Bar
              </>
            ) : (
              <>
                <PictureInPicture2 className="h-4 w-4" aria-hidden="true" />
                Float on Screen
              </>
            )}
          </button>
        </div>
      </div>
    </header>
  );
};
