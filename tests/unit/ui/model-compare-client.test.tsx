// @vitest-environment jsdom
import React from "react";
import { act } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, describe, expect, it, vi } from "vitest";

const { default: ModelCompareClient } =
  await import("../../../src/app/(dashboard)/dashboard/model-compare/ModelCompareClient");

const MODELS = {
  data: [
    { id: "github/gpt-4o", owned_by: "github" },
    { id: "smart", owned_by: "combo" },
    { id: "auto/best-coding", owned_by: "combo" },
    ...Array.from({ length: 9 }, (_, i) => ({ id: `provider/model-${i}`, owned_by: "provider" })),
  ],
};

const containers: Array<{ root: ReturnType<typeof createRoot>; el: HTMLDivElement }> = [];

function json(status: number, body: unknown): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json" },
  });
}

function stubFetch(compareResponse?: () => Response) {
  const fetchMock = vi.fn(async (input: RequestInfo | URL) => {
    const url = String(input);
    if (url.endsWith("/v1/models")) return json(200, MODELS);
    if (url.endsWith("/api/playground/compare")) {
      return compareResponse ? compareResponse() : json(200, { results: [] });
    }
    return json(404, {});
  });
  vi.stubGlobal("fetch", fetchMock as unknown as typeof fetch);
  return fetchMock;
}

async function renderClient(): Promise<HTMLDivElement> {
  const el = document.createElement("div");
  document.body.appendChild(el);
  const root = createRoot(el);
  await act(async () => {
    root.render(<ModelCompareClient />);
  });
  await act(async () => {
    await new Promise((r) => setTimeout(r, 0));
  });
  containers.push({ root, el });
  return el;
}

function setValue(el: HTMLTextAreaElement | HTMLInputElement, value: string) {
  const proto =
    el instanceof HTMLTextAreaElement
      ? window.HTMLTextAreaElement.prototype
      : window.HTMLInputElement.prototype;
  Object.getOwnPropertyDescriptor(proto, "value")?.set?.call(el, value);
  el.dispatchEvent(new Event("input", { bubbles: true }));
}

function checkbox(el: HTMLElement, model: string): HTMLInputElement {
  const input = el.querySelector(`input[type='checkbox'][value='${model}']`);
  if (!input) throw new Error(`no checkbox for ${model}`);
  return input as HTMLInputElement;
}

function button(el: HTMLElement, name: RegExp): HTMLButtonElement {
  const found = [...el.querySelectorAll("button")].find((b) => name.test(b.textContent ?? ""));
  if (!found) throw new Error(`no button ${name}`);
  return found as HTMLButtonElement;
}

afterEach(() => {
  for (const { root, el } of containers) {
    act(() => root.unmount());
    el.remove();
  }
  containers.length = 0;
  vi.unstubAllGlobals();
});

describe("ModelCompareClient", () => {
  it("lists combos before plain models", async () => {
    stubFetch();
    const el = await renderClient();
    const ids = [...el.querySelectorAll("input[type='checkbox']")].map(
      (i) => (i as HTMLInputElement).value
    );
    expect(ids.slice(0, 2)).toEqual(["auto/best-coding", "smart"]);
    expect(ids).toContain("github/gpt-4o");
    expect(ids.indexOf("github/gpt-4o")).toBeGreaterThan(1);
  });

  it("filters the model list by the typed text", async () => {
    stubFetch();
    const el = await renderClient();
    const filter = el.querySelector("input[type='search']") as HTMLInputElement;
    await act(async () => setValue(filter, "gpt-4o"));
    const label = checkbox(el, "github/gpt-4o").closest("label") as HTMLElement;
    const other = checkbox(el, "smart").closest("label") as HTMLElement;
    expect(label.hidden).toBe(false);
    expect(other.hidden).toBe(true);
  });

  it("asks for a prompt and does not call compare without one", async () => {
    const fetchMock = stubFetch();
    const el = await renderClient();
    await act(async () => checkbox(el, "smart").click());
    await act(async () => button(el, /^Run/).click());
    expect(el.textContent).toContain("Enter a prompt.");
    expect(fetchMock.mock.calls.some(([u]) => String(u).endsWith("/api/playground/compare"))).toBe(
      false
    );
  });

  it("asks for a model and does not call compare without one", async () => {
    const fetchMock = stubFetch();
    const el = await renderClient();
    await act(async () => setValue(el.querySelector("textarea") as HTMLTextAreaElement, "hello"));
    await act(async () => button(el, /^Run/).click());
    expect(el.textContent).toContain("Select at least one model.");
    expect(fetchMock.mock.calls.some(([u]) => String(u).endsWith("/api/playground/compare"))).toBe(
      false
    );
  });

  it("posts the selected models and shows each result with the answering model", async () => {
    const fetchMock = stubFetch(() =>
      json(200, {
        results: [
          {
            model: "smart",
            ok: true,
            output: "answer from smart",
            resolvedModel: "gemini-2.5-flash",
            latencyMs: 1234,
            usage: { prompt_tokens: 10, completion_tokens: 20, total_tokens: 30 },
          },
          { model: "github/gpt-4o", ok: false, error: "upstream 429: slow down", latencyMs: 50 },
        ],
      })
    );
    const el = await renderClient();
    await act(async () => checkbox(el, "smart").click());
    await act(async () => checkbox(el, "github/gpt-4o").click());
    await act(async () => setValue(el.querySelector("textarea") as HTMLTextAreaElement, "hello"));
    await act(async () => button(el, /^Run/).click());
    await act(async () => {
      await new Promise((r) => setTimeout(r, 0));
    });

    const call = fetchMock.mock.calls.find(([u]) => String(u).endsWith("/api/playground/compare"));
    expect(call).toBeDefined();
    const body = JSON.parse(String((call?.[1] as RequestInit).body));
    expect(body.prompt).toBe("hello");
    expect(body.models).toEqual(expect.arrayContaining(["smart", "github/gpt-4o"]));
    expect(body.models).toHaveLength(2);

    expect(el.textContent).toContain("answer from smart");
    expect(el.textContent).toContain("answered by gemini-2.5-flash");
    expect(el.textContent).toContain("10 in / 20 out");
    expect(el.textContent).toContain("upstream 429: slow down");
  });

  it("allows at most 8 models", async () => {
    stubFetch();
    const el = await renderClient();
    for (let i = 0; i < 9; i++) {
      await act(async () => checkbox(el, `provider/model-${i}`).click());
    }
    const checked = el.querySelectorAll("input[type='checkbox']:checked");
    expect(checked).toHaveLength(8);
    expect(checkbox(el, "provider/model-8").checked).toBe(false);
  });

  it("shows a message when the model list cannot be loaded", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () =>
        json(401, { error: { message: "Authentication required" } })
      ) as unknown as typeof fetch
    );
    const el = await renderClient();
    expect(el.textContent).toContain("Could not load models");
  });
});
