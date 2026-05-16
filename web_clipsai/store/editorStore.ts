import { create } from "zustand";

export interface Word {
  word: string;
  start: number;
  end: number;
  score?: number;
}

export interface CaptionsData {
  clip_title: string;
  clip_start: number;
  clip_end: number;
  clip_duration: number;
  word_count: number;
  words: Word[];
}

export interface Clip {
  id: string;
  job_id: string;
  index: number;
  title: string;
  start_time: number;
  end_time: number;
  duration: number;
  video_filename: string;
  cropped_filename?: string;
  captions_filename?: string;
}

interface EditorState {
  clip: Clip | null;
  captions: CaptionsData | null;
  currentTime: number;
  isPlaying: boolean;
  activeTab: string;
  
  setClip: (clip: Clip) => void;
  setCaptions: (captions: CaptionsData) => void;
  setCurrentTime: (time: number) => void;
  setIsPlaying: (playing: boolean) => void;
  setActiveTab: (tab: string) => void;
  updateWord: (index: number, newWord: string) => void;
  reset: () => void;
}

export const useEditorStore = create<EditorState>((set) => ({
  clip: null,
  captions: null,
  currentTime: 0,
  isPlaying: false,
  activeTab: "captions",

  setClip: (clip) => set({ clip }),
  setCaptions: (captions) => set({ captions }),
  setCurrentTime: (time) => set({ currentTime: time }),
  setIsPlaying: (playing) => set({ isPlaying: playing }),
  setActiveTab: (tab) => set({ activeTab: tab }),
  updateWord: (index, newWord) => set((state) => {
    if (!state.captions) return state;
    const newWords = [...state.captions.words];
    newWords[index] = { ...newWords[index], word: newWord };
    return { captions: { ...state.captions, words: newWords } };
  }),
  reset: () => set({ clip: null, captions: null, currentTime: 0, isPlaying: false, activeTab: "captions" }),
}));
