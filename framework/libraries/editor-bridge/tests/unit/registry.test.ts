import { describe, expect, it, beforeEach } from "bun:test";
import {
  EditorBridgeRegistry,
  type EditorAdapter,
  type EditorCapabilities,
  type EditorKind,
  type EditorSnapshot,
} from "../../src/index";

const caps: EditorCapabilities = {
  realtime: true,
  comments: false,
  exportFormats: [],
  importFormats: [],
  print: false,
  presence: true,
  history: true,
  attachments: false,
};

function adapter(id: string, kind: EditorKind): EditorAdapter {
  const blank: EditorSnapshot = {
    contentType: "application/octet-stream",
    bytes: new Uint8Array(0),
    yjsUpdate: new Uint8Array(0),
    meta: {},
  };
  return {
    id,
    kind,
    displayName: id,
    capabilities: caps,
    nativeContentType: "application/octet-stream",
    blank: async () => blank,
    mount: async () => ({
      exportSnapshot: async () => blank,
      importBytes: async () => undefined,
      onChange: () => () => undefined,
      onPresence: () => () => undefined,
      destroy: async () => undefined,
    }),
  };
}

describe("EditorBridgeRegistry", () => {
  let r: EditorBridgeRegistry;
  beforeEach(() => { r = new EditorBridgeRegistry(); });

  it("registers and resolves adapters", () => {
    r.register(adapter("univer-sheet", "spreadsheet"));
    expect(r.get("univer-sheet")?.id).toBe("univer-sheet");
    expect(r.defaultFor("spreadsheet")?.id).toBe("univer-sheet");
  });

  it("rejects duplicate ids", () => {
    r.register(adapter("a", "spreadsheet"));
    expect(() => r.register(adapter("a", "spreadsheet"))).toThrow(/already registered/);
  });

  it("supports multiple adapters per kind with default rotation", () => {
    r.register(adapter("a1", "page"), { default: true });
    r.register(adapter("a2", "page"));
    expect(r.defaultFor("page")?.id).toBe("a1");
    r.unregister("a1");
    expect(r.defaultFor("page")?.id).toBe("a2");
    r.unregister("a2");
    expect(r.defaultFor("page")).toBeUndefined();
  });

  it("listForKind filters", () => {
    r.register(adapter("u-sheet", "spreadsheet"));
    r.register(adapter("u-doc", "document"));
    r.register(adapter("u-slides", "slides"));
    expect(r.listForKind("spreadsheet")).toHaveLength(1);
    expect(r.listForKind("page")).toHaveLength(0);
  });
});
