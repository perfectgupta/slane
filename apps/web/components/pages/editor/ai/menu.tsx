/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

import React, { useEffect, useRef, useState } from "react";
import {
  AiStar1Outline,
  ChevronRightOutline,
  CornerRightDownOutline,
  RefreshOutline,
  WarningTriangleOutline,
} from "@makeplane/propel/icons";
// plane editor
import type { EditorRefApi } from "@plane/editor";
// plane ui
import { Tooltip } from "@makeplane/propel/components/tooltip";
// components
import { RichTextEditor } from "@/components/editor/rich-text";
// plane web services
import { AIService } from "@/services/ai.service";

const aiService = new AIService();

type Props = {
  editorRef: EditorRefApi | null;
  isOpen: boolean;
  onClose: () => void;
  workspaceId: string;
  workspaceSlug: string;
  pageTitle?: string;
};

const MENU_ITEMS: {
  icon: React.ComponentType<React.SVGProps<SVGSVGElement>>;
  key: AI_EDITOR_TASKS;
  label: string;
}[] = [
  {
    key: AI_EDITOR_TASKS.ASK_ANYTHING,
    icon: AiStar1Outline,
    label: "Ask Pi",
  },
];

const TONES_LIST = [
  {
    key: "default",
    label: "Default",
    casual_score: 5,
    formal_score: 5,
  },
  {
    key: "fix_grammar",
    label: "Fix Grammar",
    icon: Wand2,
    instruction: "Fix all spelling and grammar issues in the text, keeping the original tone.",
  },
  {
    key: "make_shorter",
    label: "Make Shorter",
    icon: ArrowDownToLine,
    instruction: "Make the text shorter and more direct.",
  },
  {
    key: "make_longer",
    label: "Make Longer",
    icon: ArrowUpFromLine,
    instruction: "Expand on the text and make it more detailed.",
  },
];

export function EditorAIMenu(props: Props) {
  const { editorRef, isOpen, onClose, workspaceId, workspaceSlug, pageTitle } = props;

  // States
  const [customPrompt, setCustomPrompt] = useState("");
  const [response, setResponse] = useState<string | undefined>(undefined);
  const [isGenerating, setIsGenerating] = useState(false);
  const [selectionContext, setSelectionContext] = useState<string>("");

  // Track last payload for regeneration
  const [lastTaskParams, setLastTaskParams] = useState<{
    task: string;
    prompt: string;
  } | null>(null);

  // Refs
  const overlayRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  // Initialize selection on open
  useEffect(() => {
    if (isOpen) {
      const text = editorRef?.getSelectedText() || "";
      setSelectionContext(text);
      setTimeout(() => inputRef.current?.focus(), 100);
    } else {
      setCustomPrompt("");
      setResponse(undefined);
      setIsGenerating(false);
      setLastTaskParams(null);
    }
  }, [isOpen, editorRef]);

  // Handle outside click and Escape key
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    if (isOpen) window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [isOpen, onClose]);

  // Core API Caller: EXCLUSIVELY uses createGptTask
  const callAIAssistant = async (instruction: string, contextString: string) => {
    if (!workspaceSlug) return;

    setIsGenerating(true);
    setResponse(undefined);
    setLastTaskParams({ task: instruction, prompt: contextString });

    try {
      // 1. Trigger the specific createGptTask endpoint
      const res = await aiService.createGptTask(workspaceSlug.toString(), {
        prompt: contextString || "",
        task: instruction,
      });

      // 2. Safely extract response (prefer HTML if your API returns it, fallback to raw response)
      const finalResponse = res.response_html || res.response;

      if (!finalResponse || finalResponse === "") {
        setToast({
          type: TOAST_TYPE.ERROR,
          title: "Error!",
          message: "No response could be generated. This may be due to insufficient context.",
        });
      } else {
        setResponse(finalResponse);
      }
    } catch (err: any) {
      const errorMsg =
        err?.status === 429
          ? err?.data?.error || "You have reached the maximum number of requests."
          : err?.data?.error || "Failed to generate AI response. Please try again.";

      setToast({
        type: TOAST_TYPE.ERROR,
        title: "AI Error",
        message: errorMsg,
      });
    } finally {
      setIsGenerating(false);
    }
  };

  // Helper: Get best available text context
  const getContextString = () => {
    const editorContent = (editorRef as any)?.getEditorText?.() || "";

    // Priority: Highlighted Text -> Full Editor Text -> Page Title
    return selectionContext || editorContent || (pageTitle ? `Document Title: ${pageTitle}` : "");
  };

  // Handle Quick Action Click
  const handleQuickAction = (instruction: string) => {
    const contextStr = getContextString();

    if (!contextStr.trim()) {
      setToast({
        type: TOAST_TYPE.ERROR,
        title: "Editor is empty",
        message: "Please write or select some text to use quick actions.",
      });
      return;
    }

    callAIAssistant(instruction, contextStr);
  };

  // Handle Custom Prompt Submit
  const handleCustomSubmit = (e?: React.FormEvent) => {
    e?.preventDefault();
    if (!customPrompt.trim()) return;

    callAIAssistant(customPrompt, getContextString());
  };

  // Handle Re-generate
  const handleRegenerate = () => {
    if (lastTaskParams) {
      callAIAssistant(lastTaskParams.task, lastTaskParams.prompt);
    }
  };

  // Handle Insertion
  // Handle Insertion
  const handleInsertText = (insertOnNextLine: boolean) => {
    if (!response) return;

    if (selectionContext) {
      // Replace or insert below specific highlighted text
      editorRef?.insertText(response, insertOnNextLine);
    } else {
      // If no text was highlighted, cleanly append to the bottom of the document
      editorRef?.insertAtBottom?.(response);
    }
    onClose();
  };

  if (!isOpen) return null;

  return (
    <div
      ref={overlayRef}
      className="bg-custom-backdrop/20 fixed inset-0 z-9999 flex items-center justify-center backdrop-blur-sm transition-opacity"
      onClick={(e) => {
        if (e.target === overlayRef.current) onClose();
      }}
    >
      <div
        className={cn("flex max-h-72 w-full", {
          "divide-x divide-subtle-1": activeTask,
        })}
      >
        <div className="w-[210px] flex-shrink-0 overflow-y-auto px-2 py-2.5 transition-all">
          {MENU_ITEMS.map((item) => {
            const isActiveTask = activeTask === item.key;

            return (
              <button
                key={item.key}
                type="button"
                className={cn(
                  "flex w-full items-center justify-between gap-2 truncate rounded-sm px-1 py-1.5 text-caption-sm-regular text-secondary transition-colors hover:bg-layer-1",
                  {
                    "bg-layer-1": isActiveTask,
                  }
                )}
                onClick={(e) => {
                  e.preventDefault();
                  e.stopPropagation();
                  handleClick(item.key);
                }}
              >
                <span className="flex flex-shrink-0 items-center gap-2 truncate">
                  <item.icon className="size-3 flex-shrink-0" />
                  {item.label}
                </span>
                <ChevronRightOutline
                  className={cn("pointer-events-none size-3 flex-shrink-0 opacity-0 transition-opacity", {
                    "pointer-events-auto opacity-100": isActiveTask,
                  })}
                />
              </button>
            );
          })}
        </div>
        <div
          ref={responseContainerRef}
          className={cn("w-0 flex-shrink-0 overflow-hidden transition-all", {
            "vertical-scrollbar scrollbar-sm w-[490px] overflow-auto": activeTask,
          })}
        >
          {activeTask === AI_EDITOR_TASKS.ASK_ANYTHING ? (
            <AskPiMenu
              handleInsertText={handleInsertText}
              handleRegenerate={handleRegenerate}
              isRegenerating={isRegenerating}
              response={response}
              workspaceSlug={workspaceSlug}
            />
          ) : (
            <>
              <div
                className={cn("flex items-center gap-3 px-4 py-3.5", {
                  "items-start": response,
                })}
              >
                <span className="grid size-7 flex-shrink-0 place-items-center rounded-full border border-subtle-1 text-secondary">
                  <AiStar1Outline className="size-3" />
                </span>
                {response ? (
                  <div>
                    <RichTextEditor
                      displayConfig={{
                        fontSize: "small-font",
                      }}
                      editable={false}
                      id="editor-ai-response"
                      initialValue={response}
                      containerClassName="!p-0 border-none"
                      editorClassName="!pl-0"
                      workspaceId={workspaceId}
                      workspaceSlug={workspaceSlug}
                    />
                    <div className="mt-3 flex items-center gap-4">
                      <button
                        type="button"
                        className="rounded-sm p-1 text-body-xs-medium text-tertiary outline-none hover:bg-layer-1"
                        onClick={() => handleInsertText(false)}
                      >
                        Replace selection
                      </button>
                      <Tooltip label="Add to next line">
                        <button
                          type="button"
                          className="grid size-6 flex-shrink-0 place-items-center rounded-sm outline-none hover:bg-layer-1"
                          onClick={() => handleInsertText(true)}
                        >
                          <CornerRightDownOutline className="size-4 text-tertiary" />
                        </button>
                      </Tooltip>
                      <Tooltip label="Re-generate response">
                        <button
                          type="button"
                          className="grid size-6 flex-shrink-0 place-items-center rounded-sm outline-none hover:bg-layer-1"
                          onClick={(e) => {
                            e.preventDefault();
                            e.stopPropagation();
                            handleRegenerate();
                          }}
                          disabled={isRegenerating}
                        >
                          <RefreshOutline
                            className={cn("size-4 text-tertiary", {
                              "animate-spin": isRegenerating,
                            })}
                          />
                        </button>
                      </Tooltip>
                    </div>
                  </div>
                ) : (
                  <p className="text-body-xs-regular text-secondary">
                    {activeTask ? LOADING_TEXTS[activeTask] : "Pi is writing"}...
                  </p>
                )}
              </div>
              <div className="sticky bottom-0 flex w-full items-center gap-2 bg-surface-1 py-2 pl-[54.8px]">
                {TONES_LIST.map((tone) => (
                  <button
                    key={action.key}
                    type="button"
                    className={cn(
                      "rounded-sm bg-layer-1 p-1 text-caption-sm-medium text-secondary transition-colors outline-none",
                      {
                        "bg-accent-primary/20 text-accent-primary": tone.key === "default",
                      }
                    )}
                    onClick={(e) => {
                      e.preventDefault();
                      e.stopPropagation();
                      handleToneChange(tone.key);
                    }}
                  >
                    <span className="flex size-8 items-center justify-center rounded-md bg-layer-1 text-secondary">
                      <action.icon className="size-4" />
                    </span>
                    <span className="text-13 font-medium text-primary">{action.label}</span>
                  </button>
                ))}
              </div>
            </div>
          )}

          {/* Loading State */}
          {isGenerating && (
            <div className="flex flex-col items-center justify-center py-10 text-secondary">
              <RefreshCcw className="mb-3 size-6 animate-spin text-accent-primary" />
              <p className="text-13 font-medium text-primary">Pi is writing...</p>
            </div>
          )}

          {/* Response State */}
          {response && !isGenerating && (
            <div className="animate-in fade-in slide-in-from-bottom-2 duration-200">
              <div className="rounded-lg border border-subtle bg-surface-2 p-4">
                <span className="mb-2 flex items-center gap-1.5 text-11 font-medium tracking-wide text-accent-primary uppercase">
                  <Sparkles className="size-3.5" />
                  Response
                </span>
                <div className="text-13">
                  <RichTextEditor
                    displayConfig={{ fontSize: "small-font" }}
                    editable={false}
                    id="editor-ai-response"
                    initialValue={response}
                    containerClassName="!p-0 border-none bg-transparent"
                    editorClassName="!pl-0"
                    workspaceId={workspaceId}
                    workspaceSlug={workspaceSlug}
                  />
                </div>
              </div>

              {/* Insertion Actions */}
              <div className="mt-4 flex items-center justify-end gap-3">
                <Button variant="primary" size="sm" onClick={handleRegenerate}>
                  <RefreshCcw className="mr-1.5 size-3.5" />
                  Regenerate
                </Button>
                {selectionContext && (
                  <Button variant="primary" size="sm" onClick={() => handleInsertText(false)}>
                    Replace selection
                  </Button>
                )}
                <Button variant="primary" size="sm" onClick={() => handleInsertText(true)}>
                  <CornerDownRight className="mr-1.5 size-3.5" />
                  {selectionContext ? "Insert below" : "Insert at bottom"}
                </Button>
              </div>
            </div>
          )}
        </div>
      </div>
      {activeTask && (
        <div className="flex items-center gap-2 rounded-b-md border-t border-subtle bg-surface-2 px-4 py-2 text-tertiary">
          <span className="grid size-4 flex-shrink-0 place-items-center">
            <WarningTriangleOutline className="size-3" />
          </span>
          <p className="flex-shrink-0 text-caption-sm-medium">
            By using this feature, you consent to sharing the message with a 3rd party service.
          </p>
        </div>
      </div>
    </div>
  );
}
