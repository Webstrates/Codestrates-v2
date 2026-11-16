// Written to .ffs/README.md so that the synchronization rules are always next to the synchronized files
const readmeText = `# Fragment Filesystem Sync

Synchronizes code fragments from a Codestrates webstrate to a local folder on disk and keeps them in sync bidirectionally.

## Startup and Resume

Synchronization starts after WPM package installation and does not wait for application fragment autorun. Text-only fragments can be synchronized even when their language has not registered successfully. When the language later registers, synchronization automatically uses its fragment API. Unregistered fragments containing nested elements are skipped with a console warning rather than guessing how their contents should be read or written; all other fragments continue to synchronize. Likewise, a fragment is skipped while a folder on disk occupies the path of its file.

The menu shows **Starting** until the first synchronization tick completes. **Syncing in This Tab** means at least one tick has completed successfully. If the folder permission is not granted on page load, the menu shows **Folder Access Needed** instead; clicking it asks for access. See [Multiple Browser Tabs](#multiple-browser-tabs) for all states.

The webstrate is the source of truth whenever filesystem synchronization starts or a different browser tab takes over synchronization. Before bidirectional synchronization begins, the complete managed state is exported from the webstrate to the selected folder:

- Missing files and folders are created.
- Files with differing contents are overwritten, while matching files are left untouched.
- Files and folders that do not represent elements in the webstrate are removed.
- Fragment attributes, managed DOM order, and the WPM boot configuration are exported from the DOM.
- \`.ffs/ffs.meta\` is regenerated with the current mapping and synchronization time.

The folder is reconciled path by path and is not cleared and recreated as a whole. This startup reconciliation also runs if \`.ffs/ffs.meta\` is missing, invalid, or belongs to another webstrate. Changes made only on disk while no browser tab is synchronizing are therefore overwritten or removed when synchronization resumes.

After the startup reconciliation succeeds, synchronization becomes bidirectional and disk edits are applied to the webstrate on the next sync tick.

### Updating the Running Package

WPM executes the package's \`script[type="disabled"]\` bootstrap script, which is synchronized as \`#FragmentFilesystemSync.js\` (see [Inline Scripts](#inline-scripts)). If the package also contains an editable \`Fragment Filesystem Sync\` code fragment, that fragment is a separate copy of the source, and editing its synchronized \`.js\` file does not update the bootstrap script. Edit the script file and reload the page to activate a package change. This documentation is the \`readmeText\` constant in the same script; changes to it are written to \`.ffs/README.md\` after the reload.

After reloading, wait for synchronization to start before editing \`.ffs/ffs.attributes.json\`; startup exports the current DOM attributes to disk.

## Fragment Contents

During bidirectional synchronization, the side that changed since the previous tick decides which contents win. \`.ffs/ffs.meta\` records the hash of the contents that a fragment and its file last agreed on, together with the modification time and size the file had at that point:

- Only the fragment changed — the file is rewritten.
- Only the file changed — the contents are applied to the fragment.
- Both changed between two ticks — the disk wins, as for the other control files.
- Neither changed — nothing is read or written.

Change detection is based on content rather than on timestamps, so a fragment edit is never reverted by a file that did not change, and a file that is rewritten with identical contents does not create a webstrate version. The recorded modification time and size are only used to skip reading files that were not touched on disk.

> **Important:** Use a dedicated folder for filesystem synchronization. Files and folders that are not represented in the webstrate may be removed during startup or ongoing synchronization.

## Multiple Browser Tabs

Only one browser tab synchronizes a given webstrate pathname to disk at a time. Other tabs wait without accessing the filesystem, and a waiting tab automatically takes over if the synchronizing tab closes or the package is removed from it.

The sync lock is a browser lock (\`navigator.locks\`) shared by every window, tab, frame and worker of the same origin in the browser profile, including hidden ones. Query strings and URL fragments do not create separate synchronizers. Enabling and disabling synchronization applies to all open tabs for the same pathname.

The Cauldron menu shows one of these states:

| Label | Meaning | Click |
| --- | --- | --- |
| Fragments to Disk... | Disabled | Choose a folder and enable |
| Starting | This tab holds the lock and runs the first tick | Disable in all tabs |
| Syncing in This Tab | This tab holds the lock and ticks | Disable in all tabs |
| Syncing in Another Tab | Another context holds the lock and confirmed that it is ticking | Disable in all tabs |
| Not Syncing, Blocked by Another Tab | The lock holder does not respond, or responds but is not synchronizing | Take over the lock in this tab |
| Folder Access Needed | This tab needs read/write permission for the folder; the browser only prompts after a user gesture | Grant access |
| Sync Paused | Synchronization failed in this tab | Disable in all tabs |

A waiting tab probes the lock holder over the coordination \`BroadcastChannel\` every few seconds. A holder that answers \`syncing\` with a recent tick, or \`starting\`, is healthy. The threshold for a recent tick is 90 seconds, because hidden tabs have their timers throttled. In every other case, the waiting tab shows **Not Syncing, Blocked by Another Tab** and logs the reason to the console.

Taking over steals the lock (\`steal: true\`). The previous holder notices that its lock was stolen, stops its sync worker and queues for the lock again.

To inspect the lock in the browser console:

\`\`\`js
fragmentFilesystemSync.syncState
await navigator.locks.query()
FragmentFilesystemSync.DEBUG = true
\`\`\`

## Files on Disk

- **Fragment files** (\`.js\`, \`.jsx\`, \`.css\`, \`.scss\`, \`.json\`, \`.md\`, etc.) — the source code of each \`<code-fragment>\` element, synchronized in both directions.
- **Script files** — the source code of inline \`<script>\` elements inside folders and packages, synchronized in both directions. See [Inline Scripts](#inline-scripts).
- **\`.ffs/ffs.meta\`** — internal bookkeeping file that tracks webstrate IDs, synchronized content hashes, and file stats. Do not edit manually.
- **\`.ffs/ffs.attributes.json\`** — a human- and agent-readable JSON file that mirrors DOM attributes of every fragment and folder, excluding \`name\` and \`transient-*\`. This file is editable: changes made on disk are applied back to the DOM on the next sync tick.
- **\`.ffs/ffs.dom-order.json\`** — an editable manifest that records the DOM order of synchronized fragments and folders under each managed parent.
- **\`.ffs/wpm.bootconfig.json\`** — the raw contents of the WPM boot configuration stored in \`head script[type="text/json+bootconfig"]\`. Changes are synchronized in both directions without parsing or reformatting.
- **\`.ffs/README.md\`** — this documentation. It is embedded in the package script and written to disk whenever it differs, so edits on disk are overwritten and a deleted file is restored on the next sync tick.

The \`.ffs\` directory is reserved for synchronization state and is never represented as a folder in the codestrate DOM. Existing root-level FFS control files are not migrated; they are removed when the folder is reconciled with the webstrate.

## Inline Scripts

Some packages, such as WPM bootstrap packages, keep their code in \`<script>\` elements rather than in fragments. Inline scripts are synchronized like fragments when they are inside a \`<code-folder>\` or \`<wpm-package>\`, including inside ordinary HTML wrappers in that folder:

- Scripts with a \`src\` attribute, scripts outside folders, and scripts inside fragments are not synchronized separately. Scripts inside an HTML fragment remain part of that fragment's contents.
- The filename comes from the \`name\` attribute, then the \`id\` (prefixed with \`#\`), and otherwise defaults to \`script\`.
- The extension comes from the \`type\` attribute. Scripts without a type, with \`text/javascript\`, \`application/javascript\`, \`module\`, or \`disabled\` use \`.js\`, \`text/babel\` uses \`.jsx\`, and \`importmap\` and \`descriptor\` use \`.json\`. Other types use the fragment extensions listed above, or \`.txt\`.
- Script attributes, including \`type\`, appear in \`.ffs/ffs.attributes.json\`, and scripts are listed in \`.ffs/ffs.dom-order.json\`.
- Changing a script's contents does not execute it again. Reload the page to run the updated code.
- Deleting a script file removes the script from the DOM. Files created on disk always become \`<code-fragment>\` elements, so a renamed script file becomes a fragment without the script's attributes.

## Files and Folders

After startup reconciliation, files and folders can be created, renamed, and deleted on disk. The sync will propagate these changes to the DOM:

- **Creating** a file with a recognized extension creates a new \`<code-fragment>\` in the webstrate. The recognized extensions are \`.js\`, \`.jsx\`, \`.slop\`, \`.ts\`, \`.py\`, \`.rb\`, \`.lua\`, \`.html\`, \`.md\`, \`.tex\`, \`.svg\`, \`.json\`, \`.css\`, and \`.scss\`.
- **Unrecognized** files, including \`.txt\` files and files without an extension, are not added to the webstrate and are deleted from disk on the next sync tick. Fragments of unknown types are still exported as \`.txt\` files, and editing those existing files works.
- **Creating** a folder (or \`.wpm\` folder) creates a new \`<code-folder>\` or \`<wpm-package>\` element.
- **Deleting** a file or folder on disk removes the corresponding element from the DOM.
- **Hidden** files and folders whose names start with \`.\` (such as \`.git\`, \`.claude\`, or \`.DS_Store\`) are ignored unless they represent an element in the webstrate. They are neither added to the DOM nor removed from disk.
- Folder names keep their dots. Only the \`.wpm\` suffix of package folders is removed from the element name.
- **Renaming** is treated as a delete + create. The sync detects fragment moves by matching the nonempty contents of a new file with a fragment whose file disappeared in the same tick, and copies the original attributes except \`transient-*\`. The \`name\` attribute comes from the new filename. Copying a file does not copy attributes, because the original file still exists, so a copy never duplicates an \`id\`. If no match is found, attributes need to be re-added in \`.ffs/ffs.attributes.json\` after the rename. Folder attributes, such as the \`id\` of a \`.wpm\` package, are never carried over.
- **Case** is ignored when comparing paths, because the filesystems of macOS and Windows ignore it. Siblings whose names only differ in case get a collision suffix such as \`_1\`. Renaming an element in the DOM to a name that only differs in case renames the file or folder on disk where the browser supports it; otherwise the entry keeps its previous case on disk and stays associated with the element.

> **Important:** When creating or renaming files/folders, the new entries will initially have no attributes. You must add the required \`_attributes\` (such as \`class\`, \`id\`, \`auto\`) in \`.ffs/ffs.attributes.json\` for the new entries to function correctly with WPM imports and auto-run.

## \`.ffs/ffs.attributes.json\`

This file uses a nested structure that mirrors the filesystem hierarchy. Each node can have an \`_attributes\` key containing DOM attributes for that fragment or folder. Attributes are synchronized without a fixed allowlist, including custom attributes, except \`name\` and names starting with \`transient-\` (case-insensitive). These attributes are excluded from exports and rename snapshots. Disk additions, changes, and removals of these attributes are ignored without altering the live DOM. File and folder names control naming through the filesystem operations, independently of attribute synchronization. Common attributes include:

- **\`auto\`** — the auto-run condition of the fragment (e.g., \`""\` means auto-run on load, remove the attribute to disable auto-run)
- **\`data-type\`** — the MIME type / language of the fragment (e.g., \`"text/javascript+babel"\` for JSX)
- **\`class\`** — CSS classes on the element, used for WPM exports and component registration
- **\`id\`** — the element ID, used for WPM package identity and imports

### Example

\`\`\`json
{
    "Code": {
        "Basic": {
            "Menu.wpm": {
                "_attributes": {
                    "id": "Menu"
                },
                "Menu.jsx": {
                    "_attributes": {
                        "data-type": "text/javascript+babel",
                        "class": "default dynamic-gui-component"
                    }
                },
                "Menu Style.scss": {
                    "_attributes": {
                        "auto": "",
                        "data-type": "text/x-scss"
                    }
                }
            }
        }
    }
}
\`\`\`

### Editing Rules

- Only change attribute **values** within existing \`_attributes\` objects, or add/remove attribute keys.
- Do not add new file/folder entries — those are managed by the filesystem sync.
- Changes are applied on the next sync tick (~1 second). Only values that actually differ from the current DOM are written, avoiding unnecessary webstrate versions.
- When synchronization starts or resumes, DOM attributes overwrite disk attributes before bidirectional synchronization begins.
- During active synchronization, invalid JSON or a top-level value that is not an object is preserved without changing the DOM. A console warning is emitted, and attribute synchronization resumes after the file is corrected. Startup reconciliation still replaces it with the DOM attributes.
- JSON object property order has no effect on DOM order. Use \`.ffs/ffs.dom-order.json\` to reorder elements.

## \`.ffs/ffs.dom-order.json\`

This file records the order of the immediate \`<code-fragment>\`, \`<code-folder>\`, and \`<wpm-package>\` children under \`document.body\` and every synchronized folder. Object keys are synchronized filesystem directory paths, and each value is an array of immediate child filenames and folder names in DOM order:

\`\`\`json
{
    "/": ["Code", "Setup.js"],
    "/Code": ["Core", "Components", "App.jsx"],
    "/Code/Core": ["AppShell.wpm", "MaterialColors.wpm"]
}
\`\`\`

Reordering names in an array moves the corresponding elements in the DOM on the next sync tick. Ordering is recursive: \`/\` controls managed children directly under the document body, while each folder path controls its own direct managed children. Ordinary HTML children are not listed and retain their positions and relative order. Managed elements nested inside ordinary HTML wrappers are not reordered.

During active synchronization, a disk edit wins if the disk manifest and DOM order both change between ticks. A DOM-only reorder is exported to disk. When synchronization starts or another tab takes over, the webstrate is authoritative and its current DOM order overwrites the disk manifest.

The manifest is reconciled with the synchronized filesystem structure:

- A valid partial array places its known entries first, then retains unlisted children in their current relative order.
- Unknown and duplicate entries are ignored and removed when the canonical manifest is written.
- Creating, deleting, or renaming a file or folder updates the manifest after the filesystem operation is synchronized.
- Deleting the manifest regenerates it from the DOM.
- During active synchronization, invalid JSON or an invalid top-level schema is preserved without changing the DOM. A console warning is emitted, and order synchronization resumes after the file is corrected. Startup reconciliation still replaces it with the authoritative DOM order.
- Collision suffixes such as \`_1\` remain associated with the same DOM elements when same-named siblings are reordered.

## \`.ffs/wpm.bootconfig.json\`

This file synchronizes the exact text content of the WPM boot configuration in both directions:

- Editing the file updates the DOM script on the next sync tick.
- Editing the DOM script updates the file on the next sync tick.
- Content is not parsed or validated, so temporarily invalid JSON is still synchronized.
- During active bidirectional synchronization, if disk and DOM both change between ticks, the disk content wins.
- Deleting the file regenerates it from the DOM.
- When synchronization starts or resumes, the DOM content wins. If the boot configuration script is absent, a stale \`.ffs/wpm.bootconfig.json\` file is removed.
- During active synchronization, boot configuration synchronization is skipped while the DOM script is absent.

Changing the boot configuration does not reload WPM packages in the current page session; WPM consumes the configuration during the next page boot.
`;

let store = "directoryHandles";
let controlDirectoryName = '.ffs';
let metaFileName = 'ffs.meta';
let attributesFileName = 'ffs.attributes.json';
let domOrderFileName = 'ffs.dom-order.json';
let bootConfigFileName = 'wpm.bootconfig.json';
let readmeFileName = 'README.md';
let bootConfigSelector = 'head script[type="text/json+bootconfig"]';
let folderElements = ["CODE-FOLDER", "WPM-PACKAGE"];
let extensionTypes = {
    "text/javascript": "js",
    "text/javascript+babel": "jsx",
    "text/slopscript+babel": "slop",
    "text/x-typescript": "ts",
    "text/python": "py",
    "text/ruby": "rb",
    "application/x-lua": "lua",
    "text/html": "html",
    "text/markdown": "md",
    "text/x-latex": "tex",
    "image/svg+xml": "svg",
    "application/json": "json",
    "wpm/descriptor": "json",
    "text/varv": "json",
    "text/css": "css",
    "text/x-scss": "scss"
}
// Script types that are not listed in extensionTypes, e.g., WPM bootstrap scripts with type="disabled"
let scriptExtensionTypes = {
    "text/javascript": "js",
    "application/javascript": "js",
    "module": "js",
    "disabled": "js",
    "text/babel": "jsx",
    "importmap": "json",
    "descriptor": "json"
}
let syncedElementSelector = 'code-fragment, script';
// A waiting tab verifies that the lock holder is really synchronizing: it
// asks the holder for its status over the coordination channel. A holder
// that does not answer, or answers but is not ticking, is reported as
// blocking instead of claiming that another tab is syncing.
const HOLDER_PROBE_DELAY_MS = 3000;
const HOLDER_PROBE_INTERVAL_MS = 5000;
const HOLDER_REPLY_TIMEOUT_MS = 2000;
// Hidden tabs get their timers throttled to about once per minute, so a
// healthy background holder can legitimately be this far behind.
const HOLDER_STALE_TICK_MS = 90000;
class FragmentFilesystemSync {
    static isSupported() {
        if (!window) return false;
        if (!window.showDirectoryPicker) return false;
        if (!window.indexedDB) return false;
        if (!window.MutationObserver) return false;
        if (!window.BroadcastChannel) return false;
        if (!navigator.locks?.request) return false;
        return true;
    }

    constructor(dbname) {
        let self = this;
        this.isSyncing = false;
        this.isEnabled = false;
        this.syncState = 'disabled';
        this.fragmentLinks = [];
        this.directoryHandle = false;
        this.controlDirectoryHandle = false;
        this.pathMapping = new Map();
        this.nodeMapping = new Map();
        this.workerActive = false;
        this.lockRequestPromise = false;
        this.lockAbortController = false;
        this.syncDelayResolver = false;
        this.updater = false;
        this.isDestroyed = false;
        this.coordinationGeneration = 0;
        // Whether this tab currently holds the sync lock (from the moment the
        // lock is granted, including folder lookup and permission checks).
        this.holdsLock = false;
        this.lastTickAt = 0;
        this.holderProbeTimer = false;
        this.blockedReason = '';
        this.statusWaiters = new Map();
        this.dbname = dbname;
        this.coordinationName = 'fragment-filesystem-sync:' + dbname + ':' + location.pathname;

        const request = indexedDB.open(dbname);
        request.onerror = (event) => {
            console.error("Failed to open filesystem sync IndexedDB", event);
        };
        request.onsuccess = (event) => {
            self.db = event.target.result;
            self.initializeCoordinationChannel();
            self.onPageLoad();
        };
        request.onupgradeneeded = (event) => {
            self.db = event.target.result;

            self.db.createObjectStore(store, { keyPath: "webstrate" });
        }
    }

    get syncState() {
        return this._syncState;
    }

    set syncState(syncState) {
        if (this._syncState === syncState) return;
        this._syncState = syncState;
        try {
            this.onSyncStateChanged?.(syncState);
        } catch (error) {
            console.warn('Could not update the Fragment Filesystem Sync menu state', error);
        }
    }

    async onPageLoad() {
        let coordinationGeneration = this.coordinationGeneration;
        let directoryHandle = await this.getSavedHandle();
        if (coordinationGeneration !== this.coordinationGeneration) return;
        this.directoryHandle = directoryHandle;
        if (this.directoryHandle && !this.isDestroyed) {
            this.isEnabled = true;
            this.syncState = 'waiting';
            this.enableSyncing();
        }
    }

    initializeCoordinationChannel() {
        if (this.coordinationChannel || this.isDestroyed) return;
        this.coordinationChannel = new BroadcastChannel(this.coordinationName);
        this.coordinationChannel.onmessage = (event) => {
            let message = event.data;
            // Status probes must not bump the coordination generation, or
            // they would cancel an in-flight enable/disable handover.
            if (message?.type === 'status-request') {
                this.onStatusRequest(message);
                return;
            }
            if (message?.type === 'status') {
                this.statusWaiters.get(message.id)?.(message);
                return;
            }
            let coordinationGeneration = ++this.coordinationGeneration;
            this.onCoordinationMessage(message, coordinationGeneration);
        };
    }

    // Answer a waiting tab's probe, but only while this tab holds the lock.
    onStatusRequest(message) {
        if (!this.holdsLock || this.isDestroyed || !message?.id) return;
        this.coordinationChannel?.postMessage({
            type: 'status',
            id: message.id,
            state: this.syncState,
            tickAge: this.lastTickAt ? Date.now() - this.lastTickAt : null
        });
    }

    requestHolderStatus(timeoutMs) {
        if (!this.coordinationChannel) return Promise.resolve(null);
        let id = Math.random().toString(36).slice(2) + Date.now().toString(36);
        return new Promise((resolve) => {
            let timer = setTimeout(() => {
                this.statusWaiters.delete(id);
                resolve(null);
            }, timeoutMs);
            this.statusWaiters.set(id, (reply) => {
                clearTimeout(timer);
                this.statusWaiters.delete(id);
                resolve(reply);
            });
            this.coordinationChannel.postMessage({ type: 'status-request', id: id });
        });
    }

    // Decide whether the context holding the lock is really synchronizing.
    async checkLockHolder() {
        try {
            let snapshot = await navigator.locks.query();
            let held = (snapshot.held || []).some((lock) => lock.name === this.coordinationName);
            // Lock is free: this tab's request is about to be granted.
            if (!held) return { healthy: true };
        } catch (error) {
            // Lock introspection unavailable; rely on the status probe.
        }

        let reply = await this.requestHolderStatus(HOLDER_REPLY_TIMEOUT_MS);
        if (!reply) {
            return { healthy: false, reason: 'the browser context holding the sync lock does not respond (for example a hidden, frozen or crashed tab)' };
        }
        if (reply.state === 'starting') return { healthy: true };
        if (reply.state === 'syncing' && reply.tickAge !== null && reply.tickAge < HOLDER_STALE_TICK_MS) {
            return { healthy: true };
        }
        if (reply.state === 'syncing') {
            return { healthy: false, reason: 'the tab holding the sync lock has not completed a sync tick for ' + Math.round((reply.tickAge || 0) / 1000) + ' seconds' };
        }
        if (reply.state === 'permission') {
            return { healthy: false, reason: 'the tab holding the sync lock is waiting for read/write access to the sync folder' };
        }
        return { healthy: false, reason: 'the tab holding the sync lock is not synchronizing (state: ' + reply.state + ')' };
    }

    startHolderProbe() {
        if (this.holderProbeTimer || this.isDestroyed) return;
        let probe = async () => {
            this.holderProbeTimer = false;
            if (!this.isEnabled || this.isDestroyed || this.holdsLock || !this.lockRequestPromise) return;
            if (this.syncState === 'waiting' || this.syncState === 'blocked') {
                let verdict = await this.checkLockHolder();
                if (!this.isEnabled || this.isDestroyed || this.holdsLock || !this.lockRequestPromise) return;
                if (this.syncState !== 'waiting' && this.syncState !== 'blocked') return;
                if (verdict.healthy) {
                    this.blockedReason = '';
                    this.syncState = 'waiting';
                } else {
                    if (verdict.reason !== this.blockedReason) {
                        console.warn('Fragment Filesystem Sync is not synchronizing: ' + verdict.reason + '. Use the Fragments to Disk menu item to take over in this tab.');
                    }
                    this.blockedReason = verdict.reason;
                    this.syncState = 'blocked';
                }
            }
            this.holderProbeTimer = setTimeout(probe, HOLDER_PROBE_INTERVAL_MS);
        };
        this.holderProbeTimer = setTimeout(probe, HOLDER_PROBE_DELAY_MS);
    }

    stopHolderProbe() {
        if (this.holderProbeTimer) clearTimeout(this.holderProbeTimer);
        this.holderProbeTimer = false;
        this.blockedReason = '';
    }

    async onCoordinationMessage(message, coordinationGeneration) {
        if (this.isDestroyed || !message) return;

        if (message.type === 'enabled') {
            try {
                let handle = await this.getSavedHandle();
                if (!handle || this.isDestroyed || coordinationGeneration !== this.coordinationGeneration) return;
                let previousLockRequest = this.lockRequestPromise;
                if (previousLockRequest) {
                    this.disableSyncing();
                    await previousLockRequest;
                }
                if (this.isDestroyed || coordinationGeneration !== this.coordinationGeneration) return;
                this.directoryHandle = handle;
                this.isEnabled = true;
                this.syncState = 'waiting';
                this.enableSyncing();
            } catch (error) {
                console.error('Failed to enable Fragment Filesystem Sync in this tab', error);
                this.syncState = 'error';
            }
        } else if (message.type === 'disabled') {
            this.disableSyncing();
        }
    }

    getSavedHandle() {
        return new Promise((resolve, reject) => {
            let request = this.db.transaction(store).objectStore(store).get(location.pathname);
            request.onerror = (event) => {
                reject(event);
            };
            request.onsuccess = (event) => {
                resolve(request.result?.handle);
            };
        });
    }

    setDirectory(handle = false) {
        if (handle || !this.isSyncing) this.directoryHandle = handle;
        return new Promise((resolve, reject) => {
            let request;
            if (handle) {
                request = this.db.transaction(store, "readwrite").objectStore(store).put(
                    {
                        webstrate: location.pathname,
                        handle: handle
                    }
                );
            } else {
                request = this.db.transaction(store, "readwrite").objectStore(store).delete(location.pathname);
            }
            request.onerror = (event) => { reject(event); };
            request.onsuccess = resolve;
        });
    }

    async popupDirectoryPicker() {
        let directoryHandle = await window.showDirectoryPicker({ mode: "readwrite" });
        if (!directoryHandle) return;

        let needConfirm = true;

        let fileCount = 0;
        for await (const key of directoryHandle.keys()) {
            fileCount++;
        }
        if (fileCount === 0) needConfirm = false;

        // Check if folder already contains metadata for this webstrate then it is also ok
        try {
            let controlDirectoryHandle = await directoryHandle.getDirectoryHandle(controlDirectoryName);
            let metaFileHandle = await controlDirectoryHandle.getFileHandle(metaFileName);
            let metaFile = await metaFileHandle.getFile();
            if (JSON.parse(await metaFile.text()).location == location.pathname) needConfirm = false;
        } catch (ex) {
            // ignore
        }

        if (needConfirm && !window.confirm('Warning: The folder ' + directoryHandle.name + ' will be aligned with the fragments in this codestrate. Differing managed files will be overwritten, and files or folders not represented in the codestrate will be deleted.')) return;
        return directoryHandle;
    }

    async enableSyncingAcrossTabs(directoryHandle) {
        this.coordinationGeneration++;
        let previousLockRequest = this.lockRequestPromise;
        if (previousLockRequest) {
            this.disableSyncing();
            await previousLockRequest;
        }
        if (this.isDestroyed) return;
        await this.setDirectory(directoryHandle);
        this.isEnabled = true;
        this.syncState = 'waiting';
        this.coordinationChannel?.postMessage({ type: 'enabled' });
        this.enableSyncing();
    }

    async disableSyncingAcrossTabs() {
        this.coordinationGeneration++;
        await this.setDirectory(false);
        this.coordinationChannel?.postMessage({ type: 'disabled' });
        this.disableSyncing();
    }

    enableSyncing({ steal = false } = {}) {
        if (this.isDestroyed) return;
        if (!this.directoryHandle) {
            this.syncState = 'error';
            console.error('Cannot start Fragment Filesystem Sync without a directory');
            return;
        }

        this.isEnabled = true;
        if (this.isSyncing || this.lockRequestPromise) return this.lockRequestPromise;

        this.syncState = 'waiting';
        let abortController = new AbortController();
        this.lockAbortController = abortController;
        // A steal request cannot carry an abort signal; it is only used for
        // an explicit user takeover and is granted immediately.
        let lockOptions = steal
            ? { mode: 'exclusive', steal: true }
            : { mode: 'exclusive', signal: abortController.signal };
        let lease = { stolen: false };

        let lockRequest = navigator.locks.request(this.coordinationName, lockOptions, async () => {
            if (!this.isEnabled || this.isDestroyed || lease.stolen) return;

            // From here on this tab holds the lock, so it must never report
            // that another tab is synchronizing.
            this.holdsLock = true;
            this.stopHolderProbe();
            this.syncState = 'starting';

            try {
                let savedHandle = await this.getSavedHandle();
                if (lease.stolen) return;
                if (!savedHandle) {
                    this.directoryHandle = false;
                    this.isEnabled = false;
                    this.syncState = 'disabled';
                    return;
                }
                this.directoryHandle = savedHandle;

                let hasPermission = await this.ensurePermission(savedHandle);
                if (!hasPermission || !this.isEnabled || this.isDestroyed || lease.stolen) return;

                console.log('Starting Fragment Filesystem Sync in this tab');
                this.isSyncing = true;
                this.syncState = 'starting';

                try {
                    await this.runSyncWorker();
                } finally {
                    this.isSyncing = false;
                    if (this.isEnabled && this.syncState === 'syncing') this.syncState = 'waiting';
                }
            } finally {
                if (!lease.stolen) this.holdsLock = false;
                // After a takeover by another tab, the lock request below
                // could not re-queue while the worker was still winding down.
                if (lease.stolen && this.isEnabled && !this.isDestroyed && !this.lockRequestPromise) {
                    setTimeout(() => this.enableSyncing(), 0);
                }
            }
        });

        let trackedLockRequest = lockRequest.catch((error) => {
            if (error?.name === 'AbortError') {
                // Not our own abort while holding the lock: another tab took
                // the lock over. Stop working on the folder right away.
                if (!abortController.signal.aborted && this.holdsLock) {
                    lease.stolen = true;
                    this.holdsLock = false;
                    console.warn('Another tab took over Fragment Filesystem Sync; stopping synchronization in this tab');
                    this.requestSyncWorkerStop();
                    if (this.isEnabled && !this.isDestroyed) this.syncState = 'waiting';
                }
                return;
            }
            console.error('Fragment Filesystem Sync could not acquire or use the sync lock', error);
            if (this.isEnabled && !this.isDestroyed) this.syncState = 'error';
        }).finally(() => {
            if (this.lockAbortController === abortController) this.lockAbortController = false;
            if (this.lockRequestPromise === trackedLockRequest) this.lockRequestPromise = false;

            if (this.isEnabled && !this.isDestroyed && this.syncState !== 'error' && this.syncState !== 'permission') {
                setTimeout(() => this.enableSyncing(), 0);
            }
        });
        this.lockRequestPromise = trackedLockRequest;
        this.startHolderProbe();
        return trackedLockRequest;
    }

    // Make sure this tab may read and write the sync folder. Without a user
    // gesture the browser refuses to show the permission prompt; instead of
    // silently holding the lock, report the 'permission' state, release the
    // lock and wait for a click on the menu item (see grantPermission).
    async ensurePermission(handle) {
        let permission = 'prompt';
        try {
            permission = await handle.queryPermission({ mode: 'readwrite' });
        } catch (error) {
            // Fall through to requestPermission.
        }
        if (permission === 'granted') return true;

        this.syncState = 'permission';
        try {
            permission = await handle.requestPermission({ mode: 'readwrite' });
        } catch (error) {
            console.warn('Fragment Filesystem Sync needs read/write access to the sync folder. Click the Fragments to Disk menu item to grant it.', error?.message ?? error);
            return false;
        }
        if (permission === 'granted') return true;
        console.warn('Fragment Filesystem Sync: read/write access to the sync folder was denied. Click the Fragments to Disk menu item to grant it.');
        return false;
    }

    // Called from a click on the menu item, so the browser may prompt.
    async grantPermission() {
        if (this.isDestroyed) return;
        let handle = this.directoryHandle || await this.getSavedHandle();
        if (!handle) {
            this.isEnabled = false;
            this.syncState = 'disabled';
            return;
        }
        let permission;
        try {
            permission = await handle.requestPermission({ mode: 'readwrite' });
        } catch (error) {
            console.warn('Fragment Filesystem Sync could not request folder access', error);
            return;
        }
        if (permission !== 'granted') {
            console.warn('Fragment Filesystem Sync: read/write access to the sync folder was denied');
            return;
        }
        this.directoryHandle = handle;
        this.isEnabled = true;
        if (!this.holdsLock) this.syncState = 'waiting';
        this.enableSyncing();
    }

    // Called from a click on the menu item when the lock holder does not
    // synchronize: take the lock away from it and synchronize in this tab.
    async takeOverSyncing() {
        if (this.isDestroyed) return;
        let handle = this.directoryHandle || await this.getSavedHandle();
        if (!handle) {
            this.isEnabled = false;
            this.syncState = 'disabled';
            return;
        }
        console.warn('Fragment Filesystem Sync: taking over synchronization in this tab');
        this.stopHolderProbe();
        let previousLockRequest = this.lockRequestPromise;
        if (previousLockRequest) {
            this.lockAbortController?.abort();
            await previousLockRequest;
        }
        if (this.isDestroyed) return;
        this.directoryHandle = handle;
        this.isEnabled = true;
        this.enableSyncing({ steal: true });
    }

    async prepareSyncDirectory() {
        try {
            this.controlDirectoryHandle = await this.directoryHandle.getDirectoryHandle(controlDirectoryName, { create: true });
        } catch (error) {
            if (error?.name !== 'TypeMismatchError') throw error;
            await this.directoryHandle.removeEntry(controlDirectoryName, { recursive: true });
            this.controlDirectoryHandle = await this.directoryHandle.getDirectoryHandle(controlDirectoryName, { create: true });
        }
    }

    // Align the fragment links with the synced elements currently in the DOM. Links of elements
    // that were only moved are kept.
    async refreshFragmentLinks() {
        let linkByElement = new Map(this.fragmentLinks.map((link) => [link.fragment.element, link]));
        this.fragmentLinks = [];
        for (const element of document.body.querySelectorAll(syncedElementSelector)) {
            if (!isSyncedElement(element)) continue;
            this.fragmentLinks.push(linkByElement.get(element) || new FragmentLink(element));
        }
        // Read every source before filesystem reconciliation. Unknown languages
        // with text sources work without requiring their runtime to initialize.
        await Promise.all(this.fragmentLinks.map((link) => link.onFragmentUpdated()));
    }

    async runSyncWorker() {
        this.workerActive = true;
        this.resetDiskState();

        try {
            await this.prepareSyncDirectory();
            if (!this.workerActive || !this.controlDirectoryHandle) return;

            let authoritativeSyncPending = true;
            while (this.workerActive) {
                try {
                    await this.synchronizeTick(authoritativeSyncPending);
                    authoritativeSyncPending = false;
                    this.lastTickAt = Date.now();
                    if (this.isEnabled) this.syncState = 'syncing';
                } catch (error) {
                    console.error('Fragment Filesystem Sync tick failed; retrying', error);
                    if (this.isEnabled) this.syncState = 'error';
                }
                if (this.workerActive) await this.waitForNextSyncTick();
            }
        } finally {
            this.cleanupSyncWorker();
        }
    }

    disableSyncing() {
        let wasEnabled = this.isEnabled || this.isSyncing || this.lockRequestPromise;
        this.isEnabled = false;
        this.syncState = 'disabled';
        this.stopHolderProbe();
        this.lockAbortController?.abort();
        this.requestSyncWorkerStop();
        if (!this.isSyncing) this.directoryHandle = false;
        if (wasEnabled) console.log('Stopped Fragment Filesystem Sync in this tab');
    }

    requestSyncWorkerStop() {
        this.workerActive = false;
        if (this.updater) clearTimeout(this.updater);
        this.updater = false;
        if (this.syncDelayResolver) {
            let resolve = this.syncDelayResolver;
            this.syncDelayResolver = false;
            resolve();
        }
    }

    waitForNextSyncTick() {
        return new Promise((resolve) => {
            this.syncDelayResolver = resolve;
            this.updater = setTimeout(() => {
                this.updater = false;
                this.syncDelayResolver = false;
                resolve();
            }, 1000);
        });
    }

    cleanupSyncWorker() {
        this.requestSyncWorkerStop();
        this.fragmentLinks = [];
        this.pathMapping = new Map();
        this.nodeMapping = new Map();
        this.resetDiskState();
        this.controlDirectoryHandle = false;
        if (!this.isEnabled) this.directoryHandle = false;
    }

    resetDiskState() {
        this.lastKnownDiskAttributes = {};
        this.lastInvalidDiskAttributes = undefined;
        this.lastKnownDiskDomOrder = undefined;
        this.lastInvalidDiskDomOrder = undefined;
        this.lastKnownDiskBootConfig = undefined;
    }

    destroy() {
        this.isDestroyed = true;
        this.disableSyncing();
        this.coordinationChannel?.close();
        this.coordinationChannel = false;
    }

    async synchronizeTick(webstrateAuthoritative = false) {
        await this.refreshFragmentLinks();
        let metaFileHandle = await getOrCreateFSFile(this.controlDirectoryHandle, metaFileName, webstrateAuthoritative);
        let metaFile = await metaFileHandle.getFile();
        let oldMeta = {};
        try {
            oldMeta = JSON.parse(await metaFile.text());
        } catch (error) {
            // Ignore this, just create a new one.
        }
        let metaChangeDetector = JSON.stringify(oldMeta.paths);
        this.restorePathMappingsFromMeta(oldMeta);

        if (!webstrateAuthoritative && oldMeta.paths) await this.synchronizeFSOperations(oldMeta);
        await this.synchronizeWSFragments(webstrateAuthoritative, oldMeta);
        await this.synchronizeDomOrder(webstrateAuthoritative);
        await this.synchronizeAttributes(webstrateAuthoritative);
        await this.synchronizeBootConfig(webstrateAuthoritative);
        await this.synchronizeReadme();

        let meta = { metaVersion: 3, version: webstrate.version, lastMetaSync: new Date().getTime(), paths: {}, location: location.pathname };
        for (const [path, part] of this.pathMapping) {
            let entryMeta = { wid: part.node.webstrate.id, basePath: part.basePath };
            if (part.link) {
                entryMeta.type = "fragment";
                entryMeta.fragmentLastModified = part.link.elementLastModified;
                // The contents both sides agreed on, plus the file stats they were observed with
                entryMeta.hash = part.syncedHash;
                entryMeta.fileLastModified = part.fileLastModified;
                entryMeta.fileSize = part.fileSize;
                if (part.link.isScript) entryMeta.element = "script";
            } else {
                entryMeta.type = "directory";
            }
            // Snapshot of the attributes that a file renamed on disk gets back, matched on the
            // content hash. ffs.attributes.json cannot recover them because it is keyed by path.
            entryMeta.attributes = getElementAttributes(part.node);
            meta.paths[path] = entryMeta;
        };
        if (webstrateAuthoritative || metaChangeDetector != JSON.stringify(meta.paths)) {
            await writeFile(metaFileHandle, JSON.stringify(meta));
        }
    }

    restorePathMappingsFromMeta(meta) {
        if (this.pathMapping.size > 0 || meta.location !== location.pathname || !meta.paths) return;

        let fragmentLinkMap = new Map();
        this.fragmentLinks.forEach((link) => fragmentLinkMap.set(link.fragment.element, link));
        for (const [path, entry] of Object.entries(meta.paths)) {
            let node;
            let link;
            if (entry.type === 'directory') {
                node = findFolderNodeByWSID(entry.wid);
            } else if (entry.type === 'fragment') {
                node = findFragmentNodeByWSID(entry.wid);
                link = fragmentLinkMap.get(node);
                if (!link) continue;
            }
            if (!node) continue;
            this.pathMapping.set(path, { node: node, link: link, basePath: entry.basePath });
            this.nodeMapping.set(node, path);
        }
    }

    async synchronizeFSOperations(oldMeta) {
        // On a case-insensitive filesystem, a file or folder can still carry the case of an
        // older name, e.g., when it could not be renamed after a case-only rename in the DOM.
        let metaPathByKey = new Map();
        for (const path of Object.keys(oldMeta.paths)) metaPathByKey.set(getPathKey(path), path);
        let getMetaEntry = (path) => {
            if (Object.hasOwn(oldMeta.paths, path)) return oldMeta.paths[path];
            let metaPath = metaPathByKey.get(getPathKey(path));
            return metaPath ? oldMeta.paths[metaPath] : undefined;
        };

        async function addElementFromOldFS(path, element, type) {
            let parentPath = path.substring(0, path.lastIndexOf("/"));
            let parentNode = false;
            if (parentPath == "") {
                parentNode = document.body;
            } else if (getMetaEntry(parentPath)) {
                let wsNode = findFolderNodeByWSID(getMetaEntry(parentPath).wid);
                if (wsNode) parentNode = wsNode;
            }

            if (!parentNode) {
                console.log("Couldn't map parent folder, giving up on adding", path);
            } else {
                // TODO: Check for collisions/duplicates here
                let name = path.split("/");
                name = name[name.length - 1];
                if (type === "directory") {
                    // Only packages carry an extension, other folder names may contain dots
                    if (element.nodeName === "WPM-PACKAGE") name = name.substring(0, name.length - ".wpm".length);
                } else {
                    let extensionLocation = name.lastIndexOf(".");
                    name = name.substring(0, (extensionLocation != -1) ? extensionLocation : undefined);
                }

                element.setAttribute("name", name);
                parentNode.appendChild(element);
                WPMv2.stripProtection(element);

                // continue after webstrates id generation
                await new Promise(resolve => setTimeout(resolve, 0));
                oldMeta.paths[path] = {
                    wid: element.webstrate.id,
                    type: type
                };
                metaPathByKey.set(getPathKey(path), path);
            }
        }

        // New files whose contents may identify them as a renamed or moved fragment
        let renameCandidates = [];

        await traverseDirectoryStructure("", this.directoryHandle, async (path, name, parent, entry) => {
            if (path === '/' + controlDirectoryName) return false;
            if (!getMetaEntry(path) && isHiddenName(name)) return false;

            if (!getMetaEntry(path)) {
                let newFolderElement;
                if (name.endsWith(".wpm")) {
                    newFolderElement = document.createElement("wpm-package");
                } else {
                    newFolderElement = document.createElement("code-folder");
                }
                await addElementFromOldFS(path, newFolderElement, "directory");
            }

            let metaEntry = getMetaEntry(path);
            if (metaEntry) metaEntry.seen = true;
            return true;
        }, async (path, name, parent, entry) => {
            if (!getMetaEntry(path)) {
                if (path === '/ffs.meta' || path === '/ffs.attributes.json' || path === '/ffs.dom-order.json') return;
                if (isHiddenName(name)) return;
                let extension = name.substring(name.lastIndexOf(".") + 1);
                let type = Object.keys(extensionTypes).find(key => extensionTypes[key] == extension);
                if (FragmentFilesystemSync.DEBUG) console.log("New file spotted", extension, type, path, name, parent, entry);
                if (type) {
                    let fragmentElement = document.createElement("code-fragment");
                    fragmentElement.setAttribute("data-type", type);
                    await addElementFromOldFS(path, fragmentElement, "fragment");

                    let file = await entry.getFile();
                    let contents = await file.text();
                    if (contents.length > 0) renameCandidates.push({ element: fragmentElement, hash: await sha256(contents) });
                }
            }

            // Contents are synchronized in synchronizeWSFragments, where both sides of the file are known
            let metaEntry = getMetaEntry(path);
            if (metaEntry) metaEntry.seen = true;
        });

        // A new file is a rename or move when a fragment with the same contents disappeared from
        // disk. Fragments whose files still exist are not considered, so copying a file does not
        // duplicate attributes such as id. Each disappeared fragment is claimed only once.
        let claimedEntries = new Set();
        for (const candidate of renameCandidates) {
            if (FragmentFilesystemSync.DEBUG) console.log("Looking for ", candidate.hash);
            let original = Object.values(oldMeta.paths).find((p) => {
                return p.type == "fragment" && !p.seen && !claimedEntries.has(p) && p.hash == candidate.hash;
            });
            // Script attributes such as type have different meanings on fragments
            if (!original || original.element === "script") continue;
            claimedEntries.add(original);
            let attributes = original.attributes || getElementAttributes(findFragmentNodeByWSID(original.wid));
            for (const [attr, value] of Object.entries(attributes)) {
                // The filename determines the renamed fragment's name.
                if (attr === 'name' || !shouldSyncAttribute(attr)) continue;
                candidate.element.setAttribute(attr, value);
            }
        }

        // Remove elements whose files or folders were deleted. Sorted, so that folders come before
        // their contents, which are removed from the DOM together with the folder.
        let deletedDirPaths = [];
        for (const path of Object.keys(oldMeta.paths).sort()) {
            let entry = oldMeta.paths[path];
            if (entry.seen) continue;
            if (deletedDirPaths.some((dirPath) => path.startsWith(dirPath + '/'))) continue;
            if (FragmentFilesystemSync.DEBUG) console.log("Detected deleted path in FS", path);
            switch (entry.type) {
                case "directory":
                    deletedDirPaths.push(path);
                    let wsDirNode = findFolderNodeByWSID(entry.wid);
                    if (!wsDirNode) {
                        console.log("Couldn't find deleted directory in webstrate", entry);
                    } else {
                        wsDirNode.remove();
                    }
                    break;
                case "fragment":
                    let wsFragNode = findFragmentNodeByWSID(entry.wid);
                    if (!wsFragNode) {
                        console.log("Couldn't find deleted fragment in webstrate", entry);
                    } else {
                        wsFragNode.remove();
                    }
                    break;
                default:
                    console.log("Unknown entry type deleted", entry)
            }
        }
    }

    async synchronizeWSFragments(webstrateAuthoritative = false, oldMeta = {}) {
        let sanitizeFileName = (rawName) => rawName.replace(/[^()a-z0-9.#\-_ ]/gi, '_');
        let previousPathMapping = this.pathMapping;
        let previousNodeMapping = this.nodeMapping;
        // Paths are compared case-insensitively, because the filesystems on macOS and Windows
        // are, and two paths differing only in case would share a single file on disk.
        let reservedPreviousPaths = new Set(Array.from(previousNodeMapping.values(), getPathKey));
        let newPathMapping = new Map();
        let newNodeMapping = new Map();
        let usedPathKeys = new Set();

        let fragmentLinks = this.fragmentLinks;
        let fragmentLinkMap = new Map();
        fragmentLinks.forEach((link) => {
            fragmentLinkMap.set(link.fragment.element, link);
        });

        let allocatePath = function allocatePath(node, basePath, createCandidate) {
            let previousPath = previousNodeMapping.get(node);
            let previousPart = previousPathMapping.get(previousPath);
            let matchesPreviousBase = previousPart?.basePath === basePath ||
                (previousPart?.basePath === undefined && isCollisionPathVariant(previousPath, basePath));
            let ownPreviousPathKey = previousPath ? getPathKey(previousPath) : undefined;
            if (previousPath && matchesPreviousBase && !usedPathKeys.has(ownPreviousPathKey)) {
                usedPathKeys.add(ownPreviousPathKey);
                return previousPath;
            }

            let path;
            let pathKey;
            let counter = 0;
            do {
                path = createCandidate(counter);
                pathKey = getPathKey(path);
                counter++;
            } while (
                usedPathKeys.has(pathKey) ||
                // A node may keep its own previous path in a different case, e.g., when renamed from foo to Foo
                (reservedPreviousPaths.has(pathKey) && pathKey !== ownPreviousPathKey) ||
                pathKey === getPathKey('/' + controlDirectoryName)
            );
            usedPathKeys.add(pathKey);
            return path;
        };

        let registerElements = function registerElements(currentPath, currentElement) {
            if (folderElements.includes(currentElement.nodeName)) {
                let extension = '';
                if (currentElement.nodeName === 'WPM-PACKAGE') extension = '.wpm';
                let pathName = sanitizeFileName(getNodeName(currentElement));
                let basePath = currentPath + '/' + pathName + extension;
                let path = allocatePath(currentElement, basePath, (counter) => {
                    return currentPath + '/' + pathName + (counter > 0 ? '_' + counter : '') + extension;
                });
                newPathMapping.set(path, { node: currentElement, basePath: basePath });
                newNodeMapping.set(currentElement, path);
                currentPath = path;
            } else if (isSyncedElement(currentElement)) {
                let link = fragmentLinkMap.get(currentElement);
                if (!link) {
                    // Pick up fragments that were added since the links were refreshed
                    link = new FragmentLink(currentElement);
                    fragmentLinks.push(link);
                    fragmentLinkMap.set(currentElement, link);
                }
                if (link) {
                    let pathName = sanitizeFileName(link.getRawName());
                    let extension = '.' + link.getExtension();
                    let basePath = currentPath + '/' + pathName + extension;
                    let fragmentPath = allocatePath(currentElement, basePath, (counter) => {
                        return currentPath + '/' + pathName + (counter > 0 ? '_' + counter : '') + extension;
                    });
                    newPathMapping.set(fragmentPath, { node: link.fragment.element, link: link, basePath: basePath });
                    newNodeMapping.set(link.fragment.element, fragmentPath);
                }
            }
            for (let i = 0; i < currentElement.children.length; i++) {
                registerElements(currentPath, currentElement.children[i]);
            }
        };
        registerElements("", document.body);
        this.nodeMapping = newNodeMapping;
        this.pathMapping = newPathMapping;

        // Create the directories, parents before children, and group the files by directory
        let paths = Array.from(this.pathMapping.keys()).sort();
        let sortedDirs = [{ path: "", handle: this.directoryHandle }];
        let filePathsByDir = new Map();
        for (const path of paths) {
            let entity = this.pathMapping.get(path);
            if (entity.link) {
                let dirPath = path.substring(0, path.lastIndexOf('/'));
                if (!filePathsByDir.has(dirPath)) filePathsByDir.set(dirPath, []);
                filePathsByDir.get(dirPath).push(path);
            } else {
                sortedDirs.push({ path: path, handle: await getOrCreateFSDirectory(this.directoryHandle, path, webstrateAuthoritative) });
            }
        }

        // Synchronize the contents of the files in each directory
        for (const dir of sortedDirs) {
            if (!dir.handle) {
                console.log("Skipping file sync because directory could not be found", dir);
                continue;
            }
            for (const path of filePathsByDir.get(dir.path) || []) {
                let entity = this.pathMapping.get(path);
                let previousEntry = oldMeta.paths?.[path];
                if (previousEntry?.type === 'fragment') {
                    // Carry the last known sync state over in case the file cannot be opened below
                    entity.syncedHash = previousEntry.hash;
                    entity.fileLastModified = previousEntry.fileLastModified;
                    entity.fileSize = previousEntry.fileSize;
                } else {
                    previousEntry = undefined;
                }

                // A single fragment or file that cannot be synchronized must not stop the others
                try {
                    let fileWasJustCreated = false;
                    let fileName = path.substring(path.lastIndexOf('/') + 1);
                    let fileHandle;
                    try {
                        fileHandle = await dir.handle.getFileHandle(fileName);
                    } catch (ex) {
                        if (webstrateAuthoritative && ex?.name === 'TypeMismatchError') {
                            await dir.handle.removeEntry(fileName, { recursive: true });
                        } else if (ex?.name !== 'NotFoundError') {
                            throw ex;
                        }
                        try {
                            fileHandle = await dir.handle.getFileHandle(fileName, { create: true });
                            if (FragmentFilesystemSync.DEBUG) console.log("Creating new file in FS because it didnt exist", path)
                            fileWasJustCreated = true;
                        } catch (ex2) {
                            console.log("Cannot write file, skipping", path, ex2);
                        }
                    }
                    if (!fileHandle) continue;

                    await synchronizeFragmentContents(entity, fileHandle, previousEntry, fileWasJustCreated, webstrateAuthoritative);
                    entity.link.syncWarning = undefined;
                } catch (error) {
                    if (!(error instanceof UnsyncableFragmentError) && error?.name !== 'TypeMismatchError') throw error;
                    let warning = error instanceof UnsyncableFragmentError
                        ? error.message
                        : 'A folder exists on disk where the file ' + path + ' is expected; remove or rename it';
                    if (entity.link.syncWarning !== warning) {
                        console.warn('Fragment Filesystem Sync skipped ' + path + ': ' + warning);
                    }
                    entity.link.syncWarning = warning;
                }
            }
        }

        // Check if FS has fragments/dirs that should be deleted
        let pathByKey = new Map();
        for (const path of this.pathMapping.keys()) pathByKey.set(getPathKey(path), path);
        let unknownPathDeleter = async (path, name, parent, entry) => {
            if (path === '/' + controlDirectoryName) return false;
            if (this.pathMapping.has(path)) return true;
            // Hidden entries belong to other tools, e.g., .git or editor settings
            if (isHiddenName(name)) return false;

            // On a case-insensitive filesystem, an entry whose name only differs in case from a
            // mapped path is the mapped file or folder itself, e.g., after renaming foo to Foo.
            let mappedPath = pathByKey.get(getPathKey(path));
            if (mappedPath && await isSameEntryAs(parent, entry, getPathName(mappedPath))) {
                try {
                    await entry.move(getPathName(mappedPath));
                } catch (error) {
                    // Renaming is not supported everywhere; the entry is still matched by its key
                }
                return true;
            }

            await parent.removeEntry(name, { recursive: true });
            return false;
        };
        await traverseDirectoryStructure("", this.directoryHandle, unknownPathDeleter, unknownPathDeleter);
    }

    getDomOrderGroups() {
        let groups = [{ path: '/', node: document.body }];
        for (const [path, part] of this.pathMapping) {
            if (!part.link) groups.push({ path: path, node: part.node });
        }
        return groups.map((group) => {
            return {
                path: group.path,
                node: group.node,
                children: Array.from(group.node.children).filter((child) => {
                    return isManagedElement(child) && this.nodeMapping.has(child);
                })
            };
        });
    }

    buildDomOrder() {
        let domOrder = {};
        this.getDomOrderGroups().forEach((group) => {
            domOrder[group.path] = group.children.map((child) => getPathName(this.nodeMapping.get(child)));
        });
        return domOrder;
    }

    applyDomOrder(diskDomOrder) {
        this.getDomOrderGroups().forEach((group) => {
            if (!Object.prototype.hasOwnProperty.call(diskDomOrder, group.path)) return;

            let childByName = new Map();
            group.children.forEach((child) => childByName.set(getPathName(this.nodeMapping.get(child)), child));
            let seenChildren = new Set();
            let desiredChildren = [];
            diskDomOrder[group.path].forEach((childName) => {
                let child = childByName.get(childName);
                if (!child || seenChildren.has(child)) return;
                seenChildren.add(child);
                desiredChildren.push(child);
            });
            group.children.forEach((child) => {
                if (!seenChildren.has(child)) desiredChildren.push(child);
            });
            reorderManagedChildSlots(group.node, group.children, desiredChildren);
        });
    }

    async synchronizeDomOrder(webstrateAuthoritative = false) {
        let diskRawText;
        let diskDomOrder;
        try {
            let fileHandle = await this.controlDirectoryHandle.getFileHandle(domOrderFileName);
            let file = await fileHandle.getFile();
            diskRawText = await file.text();
        } catch (error) {
            if (error?.name !== 'NotFoundError') throw error;
        }

        if (!webstrateAuthoritative && diskRawText !== undefined) {
            try {
                diskDomOrder = JSON.parse(diskRawText);
                if (!isValidDomOrder(diskDomOrder)) throw new Error('Expected an object whose values are arrays of child names');
            } catch (error) {
                if (diskRawText !== this.lastInvalidDiskDomOrder) {
                    console.warn('Ignoring invalid Fragment Filesystem Sync DOM order file', error);
                }
                this.lastInvalidDiskDomOrder = diskRawText;
                return;
            }
        }
        this.lastInvalidDiskDomOrder = undefined;

        let diskChanged = !webstrateAuthoritative && diskDomOrder !== undefined &&
            JSON.stringify(diskDomOrder) !== JSON.stringify(this.lastKnownDiskDomOrder);
        if (diskChanged) this.applyDomOrder(diskDomOrder);

        let finalDomOrder = this.buildDomOrder();
        let outputJSON = JSON.stringify(finalDomOrder, null, 4) + '\n';
        if (outputJSON !== diskRawText) {
            let fileHandle = await getOrCreateFSFile(this.controlDirectoryHandle, domOrderFileName, webstrateAuthoritative);
            await writeFile(fileHandle, outputJSON);
        }
        this.lastKnownDiskDomOrder = JSON.parse(JSON.stringify(finalDomOrder));
    }

    async synchronizeAttributes(webstrateAuthoritative = false) {
        let diskRawText = '';
        let diskAttributes = {};
        try {
            let fileHandle = await this.controlDirectoryHandle.getFileHandle(attributesFileName);
            let file = await fileHandle.getFile();
            diskRawText = await file.text();
        } catch (error) {
            // A missing file is created from the DOM below
            if (error?.name !== 'NotFoundError') throw error;
        }

        if (!webstrateAuthoritative && diskRawText.trim().length > 0) {
            try {
                let nestedAttributes = JSON.parse(diskRawText);
                if (typeof nestedAttributes !== 'object' || nestedAttributes === null || Array.isArray(nestedAttributes)) {
                    throw new Error('Expected an object mirroring the synchronized folders and files');
                }
                diskAttributes = nestedToFlatAttributes(nestedAttributes);
            } catch (error) {
                // Keep the file, e.g., while it is being edited, instead of overwriting the edit
                if (diskRawText !== this.lastInvalidDiskAttributes) {
                    console.warn('Ignoring invalid Fragment Filesystem Sync attributes file until it is corrected', error);
                }
                this.lastInvalidDiskAttributes = diskRawText;
                return;
            }
        }
        this.lastInvalidDiskAttributes = undefined;

        if (!webstrateAuthoritative) {
            // Apply disk edits to the DOM
            for (const [path, diskAttrs] of Object.entries(diskAttributes)) {
                let part = this.pathMapping.get(path);
                if (!part) continue;
                if (typeof diskAttrs !== 'object' || diskAttrs === null) continue;

                let lastKnown = this.lastKnownDiskAttributes[path] || {};

                let attributeNames = new Set([...Object.keys(lastKnown), ...Object.keys(diskAttrs)]);
                for (const attr of attributeNames) {
                    // Never apply or remove runtime-only attributes
                    if (!shouldSyncAttribute(attr)) continue;
                    let hasDiskValue = Object.hasOwn(diskAttrs, attr);
                    let hasLastKnownValue = Object.hasOwn(lastKnown, attr);
                    let diskValue = hasDiskValue ? diskAttrs[attr] : undefined;
                    let lastKnownValue = hasLastKnownValue ? lastKnown[attr] : undefined;

                    // Only apply if this attribute actually changed on disk since last sync
                    if (hasDiskValue !== hasLastKnownValue || diskValue !== lastKnownValue) {
                        if (!hasDiskValue) {
                            if (part.node.hasAttribute(attr)) {
                                part.node.removeAttribute(attr);
                            }
                        } else {
                            let currentDOMValue = part.node.getAttribute(attr);
                            if (currentDOMValue !== diskValue) {
                                part.node.setAttribute(attr, diskValue);
                            }
                        }
                    }
                }
            }
        }

        // Build current DOM attributes from pathMapping (after potential disk-to-DOM updates)
        let finalAttributes = {};
        for (const path of this.pathMapping.keys()) {
            let part = this.pathMapping.get(path);
            let attrs = getElementAttributes(part.node);
            if (Object.keys(attrs).length > 0) {
                finalAttributes[path] = attrs;
            }
        }

        let nestedOutput = flatToNestedAttributes(finalAttributes);
        let outputJSON = JSON.stringify(nestedOutput, null, 4) + '\n';
        if (outputJSON !== diskRawText) {
            let fileHandle = await getOrCreateFSFile(this.controlDirectoryHandle, attributesFileName, webstrateAuthoritative);
            await writeFile(fileHandle, outputJSON);
        }

        // Update last known disk state to detect future user edits
        this.lastKnownDiskAttributes = JSON.parse(JSON.stringify(finalAttributes));
    }

    // The README is only exported: disk edits are overwritten and a deleted file is restored
    async synchronizeReadme() {
        let diskRawText;
        try {
            let fileHandle = await this.controlDirectoryHandle.getFileHandle(readmeFileName);
            let file = await fileHandle.getFile();
            diskRawText = await file.text();
        } catch (error) {
            if (error?.name !== 'NotFoundError' && error?.name !== 'TypeMismatchError') throw error;
        }
        if (diskRawText === readmeText) return;

        let fileHandle = await getOrCreateFSFile(this.controlDirectoryHandle, readmeFileName, true);
        await writeFile(fileHandle, readmeText);
    }

    async synchronizeBootConfig(webstrateAuthoritative = false) {
        let bootConfigElement = document.querySelector(bootConfigSelector);
        if (!bootConfigElement) {
            if (webstrateAuthoritative) {
                try {
                    await this.controlDirectoryHandle.removeEntry(bootConfigFileName, { recursive: true });
                } catch (error) {
                    if (error?.name !== 'NotFoundError') throw error;
                }
                this.lastKnownDiskBootConfig = undefined;
            }
            return;
        }

        let diskRawText;
        try {
            let fileHandle = await this.controlDirectoryHandle.getFileHandle(bootConfigFileName);
            let file = await fileHandle.getFile();
            diskRawText = await file.text();
        } catch (ex) {
            // File does not exist yet, so it will be created from the DOM below
        }

        // A disk edit wins when both disk and DOM changed since the previous tick
        let diskChanged = !webstrateAuthoritative && diskRawText !== undefined && diskRawText !== this.lastKnownDiskBootConfig;
        if (diskChanged && bootConfigElement.textContent !== diskRawText) {
            bootConfigElement.textContent = diskRawText;
        }

        let finalRawText = bootConfigElement.textContent;
        if (diskRawText !== finalRawText) {
            let fileHandle = await getOrCreateFSFile(this.controlDirectoryHandle, bootConfigFileName, webstrateAuthoritative);
            await writeFile(fileHandle, finalRawText);
        }

        this.lastKnownDiskBootConfig = finalRawText;
    }
}

// A fragment whose contents cannot be read or written safely; it is skipped, not the whole tick
class UnsyncableFragmentError extends Error {
    constructor(message) {
        super(message);
        this.name = 'UnsyncableFragmentError';
    }
}

class RawFragmentSource {
    constructor(element) {
        this.element = element;
    }

    get type() {
        return this.element.getAttribute('data-type') || 'text/plain';
    }

    getTextNode() {
        if (this.element.children.length !== 0) {
            throw new UnsyncableFragmentError('cannot safely synchronize an unregistered fragment with nested elements: ' + getNodeName(this.element));
        }
        return this.element.firstChild?.nodeType === 3 ? this.element.firstChild : this.element;
    }

    get raw() {
        const node = this.getTextNode();
        return node.nodeType === 3 ? node.nodeValue : node.textContent;
    }

    set raw(value) {
        const node = this.getTextNode();
        if (node.nodeType === 3) node.nodeValue = value;
        else node.textContent = value;
    }
}

class ScriptSource extends RawFragmentSource {
    get type() {
        return this.element.getAttribute('type') || 'text/javascript';
    }

    get extension() {
        return scriptExtensionTypes[this.type.toLowerCase()] || extensionTypes[this.type] || 'txt';
    }
}

class FragmentLink {
    constructor(element) {
        this.element = element;
        this.isScript = element.nodeName === 'SCRIPT';
        this.rawSource = this.isScript ? new ScriptSource(element) : new RawFragmentSource(element);
        this.elementLastModified = Date.now();
    }

    get fragment() {
        return this.element.fragment || this.rawSource;
    }

    async onFragmentUpdated() {
        // Record when the contents genuinely changed, for the metadata file
        let previousHash = this.hash;
        let newHash;
        try {
            newHash = await this.getContentHash();
        } catch (error) {
            // Reported and skipped when the fragment's file is synchronized
            if (error instanceof UnsyncableFragmentError) return;
            throw error;
        }
        if (previousHash !== undefined && newHash !== previousHash) {
            this.elementLastModified = new Date().getTime();
        }
    }

    async getContentHash(contents = this.fragment.raw) {
        // Memoized, because every sync tick hashes contents that usually did not change
        if (this.hash === undefined || this.hashedContents !== contents) {
            let hash = await sha256(contents);
            this.hash = hash;
            this.hashedContents = contents;
            return hash;
        }
        return this.hash;
    }

    getRawName() {
        let name = getNodeName(this.fragment.element);
        if (name) return name;
        if (this.isScript) return 'script';
        return this.fragment.type.substring(this.fragment.type.lastIndexOf('/') + 1);
    }

    getExtension() {
        if (this.isScript) return this.rawSource.extension;
        let extension = extensionTypes[this.fragment.type];
        if (!extension) extension = "txt";
        return extension;
    }
}


function recordSyncedFragmentState(entity, file, contentHash) {
    entity.syncedHash = contentHash;
    entity.fileLastModified = file.lastModified;
    entity.fileSize = file.size;
}

async function writeFragmentFile(entity, fileHandle, contents, contentHash) {
    await writeFile(fileHandle, contents);
    recordSyncedFragmentState(entity, await fileHandle.getFile(), contentHash);
}

/**
 * Synchronizes the contents of a single fragment and its file in both directions.
 *
 * The side that changed since the previous tick wins, which is decided on content hashes rather
 * than on timestamps: the meta file records the hash of the contents both sides last agreed on.
 * The recorded file stats are only used to skip reading files that were not touched on disk.
 */
async function synchronizeFragmentContents(entity, fileHandle, previousEntry, fileWasJustCreated, webstrateAuthoritative) {
    let fragmentContents = entity.link.fragment.raw;
    let fragmentHash = await entity.link.getContentHash(fragmentContents);
    let syncedHash = previousEntry?.hash;

    if (fileWasJustCreated) {
        await writeFragmentFile(entity, fileHandle, fragmentContents, fragmentHash);
        return;
    }

    let file = await fileHandle.getFile();
    let fileUntouched = syncedHash !== undefined &&
        previousEntry.fileLastModified === file.lastModified &&
        previousEntry.fileSize === file.size;
    if (fileUntouched && !webstrateAuthoritative) {
        // The file still is what we wrote or read last, so only the fragment can have changed
        if (fragmentHash === syncedHash) {
            recordSyncedFragmentState(entity, file, syncedHash);
        } else {
            await writeFragmentFile(entity, fileHandle, fragmentContents, fragmentHash);
        }
        return;
    }

    let fileContents = await file.text();
    if (fileContents === fragmentContents) {
        // Both sides already agree, only the file stats need to be refreshed
        recordSyncedFragmentState(entity, file, fragmentHash);
        return;
    }
    if (webstrateAuthoritative || previousEntry === undefined) {
        // The webstrate wins while resuming, and for files we have no synchronized state for
        await writeFragmentFile(entity, fileHandle, fragmentContents, fragmentHash);
        return;
    }

    let fileHash = await sha256(fileContents);
    if (syncedHash !== undefined && fileHash === syncedHash) {
        // Only the fragment changed since the last tick
        await writeFragmentFile(entity, fileHandle, fragmentContents, fragmentHash);
        return;
    }

    // The file changed on disk, which also wins when the fragment changed as well
    entity.link.fragment.raw = fileContents;
    recordSyncedFragmentState(entity, file, fileHash);
}

function getNodeName(node) {
    let name = node.hasAttribute("name") ? node.getAttribute("name").trim() : "";
    if (name.length > 0) return name;
    let id = node.hasAttribute("id") ? node.getAttribute("id").trim() : "";
    if (id.length > 0) return "#" + id;
    if (folderElements.includes(node.nodeName)) return node.nodeName.toLowerCase();
    return false;
}

function findFolderNodeByWSID(wsid) {
    return Array.from(document.querySelectorAll(folderElements.join(","))).find(element => element.webstrate?.id == wsid);
}
function findFragmentNodeByWSID(wsid) {
    return Array.from(document.querySelectorAll(syncedElementSelector)).find(element => element.webstrate?.id == wsid);
}

/**
 * Inline scripts are synchronized when they belong to a folder, which is where packages keep
 * their bootstrap code. Scripts inside fragments are part of the fragment contents instead.
 */
function isSyncedScript(element) {
    if (element.nodeName !== 'SCRIPT' || element.hasAttribute('src')) return false;
    let container = element.parentElement?.closest('code-fragment, ' + folderElements.join(','));
    return !!container && folderElements.includes(container.nodeName);
}

function isHiddenName(name) {
    return name.startsWith('.');
}

function isSyncedElement(element) {
    return element.nodeName === 'CODE-FRAGMENT' || isSyncedScript(element);
}

function isManagedElement(element) {
    return isSyncedElement(element) || folderElements.includes(element.nodeName);
}

function getPathName(path) {
    return path.substring(path.lastIndexOf('/') + 1);
}

// Paths that only differ in case refer to the same entry on case-insensitive filesystems
function getPathKey(path) {
    return path.toLowerCase();
}

// Whether a directory entry is the same file or folder as the entry with another name in that
// directory, which is the case for names differing only in case on case-insensitive filesystems
async function isSameEntryAs(directoryHandle, entry, otherName) {
    try {
        let otherEntry = entry.kind === 'directory'
            ? await directoryHandle.getDirectoryHandle(otherName)
            : await directoryHandle.getFileHandle(otherName);
        return await entry.isSameEntry(otherEntry);
    } catch (error) {
        return false;
    }
}

function isCollisionPathVariant(path, basePath) {
    if (!path || !basePath) return false;
    if (path === basePath) return true;
    let escapeRegExp = (value) => value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    if (new RegExp('^' + escapeRegExp(basePath) + '_\\d+$').test(path)) return true;

    let extensionLocation = basePath.lastIndexOf('.');
    let directoryLocation = basePath.lastIndexOf('/');
    if (extensionLocation <= directoryLocation) return false;
    let stem = basePath.substring(0, extensionLocation);
    let extension = basePath.substring(extensionLocation);
    return new RegExp('^' + escapeRegExp(stem) + '_\\d+' + escapeRegExp(extension) + '$').test(path);
}

function isValidDomOrder(domOrder) {
    if (typeof domOrder !== 'object' || domOrder === null || Array.isArray(domOrder)) return false;
    return Object.entries(domOrder).every(([path, childNames]) => {
        return path.startsWith('/') && Array.isArray(childNames) && childNames.every((childName) => typeof childName === 'string');
    });
}

function reorderManagedChildSlots(parentNode, currentChildren, desiredChildren) {
    if (currentChildren.every((child, index) => child === desiredChildren[index])) return;

    let managedChildren = new Set(currentChildren);
    let desiredIndex = 0;
    let finalChildren = Array.from(parentNode.children).map((child) => {
        return managedChildren.has(child) ? desiredChildren[desiredIndex++] : child;
    });
    finalChildren.forEach((child, index) => {
        let currentChild = parentNode.children[index];
        if (currentChild !== child) parentNode.insertBefore(child, currentChild);
    });
}

async function getOrCreateFSDirectory(base, path, replaceMismatchedEntry = false) {
    let directories = path.split("/");
    let currentDir = base;
    for (let directory of directories) {
        if (directory.length === 0) continue; // skip initial slash
        try {
            currentDir = await currentDir.getDirectoryHandle(directory, { create: true })
        } catch (error) {
            if (!replaceMismatchedEntry || error?.name !== 'TypeMismatchError') throw error;
            await currentDir.removeEntry(directory, { recursive: true });
            currentDir = await currentDir.getDirectoryHandle(directory, { create: true });
        }
    }
    return currentDir;
}

async function writeFile(fileHandle, contents) {
    const writable = await fileHandle.createWritable();
    await writable.write(contents);
    await writable.close();
}

async function getOrCreateFSFile(directoryHandle, fileName, replaceMismatchedEntry = false) {
    try {
        return await directoryHandle.getFileHandle(fileName, { create: true });
    } catch (error) {
        if (!replaceMismatchedEntry || error?.name !== 'TypeMismatchError') throw error;
        await directoryHandle.removeEntry(fileName, { recursive: true });
        return directoryHandle.getFileHandle(fileName, { create: true });
    }
}

async function traverseDirectoryStructure(currentPath, dirHandle, dirCallback, fileCallback) {
    for await (let [name, entry] of dirHandle.entries()) {
        let newPath = currentPath + "/" + name
        if (entry instanceof FileSystemFileHandle) {
            await fileCallback(newPath, name, dirHandle, entry);
        } else if (entry instanceof FileSystemDirectoryHandle) {
            if (await dirCallback(newPath, name, dirHandle, entry)) {
                await traverseDirectoryStructure(newPath, entry, dirCallback, fileCallback);
            }
        }
    }
}

function shouldSyncAttribute(name) {
    const normalizedName = name.toLowerCase();
    return normalizedName !== 'name' && !normalizedName.startsWith('transient-');
}

function getElementAttributes(element) {
    return Object.fromEntries(Array.from(element?.attributes || [])
        .filter((attribute) => shouldSyncAttribute(attribute.name))
        .map((attribute) => [attribute.name, attribute.value]));
}

function flatToNestedAttributes(flatObj) {
    let nested = {};
    for (const [path, attrs] of Object.entries(flatObj)) {
        let parts = path.split('/').filter(p => p.length > 0);
        let current = nested;
        for (let i = 0; i < parts.length; i++) {
            if (!current[parts[i]]) current[parts[i]] = {};
            current = current[parts[i]];
        }
        current._attributes = attrs;
    }
    return nested;
}

function nestedToFlatAttributes(nested, currentPath) {
    let flat = {};
    if (currentPath === undefined) currentPath = '';
    for (const [key, value] of Object.entries(nested)) {
        if (key === '_attributes') continue;
        if (typeof value !== 'object' || value === null) continue;
        let path = currentPath + '/' + key;
        if (value._attributes && typeof value._attributes === 'object') {
            flat[path] = value._attributes;
        }
        Object.assign(flat, nestedToFlatAttributes(value, path));
    }
    return flat;
}

async function sha256(input) {
    const sourceBytes = new TextEncoder().encode(input);
    const digest = await crypto.subtle.digest("SHA-256", sourceBytes);
    const resultBytes = [...new Uint8Array(digest)];
    return resultBytes.map(x => x.toString(16).padStart(2, '0')).join("");
}

FragmentFilesystemSync.DEBUG = false;
if (FragmentFilesystemSync.isSupported()) {
    // Package installation must finish before reconciling files, but application
    // fragment autorun must not gate the recovery mechanism.
    wpm.onAllInstalled(() => {
        window.fragmentFilesystemSync = new FragmentFilesystemSync("FragmentFilesystemSync");
        window.FragmentFilesystemSync = FragmentFilesystemSync;

        // Register with Cauldron (when available)
        let items = [];
        fragmentFilesystemSync.onSyncStateChanged = () => {
            let menus = new Set();
            items.forEach((item) => {
                item.menuItemConfig._allMenuItems?.forEach((menuItem) => menus.add(menuItem.menu));
            });
            menus.forEach((menu) => menu.checkUpdate());
        };
        let registerMenuItem = function registerMenuItem() {
            if (items.length > 0) return;

            let onAction = async () => {
                if (fragmentFilesystemSync.syncState === 'permission') {
                    await fragmentFilesystemSync.grantPermission();
                } else if (fragmentFilesystemSync.syncState === 'blocked') {
                    await fragmentFilesystemSync.takeOverSyncing();
                } else if (fragmentFilesystemSync.isEnabled) {
                    await fragmentFilesystemSync.disableSyncingAcrossTabs();
                } else {
                    let directoryHandle = await fragmentFilesystemSync.popupDirectoryPicker();
                    if (directoryHandle) await fragmentFilesystemSync.enableSyncingAcrossTabs(directoryHandle);
                }
            };
            let menuStates = [
                {
                    state: 'disabled',
                    label: 'Fragments to Disk...',
                    tooltip: 'Choose a local folder and synchronize fragments to disk',
                    checked: false
                },
                {
                    state: 'starting',
                    label: 'Fragments to Disk — Starting',
                    tooltip: 'Preparing the first synchronization tick',
                    checked: true
                },
                {
                    state: 'syncing',
                    label: 'Fragments to Disk — Syncing in This Tab',
                    tooltip: 'This tab is synchronizing fragments to disk. Click to disable synchronization in all tabs',
                    checked: true
                },
                {
                    state: 'waiting',
                    label: 'Fragments to Disk — Syncing in Another Tab',
                    tooltip: 'Another tab is synchronizing fragments to disk. This tab will take over automatically if it closes. Click to disable synchronization in all tabs',
                    checked: true
                },
                {
                    state: 'blocked',
                    label: 'Fragments to Disk — Not Syncing, Blocked by Another Tab',
                    tooltip: 'Nothing is synchronizing: the sync lock is held by a browser context that does not respond or does not synchronize (for example a hidden, frozen or crashed tab, or one waiting for folder access). See the browser console for details. Click to take over synchronization in this tab',
                    checked: true
                },
                {
                    state: 'permission',
                    label: 'Fragments to Disk — Folder Access Needed',
                    tooltip: 'Not synchronizing: this tab needs read/write access to the sync folder. Click to grant access',
                    checked: true
                },
                {
                    state: 'error',
                    label: 'Fragments to Disk — Sync Paused',
                    tooltip: 'Synchronization failed in this tab; see the browser console for details. Click to disable synchronization in all tabs',
                    checked: true
                }
            ];

            menuStates.forEach((menuState) => {
                let menuItemConfig = {
                    label: menuState.label,
                    tooltip: menuState.tooltip,
                    group: 'Codestrates',
                    groupOrder: 200,
                    order: 200,
                    checked: () => menuState.checked,
                    onOpen: () => fragmentFilesystemSync.syncState === menuState.state,
                    onAction: onAction
                };
                let registration = MenuSystem.MenuManager.registerMenuItem('Cauldron.File.Sync', menuItemConfig);
                items.push({ registration: registration, menuItemConfig: menuItemConfig });
            });
        }

        // If Cauldron is there already, run it, otherwise wait
        if (typeof MenuSystem != 'undefined') {
            registerMenuItem();
        } else {
            EventSystem.registerEventCallback('Cauldron.OnInit', registerMenuItem);
        }

        wpm.onRemoved(() => {
            fragmentFilesystemSync.destroy();
            items.forEach((item) => item.registration.delete());
            items = [];
        });
    });
}
