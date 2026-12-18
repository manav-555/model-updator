import type { ReactNode } from "react";
import { MODEL_CATEGORIES, type ModelCategory } from "@/lib/categorize";

interface CategoryStyle {
  label: string;
  color: string;
  icon: ReactNode;
}

const STYLES: Record<ModelCategory, CategoryStyle> = {
  Chat: { label: "Chat", color: "#6F8DFF", icon: <path d="M4 5h16v11H10l-5 4v-4H4z" /> },
  "Tool Calling": {
    label: "Tool calling",
    color: "#FF9F45",
    icon: <path d="M14 6a4 4 0 0 1 5 5l-9 9-4-4 9-9z" />,
  },
  Image: {
    label: "Image",
    color: "#FF86BF",
    icon: <path d="M4 4h16v16H4zM4 16l5-5 5 5 2-2 4 4" />,
  },
  "Vision/OCR": {
    label: "Vision",
    color: "#3CC4F5",
    icon: (
      <>
        <path d="M2 12s4-7 10-7 10 7 10 7-4 7-10 7S2 12 2 12z" />
        <circle cx="12" cy="12" r="3" />
      </>
    ),
  },
  TTS: {
    label: "Text to speech",
    color: "#6BD968",
    icon: <path d="M4 9v6h4l5 4V5L8 9zM17 9a4 4 0 0 1 0 6" />,
  },
  STT: {
    label: "Speech to text",
    color: "#B7D63A",
    icon: <path d="M9 4h6v9H9zM5 11a7 7 0 0 0 14 0M12 18v3" />,
  },
  Video: { label: "Video", color: "#FF7A66", icon: <path d="M3 6h12v12H3zM15 11l6-4v10l-6-4z" /> },
  Code: { label: "Code", color: "#2FD0B5", icon: <path d="M8 7l-5 5 5 5M16 7l5 5-5 5" /> },
  Office: { label: "Office", color: "#FFCB3D", icon: <path d="M6 3h9l4 4v14H6zM9 12h7M9 16h7" /> },
};

export const CATEGORY_NAMES: string[] = [...MODEL_CATEGORIES];

export function categoryStyle(category: string): CategoryStyle {
  return (
    STYLES[category as ModelCategory] ?? {
      label: category,
      color: "#AEB6D6",
      icon: <circle cx="12" cy="12" r="7" />,
    }
  );
}
