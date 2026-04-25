/** `@platform/editor-bridge` — common contract every visual-editor plugin
 *  in Gutu satisfies (Univer Sheet/Doc/Slide, BlockSuite Page/Whiteboard,
 *  any future block editor). The contract lets the admin shell host one
 *  generic `<EditorHost>` component that picks the right adapter at runtime.
 */

export const packageId = "editor-bridge" as const;
export const packageDisplayName = "Editor Bridge" as const;
export const packageDescription =
  "Common contract for visual editors — load/save/onChange/mount/unmount, presence, format adapters." as const;

import type { CollabRoom, Presence } from "@platform/collab-realtime";

/** What kind of editor this is. Drives icon, default workspace section,
 *  default file extension on export. */
export type EditorKind =
  | "spreadsheet"
  | "document"
  | "slides"
  | "page"
  | "whiteboard";

/** Snapshot persisted to storage. Editors translate Y.Doc state to/from
 *  this in their own native format (XLSX for sheets, DOCX for docs, custom
 *  JSON for BlockSuite). The Y.Doc binary update is also persisted for
 *  cheap collaboration recovery. */
export interface EditorSnapshot {
  /** Native-format export — `application/vnd.openxmlformats-…` for Univer
   *  exports, `application/json` for BlockSuite. */
  readonly contentType: string;
  /** Bytes of the native export. Source of truth for non-collab tools
   *  (downloaded XLSX, printed PDF, search indexer). */
  readonly bytes: Uint8Array;
  /** Encoded `Y.Doc` state — source of truth for collab restore. */
  readonly yjsUpdate: Uint8Array;
  /** Editor-supplied summary/metadata persisted alongside (title, sheet
   *  count, author, etc.). */
  readonly meta: Record<string, unknown>;
}

/** Optional capabilities an editor adapter advertises so the host UI can
 *  show only the controls the editor supports. */
export interface EditorCapabilities {
  realtime: boolean;
  comments: boolean;
  exportFormats: readonly string[];   // mime types
  importFormats: readonly string[];   // mime types
  print: boolean;
  presence: boolean;
  history: boolean;
  attachments: boolean;
}

/** Where an editor mounts. The host hands the adapter a host element + a
 *  collab room; the adapter returns a destroyer. */
export interface MountContext {
  /** DOM element the editor renders into. */
  container: HTMLElement;
  /** The Yjs-backed room that holds the live document. */
  room: CollabRoom;
  /** Initial bytes, format-native (XLSX / DOCX / blocksuite-json), used to
   *  seed the editor on first open. The yjsUpdate is already applied by
   *  the time `mount()` is called. */
  initialBytes?: Uint8Array;
  initialContentType?: string;
  /** Read-only mode (no edit affordances). */
  readOnly?: boolean;
  /** Translations object — adapter falls back to English keys if absent. */
  i18n?: Record<string, string>;
  /** Theme tokens — adapters that respect themes pull from here. */
  theme?: "light" | "dark" | "system";
  /** Logger scoped to this editor instance. */
  logger?: { info: (msg: string, ...args: unknown[]) => void; error: (msg: string, ...args: unknown[]) => void };
}

export interface MountedEditor {
  /** Force-flush an export-format snapshot. The host stores this via
   *  `gutu-lib-storage` so non-collab consumers (download, print, search)
   *  see a fresh native file. */
  exportSnapshot(format?: string): Promise<EditorSnapshot>;
  /** Ask the editor to import a foreign file (XLSX/DOCX/PPTX/markdown/json).
   *  Adapters MAY refuse with `Unsupported`; consult `capabilities.importFormats`. */
  importBytes(bytes: Uint8Array, contentType: string): Promise<void>;
  /** Notify on every meaningful change (debounced inside the adapter). The
   *  host uses this to schedule storage writes and dirty indicators. */
  onChange(cb: (summary: ChangeSummary) => void): () => void;
  /** Notify on remote presence updates. */
  onPresence(cb: (presences: readonly Presence[]) => void): () => void;
  /** Print or generate a PDF. Optional. */
  print?(): Promise<void>;
  /** Tear down — disposes Univer / BlockSuite instances and detaches the
   *  Y.Doc bindings. The host is responsible for closing the CollabRoom. */
  destroy(): Promise<void>;
}

export interface ChangeSummary {
  /** A monotonically increasing change id, useful for status badges. */
  seq: number;
  /** Origin tag — `"local"` for typing, `"remote"` for collab updates. */
  origin: "local" | "remote";
  /** Optional cells/blocks/sheets affected. Adapter-specific. */
  affected?: readonly string[];
}

/** The interface plugin authors implement. Registered with the bridge
 *  registry at plugin activation. */
export interface EditorAdapter {
  readonly id: string;             // e.g. "univer-sheet"
  readonly kind: EditorKind;
  readonly displayName: string;    // "Spreadsheet"
  readonly capabilities: EditorCapabilities;
  /** MIME type stored in the persisted record (gives the host a hint for
   *  the download icon, search indexer route, etc). */
  readonly nativeContentType: string;
  /** Build a fresh empty document of this kind (e.g. blank workbook). The
   *  bytes go to storage as the seed for the new file row. */
  blank(): Promise<EditorSnapshot>;
  /** Mount the adapter into a host element. */
  mount(ctx: MountContext): Promise<MountedEditor>;
}

/** Process-wide registry — every editor plugin registers its adapter here
 *  at activate-time; the admin shell looks one up by `kind` to mount. */
export class EditorBridgeRegistry {
  private readonly adapters = new Map<string, EditorAdapter>();
  private readonly defaults = new Map<EditorKind, string>();

  register(adapter: EditorAdapter, opts: { default?: boolean } = {}): void {
    if (this.adapters.has(adapter.id)) {
      throw new Error(`editor adapter "${adapter.id}" already registered`);
    }
    this.adapters.set(adapter.id, adapter);
    if (opts.default || !this.defaults.has(adapter.kind)) {
      this.defaults.set(adapter.kind, adapter.id);
    }
  }

  unregister(id: string): void {
    const adapter = this.adapters.get(id);
    if (!adapter) return;
    this.adapters.delete(id);
    if (this.defaults.get(adapter.kind) === id) {
      // Pick the next available adapter of that kind, or unset.
      const next = [...this.adapters.values()].find((a) => a.kind === adapter.kind);
      if (next) this.defaults.set(adapter.kind, next.id);
      else this.defaults.delete(adapter.kind);
    }
  }

  get(id: string): EditorAdapter | undefined {
    return this.adapters.get(id);
  }

  defaultFor(kind: EditorKind): EditorAdapter | undefined {
    const id = this.defaults.get(kind);
    return id ? this.adapters.get(id) : undefined;
  }

  list(): readonly EditorAdapter[] {
    return [...this.adapters.values()];
  }

  listForKind(kind: EditorKind): readonly EditorAdapter[] {
    return [...this.adapters.values()].filter((a) => a.kind === kind);
  }
}

let _registry: EditorBridgeRegistry | null = null;

export function getEditorBridge(): EditorBridgeRegistry {
  if (!_registry) _registry = new EditorBridgeRegistry();
  return _registry;
}

export function resetEditorBridge(): void {
  _registry = null;
}
