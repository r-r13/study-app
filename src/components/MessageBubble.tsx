import { MarkdownMessage } from "./MarkdownMessage";
import type { ChatMessage } from "../types";

interface MessageBubbleProps {
  message: ChatMessage;
  showModel?: boolean;
}

export function MessageBubble({ message, showModel }: MessageBubbleProps) {
  const { role, content, meta } = message;
  const side = role === "user" ? "user" : "tutor";
  return (
    <div className={`message-row ${side}-row`}>
      <div className={`message-bubble ${side}-bubble`}>
        {role === "tutor" && meta && (
          <div className="msg-meta-bar">
            {meta.difficulty && (
              <span className={`meta-pill diff-${meta.difficulty}`}>
                {meta.difficulty}
              </span>
            )}
            {meta.questionType && (
              <span className="meta-pill type-pill">{meta.questionType}</span>
            )}
            {meta.outcome && meta.outcome !== "intro" && (
              <span className={`meta-pill outcome-${meta.outcome}`}>
                {meta.outcome}
              </span>
            )}
            {meta.model && showModel && (
              <span className="meta-model">{meta.model}</span>
            )}
          </div>
        )}
        <MarkdownMessage content={content} />
      </div>
    </div>
  );
}
