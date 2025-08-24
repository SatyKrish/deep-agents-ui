import { Message } from "@langchain/langgraph-sdk";

export function extractStringFromMessageContent(message: Message): string {
  return typeof message.content === "string"
    ? message.content
    : Array.isArray(message.content)
      ? message.content
          .filter((c: string | { type?: string; text?: string }) =>
            typeof c === "string" ? true : c.type === "text",
          )
          .map((c: string | { type?: string; text?: string }) =>
            typeof c === "string" ? c : c.text || "",
          )
          .join("")
      : "";
}
