const assert = require("node:assert/strict");
const fs = require("node:fs");
const test = require("node:test");
const ts = require("typescript");

const component = process.env.SHARE_COMPONENT_BASE64
  ? Buffer.from(process.env.SHARE_COMPONENT_BASE64, "base64").toString("utf8")
  : fs.readFileSync("src/components/article/CanonicalScholarshipShare.tsx", "utf8");
const compiled = ts.transpileModule(component, { fileName: "CanonicalScholarshipShare.tsx", compilerOptions: {
  module: ts.ModuleKind.CommonJS, jsx: ts.JsxEmit.ReactJSX, target: ts.ScriptTarget.ES2022,
}}).outputText;
const canonical = "https://providia.app/opportunities/example";
function render(nav, server = false) {
  let status = "";
  const calls = [];
  const node = (type, props) => ({ type, props });
  const react = {
    useId: () => "canonical-input",
    useRef: (current) => ({ current }),
    useState: () => [status, (next) => { status = next; calls.push(next); }],
    useSyncExternalStore: (_subscribe, browser, ssr) => server ? ssr() : browser(),
  };
  const mod = { exports: {} };
  new Function("require", "module", "exports", "navigator", compiled)(
    (name) => name === "react" ? react : { jsx: node, jsxs: node }, mod, mod.exports, nav,
  );
  const tree = mod.exports.CanonicalScholarshipShare({ url: canonical });
  const flatten = (el) => el && typeof el === "object" && el.type ?
    [el, ...[el.props.children].flat().flatMap(flatten)] : [];
  const nodes = flatten(tree);
  return {
    tree, calls, input: nodes.find((item) => item.type === "input"),
    summary: nodes.find((item) => item.type === "summary"),
    label: nodes.find((item) => item.type === "label"),
    status: () => status,
    button: (name) => nodes.find((item) => item.type === "button" && item.props.children === name),
    live: nodes.find((item) => item.props.role === "status"),
  };
}
test("no JS preserves native disclosure, labelled readonly canonical input and status region", () => {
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
test("native click submits only the canonical public URL synchronously and never claims delivery", async () => {
  const handoffs = [];
  const nav = { canShare: ({ url }) => url === canonical, share(payload) {
    assert.equal(this, nav);
    handoffs.push(payload);
    return Promise.resolve();
  }};
  const dom = render(nav);
  const promise = dom.button("Share with your apps").props.onClick();
  assert.deepEqual(handoffs, [{ url: canonical }]);
  await promise;
  assert.deepEqual(dom.calls, [""]);
});
test("duplicated taps while opening one device sheet do not share twice", async () => {
  let finish, count = 0;
  const dom = render({ share: () => { count += 1; return new Promise((resolve) => { finish = resolve; }); } });
  const share = dom.button("Share with your apps").props.onClick;
  const first = share();
  await share();
  assert.equal(count, 1);
  finish();
  await first;
});
test("unsupported or policy-blocked native share leaves the existing copy route", async () => {
  let value;
  const dom = render({ share: assert.fail, canShare: () => false, clipboard: { writeText: (x) => { value = x; } } });
  assert.equal(dom.button("Share with your apps"), undefined);
  await dom.button("Copy link").props.onClick();
  assert.equal(value, canonical);
  assert.equal(dom.status(), "Link copied.");
});
test("native abort and copy rejection leave a manual route without false success", async () => {
  const dom = render({ share: async () => { throw new Error("AbortError"); }, clipboard: { writeText: async () => { throw new Error("Denied"); } } });
  await dom.button("Share with your apps").props.onClick();
  assert.match(dom.status(), /did not complete/);
  await dom.button("Copy link").props.onClick();
  assert.match(dom.status(), /Select and copy/);
  assert.equal(dom.input.props.value, canonical);
});
test("unexpected canShare error still leaves selectable manual link", () => {
  const dom = render({ share: assert.fail, canShare: () => { throw new Error("unsupported"); } });
  assert.equal(dom.button("Share with your apps"), undefined);
  let selected = false;
  dom.input.props.onFocus({ currentTarget: { select: () => { selected = true; } } });
  assert.equal(selected, true);
});
