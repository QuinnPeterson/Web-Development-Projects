// Admin Theme Switcher

// Purpose
// Adds a lightweight theme system to the Decap CMS admin interface and provides
// a dropdown in the header that allows switching between available themes.
// The selected theme is persisted in localStorage so it remains active across
// page reloads and sessions.

// How It Works
// 1. Defines a theme registry (`THEMES`) of selectable modes.
// 2. Applies the resolved theme by setting `data-theme` on <html>.
// 3. Saves the selected theme to localStorage under the key `decap-theme`.
// 4. Injects a dropdown into the Decap admin header once the React UI finishes
//    rendering.
// 5. Uses Decap's own CSS class structure so the dropdown visually matches the
//    native UI.
// 6. Uses a MutationObserver to detect when the header/navigation becomes
//    available, and to re-inject if React discards the node.
// 7. Simulates opening the "Quick add" menu briefly to ensure Decap loads the
//    required dropdown styles before the custom dropdown is inserted.

// Theme Behavior
// Themes are applied via an attribute, not by swapping stylesheets. The
// stylesheets are linked once in index.html and each scopes its rules to
// html[data-theme="..."]. This matters because the previous approach injected
// dark.css on demand while dark.css itself was wrapped in
// @media (prefers-color-scheme: dark) - so selecting "Dark" did nothing unless
// the operating system was already in dark mode, and selecting "Light" could
// not override an OS-level dark preference.

// - "light" and "dark" set data-theme directly and win over the OS preference.
// - "auto" mirrors the OS preference into data-theme and keeps following it,
//   which reproduces the original prefers-color-scheme behaviour.

// Configuration
// Themes are defined in the THEMES object, mapping a stored value to its label:

// THEMES = {
//     auto:  "Auto",   // follow the operating system
//     light: "Light",  // default Decap styling
//     dark:  "Dark"    // css/dark.css
// }

// Adding a theme means adding an entry here and a stylesheet scoped to
// html[data-theme="<key>"], linked from index.html.

// Persistence
// The selected theme is stored in localStorage:

// localStorage key: "decap-theme"

// This value is read during initialization and applied automatically on load.
// The attribute is applied at script-parse time rather than on window load, so
// the admin UI never paints light before switching to dark.

// Injection Strategy
// The dropdown is inserted into the Decap header action group (next to the
// "Quick add" and user account controls). The script waits for the header
// to exist before injecting to avoid conflicts with React rendering.

// Notes
// - No modifications to Decap source code are required.
// - Uses Decap's existing CSS classes for visual consistency.
// - Prevents duplicate injection with an element ID check.
// - Designed to remain stable across page navigation and UI re-renders.

(function () {
    const STORAGE_KEY = "decap-theme";
    const DEFAULT_THEME = "auto";

    const THEMES = {
        auto: "Auto",
        light: "Light",
        dark: "Dark"
        // add more later
    };

    const darkQuery = window.matchMedia("(prefers-color-scheme: dark)");

    function readStoredTheme() {
        let stored = null;

        // Private-mode Safari throws on localStorage access.
        try {
            stored = localStorage.getItem(STORAGE_KEY);
        } catch (e) {
            stored = null;
        }

        return Object.prototype.hasOwnProperty.call(THEMES, stored)
            ? stored
            : DEFAULT_THEME;
    }

    // The stored choice; "auto" resolves to whatever the OS currently reports.
    function resolveTheme(themeName) {
        if (themeName === "auto") {
            return darkQuery.matches
                ? "dark"
                : "light";
        }

        return themeName;
    }

    function applyTheme(themeName, persist) {
        document
            .documentElement
            .setAttribute("data-theme", resolveTheme(themeName));

        // Kept separate from data-theme so CSS can still tell "auto" apart from
        // an explicit choice, and so the dropdown can mark the active item.
        document
            .documentElement
            .setAttribute("data-theme-choice", themeName);

        if (persist) {
            try {
                localStorage.setItem(STORAGE_KEY, themeName);
            } catch (e) {
                // Persistence is a nicety; the theme still applies this session.
            }
        }

        syncCheckmarks(themeName);
        syncPreviewFrames();
    }

    // The entry preview renders inside an iframe, which has its own document
    // and so never sees the data-theme attribute set on the host page. Decap
    // builds that frame with no src, so it stays same-origin and its root
    // element can be tagged directly; decap-preview-styles.css then keys its
    // dark rules off the same html[data-theme="dark"] selector as the admin UI.
    function syncPreviewFrames() {
        const theme = resolveTheme(currentChoice());

        document
            .querySelectorAll("iframe")
            .forEach(frame => {
                let doc = null;

                // Cross-origin frames throw on access; skip them.
                try {
                    doc = frame.contentDocument;
                } catch (e) {
                    return;
                }

                if (!doc || !doc.documentElement) {
                    return;
                }

                doc
                    .documentElement
                    .setAttribute("data-theme", theme);

                // The frame is recreated when the preview is toggled, so tag
                // it again once its document has been written.
                if (!frame.dataset.themeHooked) {
                    frame.dataset.themeHooked = "true";
                    frame.addEventListener("load", syncPreviewFrames);
                }
            });
    }

    function currentChoice() {
        return document
            .documentElement
            .getAttribute("data-theme-choice") || DEFAULT_THEME;
    }

    function syncCheckmarks(themeName) {
        document
            .querySelectorAll("#decap-theme-select [role='menuitem']")
            .forEach(item => {
                item.setAttribute(
                    "aria-checked",
                    String(item.dataset.theme === themeName)
                );
            });
    }

    // Follow the OS while in auto mode. Safari < 14 only has addListener.
    function watchSystemTheme() {
        const onChange = () => {
            if (currentChoice() === "auto") {
                applyTheme("auto", false);
            }
        };

        if (darkQuery.addEventListener) {
            darkQuery.addEventListener("change", onChange);
        } else if (darkQuery.addListener) {
            darkQuery.addListener(onChange);
        }
    }

    // Finds the live "Quick add" trigger so its styling can be borrowed.
    // Decap's class names are emotion-hashed and change between releases, so
    // hard-coding them (as this script used to) silently loses the button
    // chrome on upgrade. Reading them off a real button tracks any version.
    function findQuickAddButton(scope) {
        return Array
            .from((scope || document).querySelectorAll("[role='button']"))
            .find(el => el.textContent.trim() === "Quick add") || null;
    }

    // Recreates a Decap-styled dropdown for the theme selection.
    function createDropdown(quickAddButton) {
        const wrapper = document.createElement("div");

        const button = document.createElement("span");
        button.setAttribute("role", "button");
        button.setAttribute("tabindex", "0");
        button.setAttribute("aria-haspopup", "true");
        button.setAttribute("aria-expanded", "false");
        button.setAttribute("aria-label", "Theme");
        button.textContent = "Theme";

        // Borrow the native trigger's classes when it is on screen; the
        // hard-coded values are a last-resort fallback for layouts with no
        // "Quick add" button (a files-only config, for example), where
        // custom-styles.css provides the visible styling instead.
        if (quickAddButton) {
            button.className = quickAddButton.className;

            if (quickAddButton.parentElement) {
                wrapper.className = quickAddButton.parentElement.className;
            }
        } else {
            wrapper.className = "css-1t2l4l7-StyledWrapper efqlgsg3";
            button.className = "css-z4tvxy-StyledDropdownButton-button-button-default-default-caret-caret-caretDown-caretDown-AppHeaderQuickNewButton-button-button-medium-gray-gray e1rbzf6g2";

            // Only the fallback needs a caret drawn by custom-styles.css. An
            // adopted button already carries Decap's own caret; adding a
            // second definition merges with its absolute positioning and
            // leaves the arrow floating away from the label.
            button.classList.add("decap-theme-button--fallback");
        }

        button.classList.add("decap-theme-button");

        // Dropdown container
        const dropdown = document.createElement("div");
        dropdown.setAttribute("role", "menu");
        dropdown.setAttribute("tabindex", "-1");
        dropdown.style.display = "none";

        // The list keeps Decap's DropdownList naming so the dark theme and the
        // mobile bottom-sheet rules (which match on [class*=DropdownList])
        // apply to it, but its own appearance comes from custom-styles.css
        // rather than from a version-specific emotion hash.
        const list = document.createElement("ul");
        list.className = "decap-theme-list DropdownList";

        function close() {
            dropdown.style.display = "none";
            button.setAttribute("aria-expanded", "false");
        }

        function toggle() {
            const isOpen = dropdown.style.display === "block";
            dropdown.style.display = isOpen
                ? "none"
                : "block";
            button.setAttribute("aria-expanded", String(!isOpen));
        }

        // Build theme items using exact item structure
        Object
            .keys(THEMES)
            .forEach(theme => {
                const item = document.createElement("div");
                item.setAttribute("role", "menuitem");
                item.setAttribute("tabindex", "0");
                item.className = "decap-theme-item dropdownItem";
                item.dataset.theme = theme;

                const span = document.createElement("span");
                span.textContent = THEMES[theme];

                item.appendChild(span);

                item.onclick = () => {
                    applyTheme(theme, true);
                    close();
                };

                item.onkeydown = e => {
                    if (e.key === "Enter" || e.key === " ") {
                        e.preventDefault();
                        applyTheme(theme, true);
                        close();
                        button.focus();
                    }
                };

                list.appendChild(item);
            });

        dropdown.appendChild(list);

        // Toggle open/close
        button.onclick = e => {
            e.stopPropagation();
            toggle();
        };

        // Keyboard parity with the native header buttons.
        button.onkeydown = e => {
            if (e.key === "Enter" || e.key === " ") {
                e.preventDefault();
                e.stopPropagation();
                toggle();
            } else if (e.key === "Escape") {
                close();
            }
        };

        // Close on outside click
        document.addEventListener("click", e => {
            if (!wrapper.contains(e.target)) {
                close();
            }
        });

        document.addEventListener("keydown", e => {
            if (e.key === "Escape") {
                close();
            }
        });

        wrapper.appendChild(button);
        wrapper.appendChild(dropdown);

        return wrapper;
    }

    function inject() {
        // Prevent duplicate injection
        if (document.getElementById("decap-theme-select")) {
            return true;
        }

        const header = document.querySelector("header");
        if (!header) {
            return false;
        }

        // Actions container is the first div after nav
        const nav = header.querySelector("nav");
        if (!nav) {
            return false;
        }

        const actions = nav.nextElementSibling;
        if (!actions) {
            return false;
        }

        const dropdown = createDropdown(findQuickAddButton(actions));
        dropdown.id = "decap-theme-select";

        // Insert as FIRST item in actions group
        actions.insertBefore(dropdown, actions.firstChild);

        syncCheckmarks(currentChoice());
        return true;
    }

    // The observer stays connected rather than disconnecting after the first
    // success: Decap rebuilds the header when navigating between the collection,
    // workflow and editor views, which would otherwise drop the dropdown for
    // the rest of the session.
    function waitForNavAndInject() {
        inject();

        const observer = new MutationObserver(() => {
            inject();

            // Catches the preview frame being mounted, unmounted and remounted
            // as the user toggles it.
            syncPreviewFrames();
        });

        observer.observe(document.body, {
            childList: true,
            subtree: true
        });
    }

    // Apply immediately so the UI never paints in the wrong theme first.
    applyTheme(readStoredTheme(), false);
    watchSystemTheme();

    function init() {
        waitForNavAndInject();
    }

    if (document.readyState === "complete") {
        init();
    } else {
        window.addEventListener("load", init);
    }
})();
