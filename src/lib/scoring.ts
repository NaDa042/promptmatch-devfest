import {
  AutoProcessor,
  AutoTokenizer,
  CLIPTextModelWithProjection,
  CLIPVisionModelWithProjection,
  RawImage,
  env,
} from "@huggingface/transformers";
import type { JudgingData } from "./types";

const MODEL_ID = "Xenova/clip-vit-base-patch32";
env.allowLocalModels = false;
env.useBrowserCache = true;

type TensorLike = { data: Float32Array | number[] };
type ClipRuntime = {
  processor: any;
  tokenizer: any;
  vision: any;
  text: any;
};
let runtimePromise: Promise<ClipRuntime> | null = null;
const imageEmbeddingCache = new Map<string, number[]>();
const referenceCache = new Map<string, { weak: number; strong: number }>();

export async function loadClip(onProgress?: (message: string) => void): Promise<ClipRuntime> {
  if (!runtimePromise) {
    runtimePromise = (async () => {
      onProgress?.("Loading CLIP tokenizer and image processor...");
      const [processor, tokenizer] = await Promise.all([
        AutoProcessor.from_pretrained(MODEL_ID, {
          progress_callback: (event: any) => {
            if (event?.status === "progress") onProgress?.(`Loading image processor: ${Math.round(event.progress || 0)}%`);
          },
        } as any),
        AutoTokenizer.from_pretrained(MODEL_ID, {
          progress_callback: (event: any) => {
            if (event?.status === "progress") onProgress?.(`Loading tokenizer: ${Math.round(event.progress || 0)}%`);
          },
        } as any),
      ]);
      onProgress?.("Downloading quantized CLIP model weights...");
      const modelOptions = {
        device: "wasm",
        dtype: "q8",
        progress_callback: (event: any) => {
          if (event?.status === "progress") onProgress?.(`Loading CLIP weights: ${Math.round(event.progress || 0)}%`);
        },
      };
      const [vision, text] = await Promise.all([
        CLIPVisionModelWithProjection.from_pretrained(MODEL_ID, modelOptions as any),
        CLIPTextModelWithProjection.from_pretrained(MODEL_ID, modelOptions as any),
      ]);
      onProgress?.("CLIP is ready on this device");
      return { processor, tokenizer, vision, text };
    })().catch((error) => {
      runtimePromise = null;
      throw error;
    });
  }
  return runtimePromise;
}

function toVector(tensor: TensorLike | undefined): number[] {
  if (!tensor?.data) throw new Error("CLIP did not return an embedding tensor.");
  return Array.from(tensor.data);
}

function cosine(a: number[], b: number[]) {
  if (a.length !== b.length || !a.length) throw new Error("CLIP embedding dimensions do not match.");
  let dot = 0, normA = 0, normB = 0;
  for (let i = 0; i < a.length; i++) {
    dot += a[i] * b[i];
    normA += a[i] * a[i];
    normB += b[i] * b[i];
  }
  if (!normA || !normB) throw new Error("CLIP returned an empty embedding.");
  return dot / (Math.sqrt(normA) * Math.sqrt(normB));
}

async function imageEmbedding(imageUrl: string, runtime: ClipRuntime) {
  const cached = imageEmbeddingCache.get(imageUrl);
  if (cached) return cached;
  const image = await RawImage.read(imageUrl);
  const inputs = await runtime.processor(image);
  const output = await runtime.vision(inputs);
  const embedding = toVector(output.image_embeds);
  imageEmbeddingCache.set(imageUrl, embedding);
  return embedding;
}

async function textEmbedding(prompt: string, runtime: ClipRuntime) {
  const inputs = runtime.tokenizer(prompt, { padding: true, truncation: true });
  const output = await runtime.text(inputs);
  return toVector(output.text_embeds);
}

/**
 * Computes an independent cosine similarity between the challenge image embedding
 * and this prompt's text embedding. It does not use a softmax over player prompts.
 * The weak/strong descriptions calibrate that raw similarity into a game score.
 */
export async function scoreWithClip(imageUrl: string, prompt: string, judging: JudgingData) {
  const runtime = await loadClip();
  const image = await imageEmbedding(imageUrl, runtime);
  const candidate = await textEmbedding(prompt, runtime);
  const candidateSimilarity = cosine(image, candidate);
  const cacheKey = `${imageUrl}::${judging.weak_description}::${judging.strong_description}`;
  let calibration = referenceCache.get(cacheKey);
  if (!calibration) {
    const [weak, strong] = await Promise.all([
      textEmbedding(judging.weak_description, runtime),
      textEmbedding(judging.strong_description, runtime),
    ]);
    calibration = { weak: cosine(image, weak), strong: cosine(image, strong) };
    referenceCache.set(cacheKey, calibration);
  }
  const range = calibration.strong - calibration.weak;
  if (Math.abs(range) < 0.005) {
    throw new Error("The weak and strong calibration descriptions are too similar. Review this challenge's judging metadata.");
  }
  return Math.round(Math.max(0, Math.min(100, ((candidateSimilarity - calibration.weak) / range) * 100)));
}

const NEGATIONS = /\b(no|not|without|never|isn't|aren't|doesn't|don't)\b/i;
function hasFeature(prompt: string, terms: string[]) {
  const normalized = prompt.toLowerCase().normalize("NFKD").replace(/[^\p{L}\p{N}\s'-]/gu, " ");
  return terms.some((term) => {
    const escaped = term.toLowerCase().replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    const match = new RegExp(`\\b${escaped}\\b`, "i").exec(normalized);
    if (!match) return false;
    const before = normalized.slice(Math.max(0, match.index - 18), match.index);
    return !NEGATIONS.test(before);
  });
}

export function scoreDetails(prompt: string, judging: JudgingData) {
  const breakdown: Record<string, boolean> = {};
  let earned = 0, total = 0;
  for (const feature of judging.features) {
    const found = hasFeature(prompt, feature.terms);
    breakdown[feature.label] = found;
    total += feature.weight;
    if (found) earned += feature.weight;
  }
  return { score: total ? Math.round((earned / total) * 100) : 0, breakdown };
}

export function combineScores(clip: number, details: number) {
  return Math.round(clip * 0.7 + details * 0.3);
}
