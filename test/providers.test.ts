import { test } from "node:test";
import assert from "node:assert/strict";
import { SarvamProvider } from "../src/providers/sarvam.js";
import { OpenAIProvider } from "../src/providers/openai.js";
import { ChatCompletionDelta, Provider, StreamCallbacks } from "../src/types.js";

function response(deltas: ChatCompletionDelta[]) {
  const chunks = deltas.map(delta => JSON.stringify({
    id: "stream", object: "chat.completion.chunk", created: 123, model: "sarvam-105b",
    choices: [{index: 0, delta, finish_reason: null}]
  }));
  const body = new ReadableStream({
    start(controller) {
      for (const chunk of [...chunks, "[DONE]"]) {
        controller.enqueue(new TextEncoder().encode(`data: ${chunk}\n\n`));
      }
      controller.close();
    }
  });
  return new Response(body, {headers: {"Content-Type": "text/event-stream"}});
}

const factories: Record<string, () => Provider> = {
  sarvam: () => new SarvamProvider({apiKey: "test-only"}),
  openai: () => new OpenAIProvider({apiKey: "test-only", model: "fixture"})
};

for (const [name, makeProvider] of Object.entries(factories)) {
  test(name + " assembles content and streamed tool arguments", async t => {
    t.mock.method(globalThis, "fetch", async () => response([
      {reasoning_content: "separate"},
      {content: "He"},
      {tool_calls: [{index: 0, id: "a", function: {name: "read_file"}}]},
      {tool_calls: [{index: 0, function: {arguments: '{"path":'}}]},
      {tool_calls: [{index: 0, function: {arguments: '"demo"}'}}]},
      {content: "llo"}
    ]));
    const deltas: ChatCompletionDelta[] = [];
    const done: Parameters<StreamCallbacks["onDone"]>[0][] = [];
    await makeProvider().chatStream([{role: "user", content: "test"}], [], {}, {
      onDelta: d => deltas.push(d), onError: e => assert.fail(e), onDone: d => done.push(d)
    });
    assert.equal(deltas.map(d => d.content).join(""), "Hello");
    if (name === "sarvam") assert.equal(deltas[0].reasoning_content, "separate");
    assert.deepEqual(done, [{content: "Hello", tool_calls: [
      {id: "a", name: "read_file", arguments: {path: "demo"}}
    ]}]);
  });

  test(name + " reports malformed arguments without dispatching a tool", async t => {
    t.mock.method(globalThis, "fetch", async () => response([
      {tool_calls: [{index: 0, id: "b", function: {name: "write_file", arguments: '{"path":'}}]}
    ]));
    const errors: Error[] = [];
    await makeProvider().chatStream([{role: "user", content: "test"}], [], {}, {
      onDelta() {}, onError: e => errors.push(e), onDone: () => assert.fail("unexpected dispatch")
    });
    assert.equal(errors.length, 1);
    assert.match(errors[0].message, /Invalid JSON arguments for write_file/);
  });
}
