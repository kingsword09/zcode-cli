import { runTui } from "../../../packages/zcode-tui/src/index.ts";

const mode = process.env.ZCODE_TEST_CLIPBOARD_MODE;
const image = { dataUrl: "data:image/png;base64,aW1hZ2U=", mediaType: "image/png" };

await runTui({
  initialModel: "scenario/model",
  workspaceDirectory: process.cwd(),
  loadSessionTranscript: async () => [],
  readClipboardImage: mode === "unavailable"
    ? undefined
    : async () => mode === "image" ? image : undefined,
  readClipboardText: mode === "unavailable" ? undefined : async () => "Clipboard text",
  submitPrompt: async (input) => {
    if (typeof input === "object" && input !== null && "attachments" in input) {
      if (!("text" in input) || input.text !== "Inspect image") {
        throw new Error("Clipboard image was not submitted with the expected prompt");
      }
      if (JSON.stringify(input.attachments) !== JSON.stringify([
        { type: "image", content: image.dataUrl, mediaType: image.mediaType }
      ])) {
        throw new Error("Clipboard image attachment was not preserved");
      }
      return { response: "Sent: Inspect image with clipboard image" };
    }
    return { response: `Sent: ${String(input)}` };
  }
});
