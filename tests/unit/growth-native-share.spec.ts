import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "@playwright/test";
import ts from "typescript";

const component = readFileSync("src/components/article/CanonicalScholarshipShare.tsx", "utf8");
const compiled = ts.transpileModule(component, {
  fileName: "CanonicalScholarshipShare.tsx",
  compilerOptions: { module: ts.ModuleKind.CommonJS, jsx: ts.JsxEmit.ReactJSX, target: ts.ScriptTarget.ES2022 },
}).outputText;

const canonical = "https://providia.app/opportunities/example";
type Payload = { url: string };
type Platform = {
  share?: (payload: Payload) => void | Promise<void>;
  canShare?: (payload: Payload) => boolean;
  clipboard?: { writeText: (text: string) => void | Promise<void> };
};
type TestNode = {
  type: string;
  props: {
    children?: unknown;
    role?: string;
    id?: string;
    htmlFor?: string;
    readOnly?: boolean;
    value?: string;
    onClick?: () => Promise<void>;
    onFocus?: (event: { currentTarget: { select(): void } }) => void;
  };
};
type Component = (props: Payload) => TestNode;
const isNode = (value: unknown): value is TestNode => typeof value === "object" && value !== null && "type" in value && "props" in value;

function render(nav?: Platform, server = false) {
  let status = "";
  const calls: string[] = [];
  const node = (type: string, props: TestNode["props"]): TestNode => ({ type, props });
  const react = {
    useId: () => "canonical-input",
    useRef: (current: boolean) => ({ current }),
    useState: () => [status, (next: string) => { status = next; calls.push(next); }],
    useSyncExternalStore: (_subscribe: unknown, browser: () => boolean, ssr: () => boolean) => server ? ssr() : browser(),
  };
  const mod: { exports: { CanonicalScholarshipShare?: Component } } = { exports: {} };
  new Function("require", "module", "exports", "navigator", compiled)(
    (name: string) => name === "react" ? react : { jsx: node, jsxs: node }, mod, mod.exports, nav,
  );
  assert.ok(mod.exports.CanonicalScholarshipShare);
  const tree = mod.exports.CanonicalScholarshipShare({ url: canonical });
  const flatten = (x: unknown): TestNode[] => isNode(x) ? [x, ...[x.props.children].flat().flatMap(flatten)] : [];
  const nodes = flatten(tree);
  const input = nodes.find((item) => item.type === "input");
  const summary = nodes.find((item) => item.type === "summary");
  const label = nodes.find((item) => item.type === "label");
  assert.ok(input && summary && label);
  const button = (name: string) => nodes.find((item) => item.type === "button" && item.props.children === name);
  const press = (name: string) => {
    const action = button(name)?.props.onClick;
    assert.ok(action, `missing action: ${name}`);
    return action();
  };
  return { tree, calls, input, summary, label, button, press, status: () => status, live: nodes.find((item) => item.props.role === "status") };
}

test("share disclosure leaves a labelled canonical input without JS", () => {
  const dom = render(undefined, true);
  assert.equal(dom.tree.type, "details");
  assert.equal(dom.summary.props.children, "Share this scholarship");
  assert.equal(dom.label.props.htmlFor, dom.input.props.id);
  assert.equal(dom.input.props.readOnly, true);
  assert.equal(dom.input.props.value, canonical);
  assert.ok(dom.live);
  assert.equal(dom.button("Share with your apps"), undefined);
  assert.equal(dom.button("Copy link"), undefined);
});

test("native click sends only the canonical URL before yielding and does not claim delivery", async () => {
  const handoffs: Payload[] = [];
  const nav: Platform = {
    canShare: ({ url }) => url === canonical,
    share(payload) { assert.equal(this, nav); handoffs.push(payload); return Promise.resolve(); },
  };
  const dom = render(nav);
  const opened = dom.press("Share with your apps");
  assert.deepEqual(handoffs, [{ url: canonical }]);
  await opened;
  assert.deepEqual(dom.calls, [""]);
});

test("duplicate taps while a native share is pending cause one handoff", async () => {
  let finish: () => void = () => assert.fail("native share was not called");
  let count = 0;
  const dom = render({ share: () => { count += 1; return new Promise<void>((resolve) => { finish = resolve; }); } });
  const opened = dom.press("Share with your apps");
  await dom.press("Share with your apps");
  assert.equal(count, 1);
  finish();
  await opened;
});

test("unavailable native sharing leaves copy using the same URL", async () => {
  let copied: string | undefined;
  const dom = render({ share: () => assert.fail("permission denied"), canShare: () => false, clipboard: { writeText: (text) => { copied = text; } } });
  assert.equal(dom.button("Share with your apps"), undefined);
  await dom.press("Copy link");
  assert.equal(copied, canonical);
  assert.equal(dom.status(), "Link copied.");
});

test("cancellation and clipboard rejection leave the share input usable", async () => {
  const dom = render({ share: async () => { throw new Error("AbortError"); }, clipboard: { writeText: async () => { throw new Error("Denied"); } } });
  await dom.press("Share with your apps");
  assert.match(dom.status(), /did not complete/);
  await dom.press("Copy link");
  assert.match(dom.status(), /Select and copy/);
  assert.equal(dom.input.props.value, canonical);
});

test("canShare exception leaves a manually selectable input", () => {
  const dom = render({ share: () => assert.fail("unsupported"), canShare: () => { throw new Error("unsupported"); } });
  assert.equal(dom.button("Share with your apps"), undefined);
  let selected = false;
  dom.input.props.onFocus?.({ currentTarget: { select: () => { selected = true; } } });
  assert.equal(selected, true);
});
