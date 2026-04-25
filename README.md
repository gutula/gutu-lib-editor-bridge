# `@platform/editor-bridge` — Common Editor Adapter Contract

Every visual editor in the Gutu ecosystem (Univer Sheet/Doc/Slide,
BlockSuite Page/Whiteboard, future block editors) implements this one
interface. The admin shell hosts a single `<EditorHost>` component that
picks the right adapter at runtime — adding a new editor never touches
the shell.

## The contract

```ts
interface EditorAdapter {
  readonly id: string;            // "univer-sheet"
  readonly kind: EditorKind;      // "spreadsheet"
  readonly displayName: string;
  readonly capabilities: EditorCapabilities;
  readonly nativeContentType: string;
  blank(): Promise<EditorSnapshot>;
  mount(ctx: MountContext): Promise<MountedEditor>;
}
```

Plugins call `getEditorBridge().register(myAdapter)` at activation. The
shell calls `bridge.defaultFor("spreadsheet").mount(ctx)` when the user
opens a workbook.

## Capability flags

```ts
interface EditorCapabilities {
  realtime: boolean;
  comments: boolean;
  exportFormats: readonly string[]; // mime types
  importFormats: readonly string[];
  print: boolean;
  presence: boolean;
  history: boolean;
  attachments: boolean;
}
```

The shell hides controls the adapter doesn't support.

## License

Apache-2.0
