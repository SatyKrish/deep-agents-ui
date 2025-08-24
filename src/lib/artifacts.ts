import { z } from "zod";
import type { Message } from "@langchain/langgraph-sdk";

/**
 * Inline artifact payload.
 */
export const ArtifactInlineSchema = z
  .object({
    spec: z.unknown().optional(),
    data: z.unknown().optional(),
    language: z.string().optional(),
    text: z.string().optional(),
  })
  .passthrough();
export type ArtifactInline = z.infer<typeof ArtifactInlineSchema>;

/**
 * Referenced artifact payload (e.g., remote URI or file reference).
 */
export const ArtifactRefSchema = z
  .object({
    // Allow any string (URLs, data URIs, file paths, etc.)
    uri: z.string(),
    bytes: z.number().int().nonnegative().optional(),
    checksum: z.string().optional(),
    preview_uri: z.string().optional(),
    spec: z.unknown().optional(),
  })
  .passthrough();
export type ArtifactRef = z.infer<typeof ArtifactRefSchema>;

/** Limits or truncation information for large artifacts. */
export const ArtifactLimitsSchema = z
  .object({
    truncated: z.boolean().optional(),
    row_cap: z.number().int().nonnegative().optional(),
    note: z.string().optional(),
  })
  .passthrough();
export type ArtifactLimits = z.infer<typeof ArtifactLimitsSchema>;

/** Main artifact schema. */
export const ArtifactSchema = z
  .object({
    type: z.enum(["chart.vegaLite", "table.json", "code"]),
    title: z.string().optional(),
    inline: ArtifactInlineSchema.optional(),
    ref: ArtifactRefSchema.optional(),
    limits: ArtifactLimitsSchema.optional(),
  })
  .passthrough();
export type Artifact = z.infer<typeof ArtifactSchema>;

/** Safely parse a single artifact; returns null on invalid. */
export function safeParseArtifact(input: unknown): Artifact | null {
  const parsed = ArtifactSchema.safeParse(input);
  return parsed.success ? parsed.data : null;
}

/** Safely parse a list of artifacts; ignores invalid items. */
export function safeParseArtifactArray(input: unknown): Artifact[] {
  if (Array.isArray(input)) {
    return input
      .map((item) => safeParseArtifact(item))
      .filter((x): x is Artifact => Boolean(x));
  }
  const one = safeParseArtifact(input);
  return one ? [one] : [];
}

/** Get concatenated text from a LangGraph message's content. */
function getTextFromMessageContent(message: Message): string {
  const c = (message as { content?: unknown }).content;
  if (typeof c === "string") return c;
  if (Array.isArray(c)) {
    try {
      return c
        .map((block) => {
          if (
            block &&
            typeof block === "object" &&
            "type" in block &&
            (block as { type?: unknown }).type === "text"
          ) {
            const t = (block as { text?: unknown }).text;
            return typeof t === "string" ? t : "";
          }
          return "";
        })
        .join("");
    } catch {
      return "";
    }
  }
  return "";
}

/**
 * Attempt to extract a JSON object containing an `artifact` field from a
 * fenced code block (```json ... ```). Returns parsed Artifact[] or [].
 */
function extractArtifactsFromFencedJSON(text: string): Artifact[] {
  const out: Artifact[] = [];
  if (!text) return out;

  // Find fenced blocks labeled json (case-insensitive), or any fenced block and then try JSON.
  const fence = /```(?:json)?\s*([\s\S]*?)```/gi;
  let match: RegExpExecArray | null;

  // Prefer the first block that contains an `artifact` field to avoid ambiguity.
  while ((match = fence.exec(text)) !== null) {
    const jsonCandidate = match[1]?.trim();
    if (!jsonCandidate) continue;
    if (!/"artifact"\s*:\s*/i.test(jsonCandidate)) continue;

    try {
      const parsed = JSON.parse(jsonCandidate) as unknown;
      if (
        parsed &&
        typeof parsed === "object" &&
        "artifact" in (parsed as Record<string, unknown>)
      ) {
        const val = (parsed as Record<string, unknown>).artifact as unknown;
        const artifacts = safeParseArtifactArray(val);
        if (artifacts.length > 0) {
          out.push(...artifacts);
          break; // single block per spec
        }
      }
    } catch {
      // ignore malformed JSON blocks
    }
  }

  return out;
}

/**
 * Extract artifacts from a single LangGraph message.
 * 1) If `message.artifact` exists, parse and return.
 * 2) Also scan message content for a single fenced JSON block containing { "artifact": { ... } }.
 */
export function extractArtifactsFromMessage(message: Message): Artifact[] {
  const results: Artifact[] = [];

  // 1) Prefer message.artifact (e.g., ToolMessage.artifact)
  const maybeArtifact = (message as unknown as { artifact?: unknown }).artifact;
  if (typeof maybeArtifact !== "undefined") {
    results.push(...safeParseArtifactArray(maybeArtifact));
  }

  // 2) Fallback: fenced JSON in textual content
  const text = getTextFromMessageContent(message);
  if (text) {
    const fromFences = extractArtifactsFromFencedJSON(text);
    if (fromFences.length > 0) {
      results.push(...fromFences);
    }
  }

  return results;
}

/** Flatten artifacts across a list of messages. */
export function extractArtifacts(messages: Message[]): Artifact[] {
  return messages.flatMap((m) => extractArtifactsFromMessage(m));
}

// Create a stable string for hashing by sorting object keys recursively.
function stableStringify(value: unknown): string {
  const seen = new WeakSet<object>();
  const helper = (v: unknown): unknown => {
    if (v === null || typeof v !== "object") return v;
    if (seen.has(v as object)) return "[Circular]";
    seen.add(v as object);
    if (Array.isArray(v)) return v.map((x) => helper(x));
    const obj = v as Record<string, unknown>;
    return Object.keys(obj)
      .sort()
      .reduce<Record<string, unknown>>((acc, k) => {
        acc[k] = helper(obj[k]);
        return acc;
      }, {});
  };
  try {
    return JSON.stringify(helper(value));
  } catch {
    try {
      return JSON.stringify(value);
    } catch {
      return String(value);
    }
  }
}

/** Deterministic id for an artifact to support deep-linking. */
export function artifactId(a: Artifact): string {
  const payload = { type: a.type, title: a.title, inline: a.inline, ref: a.ref, limits: a.limits };
  const str = stableStringify(payload);
  // djb2 hash
  let hash = 5381;
  for (let i = 0; i < str.length; i++) {
    hash = (hash * 33) ^ str.charCodeAt(i);
  }
  // make positive and base36
  return `art_${(hash >>> 0).toString(36)}`;
}
