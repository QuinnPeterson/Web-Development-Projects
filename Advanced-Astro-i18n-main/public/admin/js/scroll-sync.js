// Editor / Preview Scroll Sync
//
// Purpose
// Makes the editor's "Sync scrolling" toggle actually work. Decap ships the
// toggle and the UI for it, but the sync itself never happens.
//
// The upstream bug
// Decap syncs the two panes with react-scroll-sync. That library resolves the
// node it should watch in ScrollSyncPane.updateNode():
//
//     this.node = this.props.attachTo.current
//
// i.e. `attachTo` is expected to be a React ref. The preview pane passes the
// iframe's scrolling element directly instead:
//
//     <ScrollSyncPane attachTo={frameContext.document.scrollingElement}>
//
// A DOM element has no `.current`, so `node` is undefined and registerPane()
// is never called for the preview. Only the editor pane registers, leaving
// nothing to sync against. Observable in the console: the editor container's
// `onscroll` is a function while the iframe's scrolling element's is null.
//
// A second problem sits behind it. react-scroll-sync listens by assigning
// `node.onscroll`, but a document's root scroller does not fire scroll events
// at the <html> element -- they are dispatched at the document. So even with
// the ref bug fixed, preview -> editor would stay dead. This file listens on
// the iframe's contentWindow instead, which does receive them.
//
// Scope
// Only the two panes of the entry editor, and only while the toggle is on.
// The toggle's own state is read from the key Decap persists it under, so the
// button keeps working as the single source of truth.
//
// This is a workaround for someone else's bug. It deliberately stands down if
// Decap ever registers the preview pane itself (checked per attachment), so a
// future upgrade that fixes the bug will not end up with two sync mechanisms
// fighting each other.

(function () {
    // The key Decap persists the toggle under; absent or anything other than
    // "false" means enabled, matching Decap's own `"false" !== value` test.
    const STORAGE_KEY = "cms.scroll-sync-enabled";

    // Below this width mobile-overrides.css stacks the panes into a single
    // scrolling column, where syncing two scrollers is meaningless.
    const STACKED_LAYOUT = "(max-width: 799px)";

    function syncEnabled() {
        try {
            return localStorage.getItem(STORAGE_KEY) !== "false";
        } catch (e) {
            return true;
        }
    }

    // The editor's scroll container is an emotion-hashed div, so it is found
    // by behaviour (the scrollable element inside Pane1) rather than by name.
    function findEditorScroller() {
        const pane = document.querySelector(".SplitPane.vertical > .Pane1");
        if (!pane) {
            return null;
        }

        return Array
            .from(pane.querySelectorAll("*"))
            .find(el => {
                const overflow = getComputedStyle(el).overflowY;
                return (overflow === "auto" || overflow === "scroll") &&
                    el.scrollHeight > el.clientHeight + 4;
            }) || null;
    }

    function findPreviewFrame() {
        return document.querySelector(".SplitPane.vertical > .Pane2 iframe");
    }

    // Resolved per event rather than cached at bind time: react-frame-component
    // rewrites the frame's document, so an element captured when the listener
    // was attached can already be detached by the time a scroll arrives —
    // scrolling it then moves nothing and the sync looks dead.
    function currentPreviewScroller() {
        const frame = findPreviewFrame();
        if (!frame) {
            return null;
        }

        let doc;

        try {
            doc = frame.contentDocument;
        } catch (e) {
            return null;
        }

        if (!doc || !doc.body) {
            return null;
        }

        return doc.scrollingElement || doc.documentElement;
    }

    // Percentage-based, matching react-scroll-sync's own behaviour: the panes
    // are different heights, so matching raw pixel offsets would drift.
    function scrollRatio(el) {
        const travel = el.scrollHeight - el.clientHeight;
        return travel > 0
            ? el.scrollTop / travel
            : 0;
    }

    // Moving one pane fires a scroll event on it, which would bounce straight
    // back and fight the user's gesture. Rather than a timed lock, the pane
    // that is about to be moved programmatically is recorded here and its next
    // scroll event — the echo — is swallowed.
    //
    // Deliberately not requestAnimationFrame-based: rAF does not run at all
    // while the document is hidden, so a flag cleared in rAF would latch on
    // permanently for a backgrounded or minimised window and silently kill the
    // sync until the next reload.
    let echoFrom = null;

    function mirror(from, to) {
        if (!from || !to) {
            return;
        }

        // This event is the echo of a move made just below; consume it.
        if (echoFrom === from) {
            echoFrom = null;
            return;
        }

        if (!syncEnabled()) {
            return;
        }

        const travel = to.scrollHeight - to.clientHeight;
        const target = travel > 0
            ? Math.round(scrollRatio(from) * travel)
            : 0;

        // Only arm the echo guard when the value actually changes, otherwise
        // no scroll event follows and the guard would swallow the pane's next
        // genuine scroll instead.
        if (travel > 0 && Math.round(to.scrollTop) !== target) {
            echoFrom = to;
            to.scrollTop = target;
        }
    }

    function attach() {
        if (window.matchMedia(STACKED_LAYOUT).matches) {
            return;
        }

        const editor = findEditorScroller();
        const frame = findPreviewFrame();
        const preview = currentPreviewScroller();
        if (!editor || !frame || !preview) {
            return;
        }

        // If a future Decap registers the preview pane properly, its own sync
        // is working and this workaround should get out of the way.
        if (typeof preview.onscroll === "function") {
            return;
        }

        // Marked per node, and checked per node: the editor container and the
        // frame are replaced independently, so binding them together would
        // either skip a fresh node or double-bind a surviving one.
        if (!editor.dataset.scrollSyncBound) {
            editor.dataset.scrollSyncBound = "true";
            editor.addEventListener(
                "scroll",
                () => mirror(editor, currentPreviewScroller()),
                {passive: true}
            );
        }

        if (!frame.dataset.scrollSyncBound) {
            frame.dataset.scrollSyncBound = "true";

            // Listened for on the frame's window, not its scrolling element:
            // a document's root scroller fires scroll events at the document,
            // so an element listener on <html> would never run. The window
            // survives the document being rewritten, so this binds once.
            frame
                .contentWindow
                .addEventListener(
                    "scroll",
                    () => mirror(currentPreviewScroller(), findEditorScroller()),
                    {passive: true}
                );
        }
    }

    function init() {
        attach();

        // The editor mounts after this script runs, and its panes are rebuilt
        // when the preview is toggled or another entry is opened.
        const observer = new MutationObserver(() => attach());
        observer.observe(document.body, {childList: true, subtree: true});

        // The iframe's document is replaced on load without touching the host
        // DOM, which a MutationObserver cannot see.
        window.addEventListener("load", attach);
    }

    if (document.readyState === "complete") {
        init();
    } else {
        window.addEventListener("load", init);
    }
})();
