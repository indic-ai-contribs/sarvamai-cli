import { randomUUID } from "node:crypto";
import { StreamCallbacks, ToolCallParsed } from "../types.js";

type Fragment = { id?: string; name?: string; args: string };

// Validate every call before handing any of them to the executor.
export function finishStream(content: string, calls: Record<number, Fragment>, cb: StreamCallbacks): void {
  const tool_calls: ToolCallParsed[] = [];
  for (const call of Object.values(calls)) {
    if (!call.name) {
      cb.onError(new Error("Missing tool name in streamed response"));
      return;
    }
    let args;
    try {
      args = JSON.parse(call.args || "{}");
    } catch {
      cb.onError(new Error(`Invalid JSON arguments for ${call.name}`));
      return;
    }
    if (args === null || typeof args !== "object" || Array.isArray(args)) {
      cb.onError(new Error(`Expected an argument object for ${call.name}`));
      return;
    }
    tool_calls.push({id: call.id ?? `call_${randomUUID()}`, name: call.name, arguments: args});
  }
  cb.onDone({content, tool_calls});
}
