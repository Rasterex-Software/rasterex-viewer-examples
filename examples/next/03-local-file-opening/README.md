# Example 03: Local File Opening (Next.js)

Open a browser-local file in Rasterex Canvas using the App Router. The viewer is created and readied in a client component; only then does the app call `documents.openFile(file)`.

The `File` payload is passed directly to the SDK—no custom fields or optional wrapper are attached. This produces the same raw-`File` `viewFile` payload as a direct postMessage integration. Some Canvas versions confirm local-file completion with `fileInfo`, `fileTabs`, or `pageList` rather than `fileReady`; this example treats those lifecycle events as a successful visual load.

## Run

```bash
cd examples/next/03-local-file-opening
npm install
npm run dev
```

Use a file selected through the browser control. The local file never needs to be publicly reachable by the hosted Sandbox.
