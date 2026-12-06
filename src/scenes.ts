/**
 * Apple Home scenes, through HomeClaw. Listing is cheap; triggering runs the
 * scene exactly as the Home app would. Nothing here creates, edits or deletes
 * a scene.
 */
import { runCli, type Runner } from "./homeclaw.js";

export type Scene = { id: string; name: string };

export function parseScenes(output: string): Scene[] {
  const raw = JSON.parse(output);
  if (!Array.isArray(raw)) throw new Error("homeclaw-cli scenes: unexpected output");
  return raw
    .filter((s: any) => typeof s?.id === "string" && typeof s?.name === "string" && s.name.trim() !== "")
    .map((s: any) => ({ id: s.id, name: s.name }))
    .sort((a: Scene, b: Scene) => a.name.localeCompare(b.name));
}

/** Which icon a scene gets, by its name. */
export function sceneLook(name: string | undefined): "productive" | "reading" | "moonlight" | "aurora" | "scene" {
  const n = (name ?? "").toLowerCase();
  if (n.includes("product")) return "productive";
  if (n.includes("read")) return "reading";
  if (n.includes("moon")) return "moonlight";
  if (n.includes("aurora") || n.includes("northern")) return "aurora";
  return "scene";
}

export function sceneApi(run: Runner = runCli) {
  return {
    async list(): Promise<Scene[]> {
      return parseScenes(await run(["scenes", "--json"]));
    },
    /** Trigger by id (or name). Rejects if HomeClaw says no. */
    async trigger(scene: string): Promise<void> {
      await run(["trigger", scene, "--json"]);
    },
  };
}
