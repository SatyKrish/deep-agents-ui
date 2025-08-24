"use client";

import React, { useEffect, useMemo } from "react";
import { User, Bot } from "lucide-react";
import { SubAgentIndicator } from "../SubAgentIndicator/SubAgentIndicator";
import { ToolCallBox } from "../ToolCallBox/ToolCallBox";
import { MarkdownContent } from "../MarkdownContent/MarkdownContent";
import type { SubAgent, ToolCall } from "../../types/types";
import styles from "./ChatMessage.module.scss";
import { Message } from "@langchain/langgraph-sdk";
import { extractStringFromMessageContent } from "../../utils/utils";
import { extractArtifactsFromMessage, type Artifact, artifactId } from "@/lib/artifacts";
import { ArtifactCard } from "@/components/ArtifactCard";

interface ChatMessageProps {
  message: Message;
  toolCalls: ToolCall[];
  showAvatar: boolean;
  onSelectSubAgent: (subAgent: SubAgent) => void;
  selectedSubAgent: SubAgent | null;
  onArtifactExpand?: (a: Artifact) => void;
  toolArtifacts?: Artifact[];
}

export const ChatMessage = React.memo<ChatMessageProps>(
  ({ message, toolCalls, showAvatar, onSelectSubAgent, selectedSubAgent, onArtifactExpand, toolArtifacts }) => {
    const isUser = message.type === "human";
    const messageContent = extractStringFromMessageContent(message);
    const hasContent = messageContent && messageContent.trim() !== "";
    const hasToolCalls = toolCalls.length > 0;
    const subAgents = useMemo(() => {
      return toolCalls
        .filter((toolCall: ToolCall) => {
          const argsRec = ((): Record<string, unknown> => {
            const a = toolCall.args;
            if (a && typeof a === "object" && !Array.isArray(a)) return a as Record<string, unknown>;
            return {};
          })();
          return (
            toolCall.name === "task" &&
            argsRec["subagent_type"] &&
            argsRec["subagent_type"] !== "" &&
            argsRec["subagent_type"] !== null
          );
        })
        .map((toolCall: ToolCall) => {
          const argsRec = ((): Record<string, unknown> => {
            const a = toolCall.args;
            if (a && typeof a === "object" && !Array.isArray(a)) return a as Record<string, unknown>;
            return {};
          })();
          return {
            id: toolCall.id,
            name: toolCall.name,
            subAgentName: String(argsRec["subagent_type"] ?? ""),
            input: argsRec["description"],
            output: toolCall.result,
            status: toolCall.status,
          };
        });
    }, [toolCalls]);

    const subAgentsString = useMemo(() => {
      return JSON.stringify(subAgents);
    }, [subAgents]);

    useEffect(() => {
      if (
        subAgents.some(
          (subAgent: SubAgent) => subAgent.id === selectedSubAgent?.id,
        )
      ) {
        onSelectSubAgent(
          subAgents.find(
            (subAgent: SubAgent) => subAgent.id === selectedSubAgent?.id,
          )!,
        );
      }
  }, [selectedSubAgent, onSelectSubAgent, subAgentsString, subAgents]);

    const artifacts = useMemo(() => {
      if (isUser) return [] as Artifact[];
      const fromMessage = extractArtifactsFromMessage(message);
      const fromTools = Array.isArray(toolArtifacts) ? toolArtifacts : [];
      return [...fromMessage, ...fromTools];
    }, [isUser, message, toolArtifacts]);

    return (
      <div
        className={`${styles.message} ${isUser ? styles.user : styles.assistant}`}
      >
        <div
          className={`${styles.avatar} ${!showAvatar ? styles.avatarHidden : ""}`}
        >
          {showAvatar &&
            (isUser ? (
              <User className={styles.avatarIcon} />
            ) : (
              <Bot className={styles.avatarIcon} />
            ))}
        </div>
        <div className={styles.content}>
          {hasContent && (
            <div className={styles.bubble}>
              {isUser ? (
                <p className={styles.text}>{messageContent}</p>
              ) : (
                <MarkdownContent content={messageContent} />
              )}
            </div>
          )}
          {hasToolCalls && (
            <div className={styles.toolCalls}>
              {toolCalls.map((toolCall: ToolCall) => {
                if (toolCall.name === "task") return null;
                return <ToolCallBox key={toolCall.id} toolCall={toolCall} />;
              })}
            </div>
          )}
          {!isUser && artifacts.length > 0 && (
            <div className="mt-2 flex flex-col gap-2">
              {artifacts.map((a) => (
                <ArtifactCard key={artifactId(a)} a={a} onExpand={(aa) => onArtifactExpand?.(aa)} />
              ))}
            </div>
          )}
          {!isUser && subAgents.length > 0 && (
            <div className={styles.subAgents}>
              {subAgents.map((subAgent: SubAgent) => (
                <SubAgentIndicator
                  key={subAgent.id}
                  subAgent={subAgent}
                  onClick={() => onSelectSubAgent(subAgent)}
                />
              ))}
            </div>
          )}
        </div>
      </div>
    );
  },
);

ChatMessage.displayName = "ChatMessage";
